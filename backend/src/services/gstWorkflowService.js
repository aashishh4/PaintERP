import crypto from 'node:crypto';
import { Invoice } from '../models/Invoice.js';
import { Purchase } from '../models/Purchase.js';
import { SalesReturn } from '../models/SalesReturn.js';
import { PurchaseReturn } from '../models/PurchaseReturn.js';
import { Seller } from '../models/Seller.js';
import { GSTReturn } from '../models/GSTReturn.js';
import { GSTFiling } from '../models/GSTFiling.js';
import { GSTChallan } from '../models/GSTChallan.js';
import { GSTPayment } from '../models/GSTPayment.js';
import { GSTAuditLog } from '../models/GSTAuditLog.js';
import { ApiError } from '../utils/apiError.js';
import {
  computePurchaseItcTotals,
  round2,
  validateGstr1Data,
  validateGstr3bData,
  validateSellerGstProfile
} from './gstValidationService.js';
import { getActiveGspAdapter } from './gsp/gspAdapterFactory.js';

const RETURN_PERIOD_REGEX = /^(0[1-9]|1[0-2])[0-9]{4}$/;

export const parseReturnPeriodDates = (returnPeriod) => {
  const clean = String(returnPeriod || '').trim();
  if (!RETURN_PERIOD_REGEX.test(clean)) {
    throw ApiError.badRequest('Return period must be in MMYYYY format (e.g. 122026).');
  }
  const month = Number(clean.slice(0, 2));
  const year = Number(clean.slice(2, 6));
  const periodFrom = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
  const periodTo = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
  const fyStart = month >= 4 ? year : year - 1;
  const financialYear = `${fyStart}-${String(fyStart + 1).slice(-2)}`;
  return { returnPeriod: clean, periodFrom, periodTo, financialYear };
};

export const getDateFilter = (from, to) => {
  const filter = {};
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = new Date(from);
    if (to) {
      const toDate = new Date(to);
      toDate.setHours(23, 59, 59, 999);
      filter.createdAt.$lte = toDate;
    }
  }
  return filter;
};

export const compileGstr1ForSeller = async (sellerId, from, to) => {
  const dateFilter = getDateFilter(from, to);

  const [seller, invoices, salesReturns] = await Promise.all([
    Seller.findById(sellerId),
    Invoice.find({
      sellerId,
      status: 'ACTIVE',
      ...dateFilter
    }).populate('partyId', 'name gstin stateCode stateName'),
    SalesReturn.find({
      sellerId,
      ...dateFilter
    })
  ]);

  const validated = validateGstr1Data({ seller, invoices, salesReturns });

  const creditNotes = salesReturns.map((sr) => ({
    returnNumber: sr.returnNumber,
    returnDate: sr.returnDate || sr.createdAt,
    partyName: sr.partyName,
    taxableAmount: sr.taxableAmount,
    cgst: sr.cgstAmount || 0,
    sgst: sr.sgstAmount || 0,
    igst: sr.igstAmount || 0,
    totalAmount: sr.totalAmount,
    reason: sr.reason
  }));

  return {
    seller,
    b2b: validated.b2b,
    b2cl: validated.b2cl,
    b2c: validated.b2c,
    b2cs: validated.b2cs,
    creditNotes,
    hsnSummary: validated.hsnSummary,
    docSummary: validated.docSummary,
    validation: {
      isValid: validated.isValid,
      sellerGstin: validated.sellerGstin,
      sellerStateCode: validated.sellerStateCode,
      errors: validated.errors,
      warnings: validated.warnings
    }
  };
};

