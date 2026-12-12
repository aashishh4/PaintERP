import { Invoice } from '../models/Invoice.js';
import { Seller } from '../models/Seller.js';
import { GSTRegistration } from '../models/GSTRegistration.js';
import { GSTReturn } from '../models/GSTReturn.js';
import { GSTFiling } from '../models/GSTFiling.js';
import { GSTChallan } from '../models/GSTChallan.js';
import { GSTPayment } from '../models/GSTPayment.js';
import { GSTAuditLog } from '../models/GSTAuditLog.js';
import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';
import {
  isValidStateCode,
  normalizeStateCode,
  validateSellerGstProfile
} from '../services/gstValidationService.js';
import {
  authorizeReturnFiling,
  compileGstr1ForSeller,
  compileGstr3bForSeller,
  generateMockChallan,
  initiateMockChallanPayment,
  prepareReturnDraft,
  reconcileChallanPaymentStatus,
  reconcileFilingStatus,
  requestFilingOtp,
  reviewReturnDraft,
  submitReturnFiling,
  validateReturnDraft
} from '../services/gstWorkflowService.js';
import { getActiveGspAdapter, getDisabledSandboxAdapter } from '../services/gsp/gspAdapterFactory.js';

const getReqMeta = (req) => ({
  ipAddress: req.ip || '',
  userAgent: req.get('user-agent') || ''
});

/**
 * 1. GSTR-1 Return Data & Table Compilation
 */