export const compileGstr3bForSeller = async (sellerId, from, to) => {
  const dateFilter = getDateFilter(from, to);

  const [seller, salesInvoices, salesReturns, purchases, purchaseReturns] = await Promise.all([
    Seller.findById(sellerId),
    Invoice.find({ sellerId, status: 'ACTIVE', ...dateFilter }),
    SalesReturn.find({ sellerId, ...dateFilter }),
    Purchase.find({ sellerId, ...dateFilter }),
    PurchaseReturn.find({ sellerId, ...dateFilter })
  ]);

  let outTaxable = 0;
  let outCgst = 0;
  let outSgst = 0;
  let outIgst = 0;

  salesInvoices.forEach((inv) => {
    outTaxable += Number(inv.totalTaxableAmount) || 0;
    outCgst += Number(inv.totalCgst) || 0;
    outSgst += Number(inv.totalSgst) || 0;
    outIgst += Number(inv.totalIgst) || 0;
  });

  salesReturns.forEach((sr) => {
    outTaxable -= Number(sr.taxableAmount) || 0;
    outCgst -= Number(sr.cgstAmount) || 0;
    outSgst -= Number(sr.sgstAmount) || 0;
    outIgst -= Number(sr.igstAmount) || 0;
  });

  const purchaseItc = computePurchaseItcTotals(purchases);
  let itcTaxable = purchaseItc.taxable;
  let itcCgst = purchaseItc.cgst;
  let itcSgst = purchaseItc.sgst;
  let itcIgst = purchaseItc.igst;

  purchaseReturns.forEach((pr) => {
    itcTaxable -= Number(pr.taxableAmount) || 0;
    itcCgst -= Number(pr.cgstAmount) || 0;
    itcSgst -= Number(pr.sgstAmount) || 0;
    itcIgst -= Number(pr.igstAmount) || 0;
  });

  outTaxable = Math.max(0, round2(outTaxable));
  outCgst = Math.max(0, round2(outCgst));
  outSgst = Math.max(0, round2(outSgst));
  outIgst = Math.max(0, round2(outIgst));

  itcTaxable = Math.max(0, round2(itcTaxable));
  itcCgst = Math.max(0, round2(itcCgst));
  itcSgst = Math.max(0, round2(itcSgst));
  itcIgst = Math.max(0, round2(itcIgst));

  const table31_outwardSupplies = {
    taxableValue: outTaxable,
    cgst: outCgst,
    sgst: outSgst,
    igst: outIgst,
    totalTax: round2(outCgst + outSgst + outIgst)
  };

  const table4_eligibleItc = {
    taxableValue: itcTaxable,
    cgst: itcCgst,
    sgst: itcSgst,
    igst: itcIgst,
    totalItc: round2(itcCgst + itcSgst + itcIgst)
  };

  const netPayableCgst = Math.max(0, round2(outCgst - itcCgst));
  const netPayableSgst = Math.max(0, round2(outSgst - itcSgst));
  const netPayableIgst = Math.max(0, round2(outIgst - itcIgst));

  const table61_taxPayable = {
    cgst: netPayableCgst,
    sgst: netPayableSgst,
    igst: netPayableIgst,
    totalPayable: round2(netPayableCgst + netPayableSgst + netPayableIgst)
  };

  const validation = validateGstr3bData({
    seller,
    table31_outwardSupplies,
    table4_eligibleItc,
    table61_taxPayable
  });

  validation.warnings = [...validation.warnings, ...purchaseItc.warnings];

  return {
    seller,
    table31_outwardSupplies,
    table4_eligibleItc,
    table61_taxPayable,
    validation: {
      isValid: validation.isValid,
      sellerGstin: validation.sellerGstin,
      sellerStateCode: validation.sellerStateCode,
      errors: validation.errors,
      warnings: validation.warnings
    }
  };
};

const writeAuditLog = async ({
  sellerId,
  gstin = '',
  user,
  action,
  entityType,
  entityId = '',
  returnPeriod = '',
  idempotencyKey = '',
  status = 'SUCCESS',
  details = null,
  ipAddress = '',
  userAgent = ''
}) => {
  await GSTAuditLog.create({
    sellerId,
    gstin,
    userId: user._id,
    userRole: user.role,
    action,
    entityType,
    entityId: String(entityId || ''),
    returnPeriod,
    idempotencyKey,
    status,
    details,
    ipAddress,
    userAgent
  });
};

const buildSummaryFromCompiled = (returnType, compiled) => {
  if (returnType === 'GSTR1') {
    const allSupplies = [...compiled.b2b, ...compiled.b2c];
    const taxableValue = round2(allSupplies.reduce((s, r) => s + (Number(r.taxableValue) || 0), 0));
    const cgst = round2(allSupplies.reduce((s, r) => s + (Number(r.cgst) || 0), 0));
    const sgst = round2(allSupplies.reduce((s, r) => s + (Number(r.sgst) || 0), 0));
    const igst = round2(allSupplies.reduce((s, r) => s + (Number(r.igst) || 0), 0));
    return { taxableValue, cgst, sgst, igst, cess: 0, netPayable: round2(cgst + sgst + igst) };
  }

  return {
    taxableValue: compiled.table31_outwardSupplies.taxableValue,
    cgst: compiled.table31_outwardSupplies.cgst,
    sgst: compiled.table31_outwardSupplies.sgst,
    igst: compiled.table31_outwardSupplies.igst,
    cess: 0,
    itcCgst: compiled.table4_eligibleItc.cgst,
    itcSgst: compiled.table4_eligibleItc.sgst,
    itcIgst: compiled.table4_eligibleItc.igst,
    itcCess: 0,
    netPayable: compiled.table61_taxPayable.totalPayable
  };
};

/**
 * Step 1: Prepare / Refresh Return DRAFT (GSTR1 or GSTR3B)
 */
export const prepareReturnDraft = async ({ sellerId, returnType, returnPeriod, user, meta = {} }) => {
  if (!['GSTR1', 'GSTR3B'].includes(returnType)) {
    throw ApiError.badRequest('returnType must be GSTR1 or GSTR3B.');
  }
  const { periodFrom, periodTo, financialYear } = parseReturnPeriodDates(returnPeriod);

  const seller = await Seller.findById(sellerId);
  const profile = validateSellerGstProfile(seller);
  if (!profile.isValid) {
    throw ApiError.badRequest(
      profile.errors[0]?.message || 'Valid Seller GSTIN and state code are required.',
      profile.errors
    );
  }

  const compiled =
    returnType === 'GSTR1'
      ? await compileGstr1ForSeller(sellerId, periodFrom.toISOString(), periodTo.toISOString())
      : await compileGstr3bForSeller(sellerId, periodFrom.toISOString(), periodTo.toISOString());

  const payloadSnapshot =
    returnType === 'GSTR1'
      ? {
          b2b: compiled.b2b,
          b2cl: compiled.b2cl,
          b2cs: compiled.b2cs,
          creditNotes: compiled.creditNotes,
          hsnSummary: compiled.hsnSummary,
          docSummary: compiled.docSummary
        }
      : {
          table31_outwardSupplies: compiled.table31_outwardSupplies,
          table4_eligibleItc: compiled.table4_eligibleItc,
          table61_taxPayable: compiled.table61_taxPayable
        };

  const summary = buildSummaryFromCompiled(returnType, compiled);

  let gstReturn = await GSTReturn.findOne({
    sellerId,
    gstin: profile.gstin,
    returnType,
    returnPeriod
  });

  if (gstReturn && ['SUBMITTED', 'FILED'].includes(gstReturn.status)) {
    throw ApiError.conflict(`Cannot overwrite ${returnType} for ${returnPeriod}; return is already ${gstReturn.status}.`);
  }

  if (!gstReturn) {
    gstReturn = await GSTReturn.create({
      sellerId,
      gstin: profile.gstin,
      returnType,
      returnPeriod,
      financialYear,
      periodFrom,
      periodTo,
      status: 'DRAFT',
      payloadSnapshot,
      summary,
      validationErrors: compiled.validation.errors,
      validationWarnings: compiled.validation.warnings
    });
  } else {
    gstReturn.status = 'DRAFT';
    gstReturn.payloadSnapshot = payloadSnapshot;
    gstReturn.summary = summary;
    gstReturn.validationErrors = compiled.validation.errors;
    gstReturn.validationWarnings = compiled.validation.warnings;
    gstReturn.validatedAt = null;
    gstReturn.reviewedBy = null;
    gstReturn.reviewedAt = null;
    gstReturn.authorizedBy = null;
    gstReturn.authorizedAt = null;
    await gstReturn.save();
  }

  await writeAuditLog({
    sellerId,
    gstin: profile.gstin,
    user,
    action: 'RETURN_PREPARED',
    entityType: 'GSTReturn',
    entityId: gstReturn._id,
    returnPeriod,
    details: { returnType, status: gstReturn.status },
    ...meta
  });

  return gstReturn;
};

/**
 * Step 2: Validate Return (DRAFT / FAILED -> VALIDATED)
 */