export const getGstr1Data = async (req, res, next) => {
  try {
    const { from, to } = req.query;
    const compiled = await compileGstr1ForSeller(req.sellerId, from, to);

    return ApiResponse.success(
      res,
      {
        b2b: compiled.b2b,
        b2cl: compiled.b2cl,
        b2c: compiled.b2c,
        b2cs: compiled.b2cs,
        creditNotes: compiled.creditNotes,
        hsnSummary: compiled.hsnSummary,
        docSummary: compiled.docSummary,
        validation: compiled.validation
      },
      'GSTR-1 data prepared successfully'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * 1b. Strict GSTR-1 Validation Endpoint
 */
export const validateGstr1Return = async (req, res, next) => {
  try {
    const { from, to } = req.body || req.query;
    const compiled = await compileGstr1ForSeller(req.sellerId, from, to);
    if (!compiled.validation.isValid) {
      throw ApiError.badRequest(
        compiled.validation.errors[0]?.message || 'GSTR-1 validation failed',
        compiled.validation.errors
      );
    }
    return ApiResponse.success(res, compiled.validation, 'GSTR-1 validation passed');
  } catch (error) {
    next(error);
  }
};

/**
 * 2. GSTR-1 Government Portal Compatible JSON Export
 */
export const exportGstr1Json = async (req, res, next) => {
  try {
    const { from, to } = req.query;
    const compiled = await compileGstr1ForSeller(req.sellerId, from, to);

    if (!compiled.validation.isValid) {
      throw ApiError.badRequest(
        compiled.validation.errors[0]?.message || 'Cannot export GSTR-1 JSON due to validation errors.',
        compiled.validation.errors
      );
    }

    const gstin = compiled.validation.sellerGstin;
    const refDate = from ? new Date(from) : new Date();
    const fp =
      String(refDate.getMonth() + 1).padStart(2, '0') + String(refDate.getFullYear());

    const b2bGrouped = {};
    compiled.b2b.forEach((entry) => {
      if (!b2bGrouped[entry.gstin]) {
        b2bGrouped[entry.gstin] = { ctin: entry.gstin, inv: [] };
      }
      b2bGrouped[entry.gstin].inv.push({
        inum: entry.invoiceNumber,
        idt: new Date(entry.invoiceDate).toISOString().slice(0, 10),
        val: entry.invoiceValue,
        pos: entry.pos,
        rchrg: 'N',
        itms: [
          {
            num: 1,
            itm_det: {
              txval: entry.taxableValue,
              rt: 18,
              camt: entry.cgst,
              samt: entry.sgst,
              iamt: entry.igst
            }
          }
        ]
      });
    });

    const b2clGrouped = {};
    compiled.b2cl.forEach((entry) => {
      if (!b2clGrouped[entry.pos]) {
        b2clGrouped[entry.pos] = { pos: entry.pos, inv: [] };
      }
      b2clGrouped[entry.pos].inv.push({
        inum: entry.invoiceNumber,
        idt: new Date(entry.invoiceDate).toISOString().slice(0, 10),
        val: entry.invoiceValue,
        itms: [
          {
            num: 1,
            itm_det: {
              txval: entry.taxableValue,
              rt: 18,
              iamt: entry.igst
            }
          }
        ]
      });
    });

    const b2csList = compiled.b2cs.map((entry) => ({
      sply_ty: entry.pos !== compiled.validation.sellerStateCode ? 'INTER' : 'INTRA',
      pos: entry.pos,
      typ: 'OE',
      txval: entry.taxableValue,
      rt: 18,
      camt: entry.cgst,
      samt: entry.sgst,
      iamt: entry.igst
    }));

    const gstr1Payload = {
      gstin,
      fp,
      version: 'GSTR1_3.0',
      b2b: Object.values(b2bGrouped),
      b2cl: Object.values(b2clGrouped),
      b2cs: b2csList
    };

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename=GSTR1_${gstin}_${fp}.json`);
    return res.status(200).send(JSON.stringify(gstr1Payload, null, 2));
  } catch (error) {
    next(error);
  }
};

/**
 * 3. GSTR-3B Computation & Tax Liability Table
 */
export const getGstr3bData = async (req, res, next) => {
  try {
    const { from, to } = req.query;
    const compiled = await compileGstr3bForSeller(req.sellerId, from, to);

    return ApiResponse.success(
      res,
      {
        table31_outwardSupplies: compiled.table31_outwardSupplies,
        table4_eligibleItc: compiled.table4_eligibleItc,
        table61_taxPayable: compiled.table61_taxPayable,
        validation: compiled.validation
      },
      'GSTR-3B computation completed successfully'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * 3b. Strict GSTR-3B Validation Endpoint
 */
export const validateGstr3bReturn = async (req, res, next) => {
  try {
    const { from, to } = req.body || req.query;
    const compiled = await compileGstr3bForSeller(req.sellerId, from, to);
    if (!compiled.validation.isValid) {
      throw ApiError.badRequest(
        compiled.validation.errors[0]?.message || 'GSTR-3B validation failed',
        compiled.validation.errors
      );
    }
    return ApiResponse.success(res, compiled.validation, 'GSTR-3B validation passed');
  } catch (error) {
    next(error);
  }
};

/**
 * 4. E-Way Bill JSON Generation
 */
export const generateEwayBillJson = async (req, res, next) => {
  try {
    const { invoiceId, transporterId, transporterName, vehicleNumber, approxDistanceKm = 100 } = req.body;

    const invoice = await Invoice.findOne({ _id: invoiceId, sellerId: req.sellerId })
      .populate('partyId')
      .populate('items.productId');

    if (!invoice) {
      throw ApiError.notFound('Invoice record not found');
    }

    const seller = await Seller.findById(req.sellerId);
    const sellerProfile = validateSellerGstProfile(seller);
    if (!sellerProfile.isValid) {
      throw ApiError.badRequest(
        sellerProfile.errors[0]?.message || 'Seller GSTIN and state code are required for E-Way Bill generation.',
        sellerProfile.errors
      );
    }

    const fromGstin = sellerProfile.gstin;
    const toGstin = invoice.partyId?.gstin || invoice.buyerDetails?.gstin || 'URP';
    const toStateCode = normalizeStateCode(
      invoice.partyId?.stateCode ||
        (toGstin !== 'URP' && toGstin.length >= 2 ? toGstin.slice(0, 2) : '') ||
        sellerProfile.stateCode
    );

    if (!isValidStateCode(toStateCode)) {
      throw ApiError.badRequest('Valid recipient state code is required for E-Way Bill generation.');
    }

    const fromPincode = Number(seller?.address?.pincode);
    const toPincode = Number(invoice.partyId?.address?.pincode);
    if (!fromPincode || !toPincode) {
      throw ApiError.badRequest('Valid origin and destination pincodes are required for E-Way Bill generation.');
    }

    const ewayPayload = {
      supplyType: 'O',
      subSupplyType: '1',
      docType: 'INV',
      docNo: invoice.invoiceNumber,
      docDate: new Date(invoice.invoiceDate || invoice.createdAt)
        .toISOString()
        .slice(0, 10)
        .split('-')
        .reverse()
        .join('/'),
      fromGstin,
      fromTrdName: seller.businessName || seller.tradeName,
      fromAddr1: seller.address?.street || '',
      fromPlace: seller.address?.city || '',
      fromPincode,
      fromStateCode: Number(sellerProfile.stateCode),
      toGstin,
      toTrdName: invoice.partyId?.name || invoice.buyerDetails?.name || 'Customer',
      toAddr1: invoice.partyId?.address?.street || invoice.buyerDetails?.billingAddress || '',
      toPlace: invoice.partyId?.address?.city || '',
      toPincode,
      toStateCode: Number(toStateCode),
      totalValue: invoice.totalTaxableAmount,
      cgstValue: invoice.totalCgst || 0,
      sgstValue: invoice.totalSgst || 0,
      igstValue: invoice.totalIgst || 0,
      totInvValue: invoice.grandTotal,
      transDistance: Number(approxDistanceKm),
      transporterId: transporterId || '',
      transporterName: transporterName || 'Direct Logistics',
      transDocNo: invoice.invoiceNumber,
      transMode: '1',
      vehicleNo: vehicleNumber || '',
      vehicleType: 'R',
      itemList: invoice.items.map((it, idx) => ({
        itemNo: idx + 1,
        productName: it.productName,
        productDesc: it.packSize || 'Paint Container',
        hsnCode: Number(it.hsnCode),
        quantity: it.quantity,
        qtyUnit: 'LTR',
        taxableAmount: it.taxableAmount,
        cgstRate: it.gstRate ? it.gstRate / 2 : 9,
        sgstRate: it.gstRate ? it.gstRate / 2 : 9,
        igstRate: it.igstAmount > 0 ? it.gstRate : 0
      }))
    };

    return ApiResponse.success(res, ewayPayload, 'E-Way bill JSON prepared successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * 5. Phase 2B — GST Return Filing Workflow Endpoints (Mock GSP Mode)
 */
export const listGstReturns = async (req, res, next) => {
  try {
    const { returnType, status } = req.query;
    const filter = { sellerId: req.sellerId };
    if (returnType) filter.returnType = returnType;
    if (status) filter.status = status;

    const returns = await GSTReturn.find(filter).sort({ returnPeriod: -1, createdAt: -1 }).lean();
    return ApiResponse.success(res, returns, 'GST returns fetched successfully');
  } catch (error) {
    next(error);
  }
};

export const getGstReturnById = async (req, res, next) => {
  try {
    const gstReturn = await GSTReturn.findOne({ _id: req.params.id, sellerId: req.sellerId }).lean();
    if (!gstReturn) {
      throw ApiError.notFound('GST return record not found');
    }
    return ApiResponse.success(res, gstReturn, 'GST return fetched successfully');
  } catch (error) {
    next(error);
  }
};

export const prepareGstReturnDraft = async (req, res, next) => {
  try {
    const { returnType, returnPeriod } = req.body;
    const gstReturn = await prepareReturnDraft({
      sellerId: req.sellerId,
      returnType,
      returnPeriod,
      user: req.user,
      meta: getReqMeta(req)
    });
    return ApiResponse.created(res, gstReturn, 'GST return draft prepared successfully');
  } catch (error) {
    next(error);
  }
};

export const validateGstReturnById = async (req, res, next) => {
  try {
    const gstReturn = await validateReturnDraft({
      sellerId: req.sellerId,
      returnId: req.params.id,
      user: req.user,
      meta: getReqMeta(req)
    });
    return ApiResponse.success(res, gstReturn, 'GST return validated successfully');
  } catch (error) {
    next(error);
  }
};

export const reviewGstReturnById = async (req, res, next) => {
  try {
    const gstReturn = await reviewReturnDraft({
      sellerId: req.sellerId,
      returnId: req.params.id,
      user: req.user,
      meta: getReqMeta(req)
    });
    return ApiResponse.success(res, gstReturn, 'GST return marked as reviewed by taxpayer');
  } catch (error) {
    next(error);
  }
};

export const requestGstFilingOtp = async (req, res, next) => {
  try {
    const otpSession = await requestFilingOtp({
      sellerId: req.sellerId,
      returnId: req.params.id,
      user: req.user,
      meta: getReqMeta(req)
    });
    return ApiResponse.success(res, otpSession, 'Mock OTP/EVC session initiated');
  } catch (error) {
    next(error);
  }
};

export const authorizeGstFiling = async (req, res, next) => {
  try {
    const { sessionRef, otp, authMode, taxpayerConfirmed } = req.body;
    const gstReturn = await authorizeReturnFiling({
      sellerId: req.sellerId,
      returnId: req.params.id,
      sessionRef,
      otp,
      authMode,
      taxpayerConfirmed,
      user: req.user,
      meta: getReqMeta(req)
    });
    return ApiResponse.success(res, gstReturn, 'GST return explicitly authorized for filing');
  } catch (error) {
    next(error);
  }
};

export const submitGstFiling = async (req, res, next) => {
  try {
    const { idempotencyKey, authMode } = req.body;
    const result = await submitReturnFiling({
      sellerId: req.sellerId,
      returnId: req.params.id,
      idempotencyKey,
      authMode,
      user: req.user,
      meta: getReqMeta(req)
    });
    return ApiResponse.success(
      res,
      result,
      result.idempotentReplay ? 'Idempotent filing replay returned' : 'GST return submission processed'
    );
  } catch (error) {
    next(error);
  }
};

export const listGstFilings = async (req, res, next) => {
  try {
    const filings = await GSTFiling.find({ sellerId: req.sellerId })
      .sort({ createdAt: -1 })
      .lean();
    return ApiResponse.success(res, filings, 'GST filings fetched successfully');
  } catch (error) {
    next(error);
  }
};

export const reconcileGstFiling = async (req, res, next) => {
  try {
    const result = await reconcileFilingStatus({
      sellerId: req.sellerId,
      filingId: req.params.id,
      user: req.user,
      meta: getReqMeta(req)
    });
    return ApiResponse.success(res, result, 'GST filing status reconciled');
  } catch (error) {
    next(error);
  }
};

/**
 * 6. Phase 2B — Mock PMT-06 Challan & CPIN/CIN Status Endpoints
 */
export const listGstChallans = async (req, res, next) => {
  try {
    const challans = await GSTChallan.find({ sellerId: req.sellerId })
      .sort({ createdAt: -1 })
      .lean();
    const payments = await GSTPayment.find({ sellerId: req.sellerId })
      .sort({ createdAt: -1 })
      .lean();
    return ApiResponse.success(res, { challans, payments }, 'GST challans fetched successfully');
  } catch (error) {
    next(error);
  }
};

export const createGstChallan = async (req, res, next) => {
  try {
    const { returnPeriod, gstReturnId, taxBreakup, paymentMode, idempotencyKey } = req.body;
    const result = await generateMockChallan({
      sellerId: req.sellerId,
      returnPeriod,
      gstReturnId,
      taxBreakup,
      paymentMode,
      idempotencyKey,
      user: req.user,
      meta: getReqMeta(req)
    });
    return ApiResponse.created(res, result, 'Mock PMT-06 challan generated');
  } catch (error) {
    next(error);
  }
};

export const initiateGstChallanPayment = async (req, res, next) => {
  try {
    const { paymentMode, bankName, taxpayerConfirmed, idempotencyKey } = req.body;
    const result = await initiateMockChallanPayment({
      sellerId: req.sellerId,
      challanId: req.params.id,
      paymentMode,
      bankName,
      taxpayerConfirmed,
      idempotencyKey,
      user: req.user,
      meta: getReqMeta(req)
    });
    return ApiResponse.success(res, result, 'Mock challan payment initiated');
  } catch (error) {
    next(error);
  }
};

export const reconcileGstChallan = async (req, res, next) => {
  try {
    const result = await reconcileChallanPaymentStatus({
      sellerId: req.sellerId,
      challanId: req.params.id,
      user: req.user,
      meta: getReqMeta(req)
    });
    return ApiResponse.success(res, result, 'Mock challan payment status reconciled');
  } catch (error) {
    next(error);
  }
};

export const listGstAuditLogs = async (req, res, next) => {
  try {
    const logs = await GSTAuditLog.find({ sellerId: req.sellerId })
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    return ApiResponse.success(res, logs, 'GST audit logs fetched successfully');
  } catch (error) {
    next(error);
  }
};

export const getGspHealthStatus = async (req, res, next) => {
  try {
    const active = getActiveGspAdapter();
    const activeHealth = await active.healthCheck();
    const sandboxHealth = await getDisabledSandboxAdapter().healthCheck();
    return ApiResponse.success(
      res,
      { active: activeHealth, available: [activeHealth, sandboxHealth] },
      'GSP adapter health fetched'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * 7. Tenant-scoped GST Registration & GSTIN Profile (Read-only)
 */
export const getTenantGstRegistration = async (req, res, next) => {
  try {
    const [seller, registration] = await Promise.all([
      Seller.findById(req.sellerId)
        .select('businessName tradeName sellerType gstin pan stateCode stateName address contact status')
        .lean(),
      GSTRegistration.findOne({ sellerId: req.sellerId }).lean()
    ]);

    const validation = validateSellerGstProfile(seller);
    return ApiResponse.success(
      res,
      {
        seller,
        registration,
        validation: {
          isValid: validation.isValid,
          gstin: validation.gstin,
          stateCode: validation.stateCode,
          errors: validation.errors
        }
      },
      'GST registration profile fetched'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * 8. Company Admin Read-Only Partner GST Monitoring Overview
 * Restricted strictly to Company Admin / Super Admin via requireCompanyAdmin.
 */
export const getAdminGstMonitoringOverview = async (req, res, next) => {
  try {
    const [partners, returns, filings, challans, payments, auditLogs] = await Promise.all([
      Seller.find({ sellerType: { $in: ['DEALER', 'DISTRIBUTOR'] } })
        .select('businessName tradeName sellerType gstin stateCode stateName status')
        .sort({ businessName: 1 })
        .limit(100)
        .lean(),
      GSTReturn.find({})
        .populate('sellerId', 'businessName sellerType gstin')
        .sort({ updatedAt: -1 })
        .limit(100)
        .lean(),
      GSTFiling.find({})
        .populate('sellerId', 'businessName sellerType gstin')
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      GSTChallan.find({})
        .populate('sellerId', 'businessName sellerType gstin')
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      GSTPayment.find({})
        .populate('sellerId', 'businessName sellerType gstin')
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      GSTAuditLog.find({})
        .populate('sellerId', 'businessName sellerType gstin')
        .sort({ createdAt: -1 })
        .limit(100)
        .lean()
    ]);

    const active = getActiveGspAdapter();
    const activeHealth = await active.healthCheck();
    const sandboxHealth = await getDisabledSandboxAdapter().healthCheck();

    return ApiResponse.success(
      res,
      {
        mode: 'MOCK',
        readOnly: true,
        partners,
        returns,
        filings,
        challans,
        payments,
        auditLogs,
        gspHealth: { active: activeHealth, available: [activeHealth, sandboxHealth] }
      },
      'Admin GST monitoring overview fetched'
    );
  } catch (error) {
    next(error);
  }
};