export const validateReturnDraft = async ({ sellerId, returnId, user, meta = {} }) => {
  const gstReturn = await GSTReturn.findOne({ _id: returnId, sellerId });
  if (!gstReturn) {
    throw ApiError.notFound('GST return record not found for your business.');
  }
  if (['SUBMITTED', 'FILED'].includes(gstReturn.status)) {
    throw ApiError.conflict(`Return is already ${gstReturn.status} and cannot be re-validated.`);
  }

  const compiled =
    gstReturn.returnType === 'GSTR1'
      ? await compileGstr1ForSeller(
          sellerId,
          gstReturn.periodFrom.toISOString(),
          gstReturn.periodTo.toISOString()
        )
      : await compileGstr3bForSeller(
          sellerId,
          gstReturn.periodFrom.toISOString(),
          gstReturn.periodTo.toISOString()
        );

  gstReturn.validationErrors = compiled.validation.errors;
  gstReturn.validationWarnings = compiled.validation.warnings;
  gstReturn.summary = buildSummaryFromCompiled(gstReturn.returnType, compiled);

  if (!compiled.validation.isValid) {
    gstReturn.status = 'DRAFT';
    await gstReturn.save();
    await writeAuditLog({
      sellerId,
      gstin: gstReturn.gstin,
      user,
      action: 'RETURN_VALIDATED',
      entityType: 'GSTReturn',
      entityId: gstReturn._id,
      returnPeriod: gstReturn.returnPeriod,
      status: 'FAILURE',
      details: { errorCount: compiled.validation.errors.length },
      ...meta
    });
    throw ApiError.badRequest(
      compiled.validation.errors[0]?.message || 'Return validation failed.',
      compiled.validation.errors
    );
  }

  gstReturn.status = 'VALIDATED';
  gstReturn.validatedAt = new Date();
  await gstReturn.save();

  await writeAuditLog({
    sellerId,
    gstin: gstReturn.gstin,
    user,
    action: 'RETURN_VALIDATED',
    entityType: 'GSTReturn',
    entityId: gstReturn._id,
    returnPeriod: gstReturn.returnPeriod,
    details: { returnType: gstReturn.returnType, status: 'VALIDATED' },
    ...meta
  });

  return gstReturn;
};

/**
 * Step 3: Taxpayer Review (VALIDATED -> TAXPAYER_REVIEW)
 */
export const reviewReturnDraft = async ({ sellerId, returnId, user, meta = {} }) => {
  const gstReturn = await GSTReturn.findOne({ _id: returnId, sellerId });
  if (!gstReturn) {
    throw ApiError.notFound('GST return record not found for your business.');
  }
  if (gstReturn.status !== 'VALIDATED') {
    throw ApiError.badRequest(
      `Return must be VALIDATED before taxpayer review (current status: ${gstReturn.status}).`
    );
  }

  gstReturn.status = 'TAXPAYER_REVIEW';
  gstReturn.reviewedBy = user._id;
  gstReturn.reviewedAt = new Date();
  await gstReturn.save();

  await writeAuditLog({
    sellerId,
    gstin: gstReturn.gstin,
    user,
    action: 'RETURN_REVIEWED',
    entityType: 'GSTReturn',
    entityId: gstReturn._id,
    returnPeriod: gstReturn.returnPeriod,
    details: { returnType: gstReturn.returnType, status: 'TAXPAYER_REVIEW' },
    ...meta
  });

  return gstReturn;
};

/**
 * Step 4a: Request Mock OTP/EVC for explicit taxpayer authorization
 */
export const requestFilingOtp = async ({ sellerId, returnId, user, meta = {} }) => {
  const gstReturn = await GSTReturn.findOne({ _id: returnId, sellerId });
  if (!gstReturn) {
    throw ApiError.notFound('GST return record not found for your business.');
  }
  if (gstReturn.status !== 'TAXPAYER_REVIEW') {
    throw ApiError.badRequest(
      `Return must complete TAXPAYER_REVIEW before requesting authorization OTP (current: ${gstReturn.status}).`
    );
  }

  const adapter = getActiveGspAdapter();
  const otpSession = await adapter.requestTaxpayerOtp({ gstin: gstReturn.gstin });

  await writeAuditLog({
    sellerId,
    gstin: gstReturn.gstin,
    user,
    action: 'FILING_AUTHORIZED',
    entityType: 'GSTReturn',
    entityId: gstReturn._id,
    returnPeriod: gstReturn.returnPeriod,
    details: { step: 'MOCK_OTP_REQUESTED', provider: adapter.providerCode },
    ...meta
  });

  return otpSession;
};

/**
 * Step 4b: Explicit Taxpayer Authorization (TAXPAYER_REVIEW -> AUTHORIZED).
 * Never auto-files; requires taxpayerConfirmed === true and valid mock OTP.
 */
export const authorizeReturnFiling = async ({
  sellerId,
  returnId,
  sessionRef,
  otp,
  authMode = 'MOCK',
  taxpayerConfirmed,
  user,
  meta = {}
}) => {
  if (taxpayerConfirmed !== true) {
    throw ApiError.badRequest('Explicit taxpayer confirmation (taxpayerConfirmed: true) is required.');
  }

  const gstReturn = await GSTReturn.findOne({ _id: returnId, sellerId });
  if (!gstReturn) {
    throw ApiError.notFound('GST return record not found for your business.');
  }
  if (gstReturn.status !== 'TAXPAYER_REVIEW') {
    throw ApiError.badRequest(
      `Return must be in TAXPAYER_REVIEW status before authorization (current: ${gstReturn.status}).`
    );
  }

  const adapter = getActiveGspAdapter();
  await adapter.verifyTaxpayerOtp({
    gstin: gstReturn.gstin,
    sessionRef,
    otp
  });

  gstReturn.status = 'AUTHORIZED';
  gstReturn.authorizedBy = user._id;
  gstReturn.authorizedAt = new Date();
  await gstReturn.save();

  await writeAuditLog({
    sellerId,
    gstin: gstReturn.gstin,
    user,
    action: 'FILING_AUTHORIZED',
    entityType: 'GSTReturn',
    entityId: gstReturn._id,
    returnPeriod: gstReturn.returnPeriod,
    details: { authMode, provider: adapter.providerCode, status: 'AUTHORIZED' },
    ...meta
  });

  return gstReturn;
};

/**
 * Step 5: Submit & File Return (AUTHORIZED or retryable FAILED -> SUBMITTED -> FILED / FAILED / TIMEOUT_UNCERTAIN)
 * Protected by idempotencyKey and duplicate-submission checks.
 */
export const submitReturnFiling = async ({
  sellerId,
  returnId,
  idempotencyKey,
  authMode = 'MOCK',
  user,
  meta = {}
}) => {
  const cleanKey = String(idempotencyKey || '').trim();
  if (!cleanKey) {
    throw ApiError.badRequest('idempotencyKey is required to prevent duplicate GST submissions.');
  }

  const gstReturn = await GSTReturn.findOne({ _id: returnId, sellerId });
  if (!gstReturn) {
    throw ApiError.notFound('GST return record not found for your business.');
  }

  // Idempotency replay check: return existing filing record safely
  const existingByKey = await GSTFiling.findOne({ sellerId, idempotencyKey: cleanKey });
  if (existingByKey) {
    return { filing: existingByKey, gstReturn, idempotentReplay: true };
  }

  if (gstReturn.status === 'FILED') {
    throw ApiError.conflict(
      `${gstReturn.returnType} for ${gstReturn.returnPeriod} is already FILED (ARN: ${gstReturn.arn}).`
    );
  }
  if (gstReturn.status === 'SUBMITTED') {
    throw ApiError.conflict(
      `${gstReturn.returnType} for ${gstReturn.returnPeriod} already has a submission in progress. Reconcile status first.`
    );
  }
  if (!['AUTHORIZED', 'FAILED'].includes(gstReturn.status)) {
    throw ApiError.badRequest(
      `Return cannot be submitted from status '${gstReturn.status}'. Explicit taxpayer authorization is required.`
    );
  }
  if (!gstReturn.authorizedBy || !gstReturn.authorizedAt) {
    throw ApiError.forbidden('Explicit taxpayer authorization record is missing.');
  }

  const previousAttempts = await GSTFiling.countDocuments({
    sellerId,
    gstReturnId: gstReturn._id
  });

  const adapter = getActiveGspAdapter();
  const requestHash = crypto
    .createHash('sha256')
    .update(JSON.stringify(gstReturn.payloadSnapshot || {}))
    .digest('hex');

  const filing = await GSTFiling.create({
    sellerId,
    gstin: gstReturn.gstin,
    gstReturnId: gstReturn._id,
    returnType: gstReturn.returnType,
    returnPeriod: gstReturn.returnPeriod,
    idempotencyKey: cleanKey,
    gspProvider: adapter.providerCode,
    authMode,
    status: 'INITIATED',
    attemptNumber: previousAttempts + 1,
    requestHash,
    authorizedBy: gstReturn.authorizedBy,
    authorizedAt: gstReturn.authorizedAt,
    submittedAt: new Date()
  });

  gstReturn.status = 'SUBMITTED';
  gstReturn.latestFilingId = filing._id;
  await gstReturn.save();

  await writeAuditLog({
    sellerId,
    gstin: gstReturn.gstin,
    user,
    action: 'FILING_SUBMITTED',
    entityType: 'GSTFiling',
    entityId: filing._id,
    returnPeriod: gstReturn.returnPeriod,
    idempotencyKey: cleanKey,
    details: { attemptNumber: filing.attemptNumber, provider: adapter.providerCode },
    ...meta
  });

  await adapter.saveReturn({
    gstin: gstReturn.gstin,
    returnType: gstReturn.returnType,
    returnPeriod: gstReturn.returnPeriod,
    payload: gstReturn.payloadSnapshot
  });

  const gspRes = await adapter.submitAndFileReturn({
    gstin: gstReturn.gstin,
    returnType: gstReturn.returnType,
    returnPeriod: gstReturn.returnPeriod,
    authMode,
    idempotencyKey: cleanKey
  });

  filing.gspReferenceId = gspRes.gspReferenceId || '';
  filing.responseSummary = { mode: gspRes.mode, status: gspRes.status };

  if (gspRes.status === 'FILED' && gspRes.arn) {
    filing.status = 'FILED';
    filing.arn = gspRes.arn;
    filing.filedAt = gspRes.filedAt ? new Date(gspRes.filedAt) : new Date();
    gstReturn.status = 'FILED';
    gstReturn.arn = gspRes.arn;
    gstReturn.filedAt = filing.filedAt;
    await filing.save();
    await gstReturn.save();

    await writeAuditLog({
      sellerId,
      gstin: gstReturn.gstin,
      user,
      action: 'FILING_SUCCEEDED',
      entityType: 'GSTFiling',
      entityId: filing._id,
      returnPeriod: gstReturn.returnPeriod,
      idempotencyKey: cleanKey,
      details: { arn: filing.arn, mode: gspRes.mode },
      ...meta
    });
  } else if (gspRes.status === 'TIMEOUT_UNCERTAIN') {
    filing.status = 'TIMEOUT_UNCERTAIN';
    filing.errorCode = gspRes.errorCode || 'TIMEOUT';
    filing.errorMessage = gspRes.errorMessage || 'Uncertain GSP response; reconcile before retry.';
    gstReturn.status = 'SUBMITTED';
    await filing.save();
    await gstReturn.save();

    await writeAuditLog({
      sellerId,
      gstin: gstReturn.gstin,
      user,
      action: 'FILING_FAILED',
      entityType: 'GSTFiling',
      entityId: filing._id,
      returnPeriod: gstReturn.returnPeriod,
      idempotencyKey: cleanKey,
      status: 'WARNING',
      details: { status: 'TIMEOUT_UNCERTAIN', errorCode: filing.errorCode },
      ...meta
    });
  } else {
    filing.status = 'FAILED';
    filing.errorCode = gspRes.errorCode || 'GSP_ERROR';
    filing.errorMessage = gspRes.errorMessage || 'GSP submission failed.';
    gstReturn.status = 'FAILED';
    await filing.save();
    await gstReturn.save();

    await writeAuditLog({
      sellerId,
      gstin: gstReturn.gstin,
      user,
      action: 'FILING_FAILED',
      entityType: 'GSTFiling',
      entityId: filing._id,
      returnPeriod: gstReturn.returnPeriod,
      idempotencyKey: cleanKey,
      status: 'FAILURE',
      details: { errorCode: filing.errorCode, errorMessage: filing.errorMessage },
      ...meta
    });
  }

  return { filing, gstReturn, idempotentReplay: false };
};

/**
 * Step 6: Reconcile Filing Status (for SUBMITTED / TIMEOUT_UNCERTAIN filings)
 */
export const reconcileFilingStatus = async ({ sellerId, filingId, user, meta = {} }) => {
  const filing = await GSTFiling.findOne({ _id: filingId, sellerId });
  if (!filing) {
    throw ApiError.notFound('GST filing record not found.');
  }
  const gstReturn = await GSTReturn.findOne({ _id: filing.gstReturnId, sellerId });
  if (!gstReturn) {
    throw ApiError.notFound('Associated GST return record not found.');
  }

  if (filing.status === 'FILED') {
    return { filing, gstReturn };
  }

  const adapter = getActiveGspAdapter();
  const statusRes = await adapter.getFilingStatus({
    gstin: filing.gstin,
    returnType: filing.returnType,
    returnPeriod: filing.returnPeriod,
    gspReferenceId: filing.gspReferenceId,
    arn: filing.arn
  });

  if (statusRes.status === 'FILED' && statusRes.arn) {
    filing.status = 'FILED';
    filing.arn = statusRes.arn;
    filing.filedAt = statusRes.filedAt ? new Date(statusRes.filedAt) : new Date();
    gstReturn.status = 'FILED';
    gstReturn.arn = statusRes.arn;
    gstReturn.filedAt = filing.filedAt;
    await filing.save();
    await gstReturn.save();

    await writeAuditLog({
      sellerId,
      gstin: filing.gstin,
      user,
      action: 'FILING_SUCCEEDED',
      entityType: 'GSTFiling',
      entityId: filing._id,
      returnPeriod: filing.returnPeriod,
      details: { reconciled: true, arn: filing.arn },
      ...meta
    });
  } else if (statusRes.status === 'FAILED') {
    filing.status = 'FAILED';
    filing.errorCode = statusRes.errorCode || 'RECONCILE_FAILED';
    filing.errorMessage = statusRes.errorMessage || 'Reconciliation confirmed failure.';
    gstReturn.status = 'FAILED';
    await filing.save();
    await gstReturn.save();
  }

  return { filing, gstReturn };
};

/**
 * Mock PMT-06 Challan Generation
 */
export const generateMockChallan = async ({
  sellerId,
  returnPeriod,
  gstReturnId = null,
  taxBreakup = {},
  paymentMode = 'NET_BANKING',
  idempotencyKey,
  user,
  meta = {}
}) => {
  const cleanKey = String(idempotencyKey || '').trim();
  if (!cleanKey) {
    throw ApiError.badRequest('idempotencyKey is required for challan generation.');
  }
  parseReturnPeriodDates(returnPeriod);

  const existing = await GSTChallan.findOne({ sellerId, idempotencyKey: cleanKey });
  if (existing) {
    return { challan: existing, idempotentReplay: true };
  }

  const seller = await Seller.findById(sellerId);
  const profile = validateSellerGstProfile(seller);
  if (!profile.isValid) {
    throw ApiError.badRequest(
      profile.errors[0]?.message || 'Valid Seller GSTIN is required for challan generation.',
      profile.errors
    );
  }

  const normalizeHead = (h = {}) => {
    const tax = round2(h.tax || 0);
    const interest = round2(h.interest || 0);
    const penalty = round2(h.penalty || 0);
    const fee = round2(h.fee || 0);
    const others = round2(h.others || 0);
    return { tax, interest, penalty, fee, others, total: round2(tax + interest + penalty + fee + others) };
  };

  const normalizedBreakup = {
    cgst: normalizeHead(taxBreakup.cgst),
    sgst: normalizeHead(taxBreakup.sgst),
    igst: normalizeHead(taxBreakup.igst),
    cess: normalizeHead(taxBreakup.cess)
  };
  const totalAmount = round2(
    normalizedBreakup.cgst.total +
      normalizedBreakup.sgst.total +
      normalizedBreakup.igst.total +
      normalizedBreakup.cess.total
  );

  if (totalAmount <= 0) {
    throw ApiError.badRequest('Challan totalAmount must be greater than zero.');
  }

  const adapter = getActiveGspAdapter();
  const gspRes = await adapter.generateChallan({
    gstin: profile.gstin,
    returnPeriod,
    taxBreakup: normalizedBreakup,
    totalAmount,
    paymentMode,
    idempotencyKey: cleanKey
  });

  const challan = await GSTChallan.create({
    sellerId,
    gstin: profile.gstin,
    gstReturnId,
    returnPeriod,
    cpin: gspRes.cpin,
    taxBreakup: normalizedBreakup,
    totalAmount,
    paymentMode,
    idempotencyKey: cleanKey,
    gspProvider: adapter.providerCode,
    status: 'GENERATED',
    generatedAt: gspRes.generatedAt || new Date(),
    expiresAt: gspRes.expiresAt,
    createdBy: user._id
  });

  await writeAuditLog({
    sellerId,
    gstin: profile.gstin,
    user,
    action: 'CHALLAN_GENERATED',
    entityType: 'GSTChallan',
    entityId: challan._id,
    returnPeriod,
    idempotencyKey: cleanKey,
    details: { cpin: challan.cpin, totalAmount, mode: 'MOCK' },
    ...meta
  });

  return { challan, idempotentReplay: false };
};

/**
 * Mock Challan Payment Initiation (Never initiates real bank/UPI payments)
 */
export const initiateMockChallanPayment = async ({
  sellerId,
  challanId,
  paymentMode = 'UPI',
  bankName = 'MOCK BANK',
  taxpayerConfirmed,
  idempotencyKey,
  user,
  meta = {}
}) => {
  if (taxpayerConfirmed !== true) {
    throw ApiError.badRequest('Explicit taxpayer confirmation is required before initiating challan payment.');
  }
  const cleanKey = String(idempotencyKey || '').trim();
  if (!cleanKey) {
    throw ApiError.badRequest('idempotencyKey is required for payment initiation.');
  }

  const existing = await GSTPayment.findOne({ sellerId, idempotencyKey: cleanKey });
  if (existing) {
    return { payment: existing, idempotentReplay: true };
  }

  const challan = await GSTChallan.findOne({ _id: challanId, sellerId });
  if (!challan) {
    throw ApiError.notFound('GST challan not found for your business.');
  }
  if (challan.status === 'PAID') {
    throw ApiError.conflict(`Challan ${challan.cpin} is already PAID.`);
  }

  const adapter = getActiveGspAdapter();
  const mockPayRes = await adapter.initiateMockPayment({
    gstin: challan.gstin,
    cpin: challan.cpin,
    paymentMode,
    amount: challan.totalAmount
  });

  const payment = await GSTPayment.create({
    sellerId,
    gstin: challan.gstin,
    challanId: challan._id,
    cpin: challan.cpin,
    brn: mockPayRes.brn || '',
    bankName,
    paymentMode,
    amount: challan.totalAmount,
    idempotencyKey: cleanKey,
    status: 'PENDING',
    initiatedBy: user._id
  });

  challan.status = 'PAYMENT_PENDING';
  await challan.save();

  await writeAuditLog({
    sellerId,
    gstin: challan.gstin,
    user,
    action: 'PAYMENT_INITIATED',
    entityType: 'GSTPayment',
    entityId: payment._id,
    returnPeriod: challan.returnPeriod,
    idempotencyKey: cleanKey,
    details: { cpin: challan.cpin, amount: challan.totalAmount, mode: 'MOCK' },
    ...meta
  });

  return { payment, challan, idempotentReplay: false };
};

/**
 * Reconcile Mock Challan Payment & Retrieve CPIN/CIN
 */
export const reconcileChallanPaymentStatus = async ({ sellerId, challanId, user, meta = {} }) => {
  const challan = await GSTChallan.findOne({ _id: challanId, sellerId });
  if (!challan) {
    throw ApiError.notFound('GST challan not found for your business.');
  }

  const payment = await GSTPayment.findOne({ challanId: challan._id, sellerId }).sort({ createdAt: -1 });
  const adapter = getActiveGspAdapter();
  const statusRes = await adapter.checkChallanPaymentStatus({
    gstin: challan.gstin,
    cpin: challan.cpin
  });

  if (statusRes.status === 'PAID' && statusRes.cin) {
    challan.status = 'PAID';
    await challan.save();

    if (payment) {
      payment.status = 'RECONCILED';
      payment.cin = statusRes.cin;
      payment.brn = statusRes.brn || payment.brn;
      payment.paidAt = statusRes.paidAt ? new Date(statusRes.paidAt) : new Date();
      payment.reconciledAt = new Date();
      payment.receiptReference = `MOCK-RCPT-${statusRes.cin}`;
      await payment.save();
    }

    await writeAuditLog({
      sellerId,
      gstin: challan.gstin,
      user,
      action: 'PAYMENT_RECONCILED',
      entityType: 'GSTChallan',
      entityId: challan._id,
      returnPeriod: challan.returnPeriod,
      details: { cpin: challan.cpin, cin: statusRes.cin, mode: 'MOCK' },
      ...meta
    });
  }

  return { challan, payment, status: statusRes };
};
