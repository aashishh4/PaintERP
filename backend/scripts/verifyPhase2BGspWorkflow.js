import http from 'node:http';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { Seller } from '../src/models/Seller.js';
import { Party } from '../src/models/Party.js';
import { Invoice } from '../src/models/Invoice.js';
import { Purchase } from '../src/models/Purchase.js';
import { GSTReturn } from '../src/models/GSTReturn.js';
import { GSTFiling } from '../src/models/GSTFiling.js';
import { GSTChallan } from '../src/models/GSTChallan.js';
import { GSTPayment } from '../src/models/GSTPayment.js';
import { GSTAuditLog } from '../src/models/GSTAuditLog.js';
import { PERMISSIONS, USER_ROLES } from '../src/constants/roles.js';
import {
  getActiveGspAdapter,
  getDisabledSandboxAdapter,
  getMockGspAdapterForTests
} from '../src/services/gsp/gspAdapterFactory.js';

let passed = 0;
let failed = 0;

function assert(cond, label, details = '') {
  if (cond) {
    console.log(`  [PASS] ${label}`);
    passed += 1;
  } else {
    console.error(`  [FAIL] ${label}${details ? ` — ${details}` : ''}`);
    failed += 1;
  }
}

const signToken = (user) =>
  jwt.sign(
    {
      userId: user._id.toString(),
      role: user.role,
      sellerId: user.sellerId ? user.sellerId.toString() : null
    },
    ENV.JWT_SECRET,
    { expiresIn: '1h' }
  );

async function httpRequest(baseUrl, method, path, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, data: json };
}

async function runTests() {
  console.log('\n--- 1. GSP Adapter Isolation & Mock-Only Verification ---');
  const activeAdapter = getActiveGspAdapter();
  assert(activeAdapter.providerCode === 'MOCK', 'Default active GSP adapter is MOCK (MockGspAdapter)');

  let sandboxBlocked = false;
  try {
    getActiveGspAdapter('SANDBOX');
  } catch (err) {
    sandboxBlocked = err.statusCode === 503;
  }
  assert(sandboxBlocked, 'Sandbox GSP adapter is strictly disabled (503) pending approval');

  const sandboxHealth = await getDisabledSandboxAdapter().healthCheck();
  assert(sandboxHealth.disabled === true && sandboxHealth.healthy === false, 'Sandbox adapter health reports disabled');

  console.log('\n--- 2. End-to-End Mock Filing, Authorization, Idempotency, Retry, Challan & Tenant Isolation ---');
  await mongoose.connect(ENV.MONGODB_URI);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  const ts = Date.now();
  const createdIds = { sellers: [], users: [], parties: [], invoices: [], purchases: [] };
  const mockAdapter = getMockGspAdapterForTests();

  try {
    const sellerA = await Seller.create({
      businessName: 'Phase2B Dealer A',
      sellerType: 'DEALER',
      gstin: '27AABCP3333A1Z5',
      stateCode: '27',
      stateName: 'Maharashtra',
      address: { street: 'MG Road', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
      status: 'ACTIVE'
    });
    const sellerB = await Seller.create({
      businessName: 'Phase2B Dealer B',
      sellerType: 'DEALER',
      gstin: '23AABCP4444B1Z5',
      stateCode: '23',
      stateName: 'Madhya Pradesh',
      address: { street: 'MP Nagar', city: 'Bhopal', state: 'Madhya Pradesh', pincode: '462001' },
      status: 'ACTIVE'
    });
    createdIds.sellers.push(sellerA._id, sellerB._id);

    const ownerA = await User.create({
      name: 'Owner A',
      email: `p2b.ownerA.${ts}@test.local`,
      passwordHash: 'TestHash123!',
      role: USER_ROLES.DEALER,
      sellerId: sellerA._id,
      status: 'ACTIVE'
    });
    const staffPrepOnly = await User.create({
      name: 'Staff Prep Only',
      email: `p2b.prep.${ts}@test.local`,
      passwordHash: 'TestHash123!',
      role: USER_ROLES.ACCOUNTS_STAFF,
      sellerId: sellerA._id,
      permissions: [PERMISSIONS.GST_VIEW, PERMISSIONS.GST_PREPARE],
      status: 'ACTIVE'
    });
    const ownerB = await User.create({
      name: 'Owner B',
      email: `p2b.ownerB.${ts}@test.local`,
      passwordHash: 'TestHash123!',
      role: USER_ROLES.DEALER,
      sellerId: sellerB._id,
      status: 'ACTIVE'
    });
    createdIds.users.push(ownerA._id, staffPrepOnly._id, ownerB._id);

    const partyA = await Party.create({
      sellerId: sellerA._id,
      name: 'Buyer A',
      partyType: 'CUSTOMER',
      gstin: '27AABCC5555E1Z5',
      stateCode: '27',
      stateName: 'Maharashtra',
      address: { street: 'FC Road', city: 'Pune', state: 'Maharashtra', pincode: '411004' }
    });
    createdIds.parties.push(partyA._id);

    const invA = await Invoice.create({
      sellerId: sellerA._id,
      partyId: partyA._id,
      buyerDetails: {
        name: 'Buyer A',
        gstin: partyA.gstin,
        stateCode: '27',
        stateName: 'Maharashtra'
      },
      placeOfSupply: '27-Maharashtra',
      invoiceNumber: `P2B-${ts}`,
      invoiceDate: new Date('2026-12-10T10:00:00Z'),
      createdAt: new Date('2026-12-10T10:00:00Z'),
      items: [
        {
          productId: new mongoose.Types.ObjectId(),
          productName: 'Luxury Emulsion',
          packSize: '20L',
          hsnCode: '3209',
          quantity: 2,
          unitPrice: 1000,
          taxableAmount: 2000,
          gstRate: 18,
          cgstAmount: 180,
          sgstAmount: 180,
          igstAmount: 0,
          totalAmount: 2360
        }
      ],
      totalTaxableAmount: 2000,
      totalCgst: 180,
      totalSgst: 180,
      totalIgst: 0,
      grandTotal: 2360,
      dueAmount: 2360,
      status: 'ACTIVE'
    });
    createdIds.invoices.push(invA._id);

    const purA = await Purchase.create({
      sellerId: sellerA._id,
      supplierId: partyA._id,
      supplierName: 'Supplier A',
      purchaseNumber: `P2B-PUR-${ts}`,
      purchaseDate: new Date('2026-12-08T10:00:00Z'),
      createdAt: new Date('2026-12-08T10:00:00Z'),
      subTotal: 1000,
      taxTotal: 180,
      grandTotal: 1180,
      items: [
        {
          productId: new mongoose.Types.ObjectId(),
          productName: 'Pigment',
          packSize: '10L',
          batchNumber: 'B2B',
          quantity: 1,
          unitPrice: 1000,
          taxableAmount: 1000,
          gstRate: 18,
          cgstAmount: 90,
          sgstAmount: 90,
          igstAmount: 0,
          totalAmount: 1180
        }
      ]
    });
    createdIds.purchases.push(purA._id);

    const tokA = signToken(ownerA);
    const tokPrep = signToken(staffPrepOnly);
    const tokB = signToken(ownerB);

    // Health endpoint
    const healthRes = await httpRequest(baseUrl, 'GET', '/gst/gsp/health', { token: tokA });
    assert(
      healthRes.status === 200 && healthRes.data?.data?.active?.providerCode === 'MOCK',
      'GET /gst/gsp/health reports MOCK active and SANDBOX disabled'
    );

    // Step 1: Prepare GSTR-1 Draft
    const draftRes = await httpRequest(baseUrl, 'POST', '/gst/returns/draft', {
      token: tokPrep,
      body: { returnType: 'GSTR1', returnPeriod: '122026' }
    });
    const gstr1Id = draftRes.data?.data?._id;
    assert(
      draftRes.status === 201 && draftRes.data?.data?.status === 'DRAFT',
      'POST /gst/returns/draft creates GSTR-1 DRAFT'
    );

    // Unauthorized submit directly from DRAFT must fail
    const unauthSubmit = await httpRequest(baseUrl, 'POST', `/gst/returns/${gstr1Id}/submit`, {
      token: tokA,
      body: { idempotencyKey: `unauth-${ts}` }
    });
    assert(unauthSubmit.status === 400, 'Submitting DRAFT return without authorization is rejected (400)');

    // Step 2: Validate
    const valRes = await httpRequest(baseUrl, 'POST', `/gst/returns/${gstr1Id}/validate`, { token: tokPrep });
    assert(valRes.status === 200 && valRes.data?.data?.status === 'VALIDATED', 'Validate transitions DRAFT -> VALIDATED');

    // Step 3: Taxpayer Review
    const revRes = await httpRequest(baseUrl, 'POST', `/gst/returns/${gstr1Id}/review`, { token: tokPrep });
    assert(
      revRes.status === 200 && revRes.data?.data?.status === 'TAXPAYER_REVIEW',
      'Review transitions VALIDATED -> TAXPAYER_REVIEW'
    );

    // RBAC: Staff with only gst:prepare cannot request OTP, authorize, or submit
    const staffOtpDenied = await httpRequest(baseUrl, 'POST', `/gst/returns/${gstr1Id}/request-otp`, {
      token: tokPrep
    });
    assert(staffOtpDenied.status === 403, 'STAFF without gst:file gets 403 on request-otp');

    // Cross-tenant isolation: Owner B cannot access or authorize Tenant A's return
    const crossGet = await httpRequest(baseUrl, 'GET', `/gst/returns/${gstr1Id}`, { token: tokB });
    const crossOtp = await httpRequest(baseUrl, 'POST', `/gst/returns/${gstr1Id}/request-otp`, { token: tokB });
    assert(
      crossGet.status === 404 && crossOtp.status === 404,
      'Cross-tenant access to Tenant A return is blocked (404)'
    );

    // Step 4: Request Mock OTP & Explicit Taxpayer Authorization
    const otpRes = await httpRequest(baseUrl, 'POST', `/gst/returns/${gstr1Id}/request-otp`, { token: tokA });
    const sessionRef = otpRes.data?.data?.sessionRef;
    assert(otpRes.status === 200 && Boolean(sessionRef), 'Mock OTP session created');

    const noConfirmAuth = await httpRequest(baseUrl, 'POST', `/gst/returns/${gstr1Id}/authorize`, {
      token: tokA,
      body: { sessionRef, otp: '575757', taxpayerConfirmed: false }
    });
    assert(noConfirmAuth.status === 400, 'Authorization without explicit taxpayerConfirmed=true is rejected (400)');

    const badOtpAuth = await httpRequest(baseUrl, 'POST', `/gst/returns/${gstr1Id}/authorize`, {
      token: tokA,
      body: { sessionRef, otp: '000000', taxpayerConfirmed: true }
    });
    assert(badOtpAuth.status === 400, 'Invalid mock OTP is rejected (400)');

    const goodAuth = await httpRequest(baseUrl, 'POST', `/gst/returns/${gstr1Id}/authorize`, {
      token: tokA,
      body: { sessionRef, otp: '575757', authMode: 'MOCK', taxpayerConfirmed: true }
    });
    assert(
      goodAuth.status === 200 && goodAuth.data?.data?.status === 'AUTHORIZED',
      'Explicit taxpayer authorization with mock OTP transitions to AUTHORIZED'
    );

    // Step 5: Submit & Idempotency & Duplicate Prevention
    const idemKey1 = `gstr1-submit-${ts}`;
    const sub1 = await httpRequest(baseUrl, 'POST', `/gst/returns/${gstr1Id}/submit`, {
      token: tokA,
      body: { idempotencyKey: idemKey1, authMode: 'MOCK' }
    });
    assert(
      sub1.status === 200 &&
        sub1.data?.data?.filing?.status === 'FILED' &&
        String(sub1.data?.data?.filing?.arn || '').startsWith('MOCKARN'),
      'Mock GSTR-1 filing succeeds with FILED status and MOCKARN-prefixed mock ARN'
    );

    const replay1 = await httpRequest(baseUrl, 'POST', `/gst/returns/${gstr1Id}/submit`, {
      token: tokA,
      body: { idempotencyKey: idemKey1, authMode: 'MOCK' }
    });
    assert(
      replay1.status === 200 && replay1.data?.data?.idempotentReplay === true,
      'Same idempotencyKey returns idempotent replay without duplicate filing'
    );

    const dupNewKey = await httpRequest(baseUrl, 'POST', `/gst/returns/${gstr1Id}/submit`, {
      token: tokA,
      body: { idempotencyKey: `gstr1-dup-${ts}`, authMode: 'MOCK' }
    });
    assert(dupNewKey.status === 409, 'Duplicate submission on already FILED return is blocked (409)');

    // Verify no OTP is persisted in AuditLog
    const auditLogs = await GSTAuditLog.find({ sellerId: sellerA._id }).lean();
    const hasOtpLeak = auditLogs.some((l) => JSON.stringify(l).includes('575757'));
    assert(auditLogs.length >= 5 && !hasOtpLeak, 'GSTAuditLog records full workflow and never stores OTPs');

    // Step 6: GSTR-3B Failed Submission & Retry Handling
    const draft3b = await httpRequest(baseUrl, 'POST', '/gst/returns/draft', {
      token: tokA,
      body: { returnType: 'GSTR3B', returnPeriod: '122026' }
    });
    const gstr3bId = draft3b.data?.data?._id;
    await httpRequest(baseUrl, 'POST', `/gst/returns/${gstr3bId}/validate`, { token: tokA });
    await httpRequest(baseUrl, 'POST', `/gst/returns/${gstr3bId}/review`, { token: tokA });
    const otp3b = await httpRequest(baseUrl, 'POST', `/gst/returns/${gstr3bId}/request-otp`, { token: tokA });
    await httpRequest(baseUrl, 'POST', `/gst/returns/${gstr3bId}/authorize`, {
      token: tokA,
      body: { sessionRef: otp3b.data.data.sessionRef, otp: '575757', taxpayerConfirmed: true }
    });

    mockAdapter.setMockOutcomeForTest(`${sellerA.gstin}:GSTR3B:122026`, 'FAIL');
    const failedSub = await httpRequest(baseUrl, 'POST', `/gst/returns/${gstr3bId}/submit`, {
      token: tokA,
      body: { idempotencyKey: `3b-fail-${ts}` }
    });
    assert(
      failedSub.status === 200 &&
        failedSub.data?.data?.filing?.status === 'FAILED' &&
        failedSub.data?.data?.gstReturn?.status === 'FAILED',
      'Simulated GSP failure sets both GSTFiling and GSTReturn to FAILED'
    );

    mockAdapter.setMockOutcomeForTest(`${sellerA.gstin}:GSTR3B:122026`, null);
    const retrySub = await httpRequest(baseUrl, 'POST', `/gst/returns/${gstr3bId}/submit`, {
      token: tokA,
      body: { idempotencyKey: `3b-retry-${ts}` }
    });
    assert(
      retrySub.status === 200 &&
        retrySub.data?.data?.filing?.attemptNumber === 2 &&
        retrySub.data?.data?.filing?.status === 'FILED',
      'Retry submission succeeds (attemptNumber=2, FILED)'
    );

    // Step 7: Timeout Uncertain + Reconcile (using 112026 period)
    const draftTimeout = await httpRequest(baseUrl, 'POST', '/gst/returns/draft', {
      token: tokA,
      body: { returnType: 'GSTR1', returnPeriod: '112026' }
    });
    const toId = draftTimeout.data?.data?._id;
    await httpRequest(baseUrl, 'POST', `/gst/returns/${toId}/validate`, { token: tokA });
    await httpRequest(baseUrl, 'POST', `/gst/returns/${toId}/review`, { token: tokA });
    const otpTo = await httpRequest(baseUrl, 'POST', `/gst/returns/${toId}/request-otp`, { token: tokA });
    await httpRequest(baseUrl, 'POST', `/gst/returns/${toId}/authorize`, {
      token: tokA,
      body: { sessionRef: otpTo.data.data.sessionRef, otp: '575757', taxpayerConfirmed: true }
    });

    mockAdapter.setMockOutcomeForTest(`${sellerA.gstin}:GSTR1:112026`, 'TIMEOUT');
    const toSub = await httpRequest(baseUrl, 'POST', `/gst/returns/${toId}/submit`, {
      token: tokA,
      body: { idempotencyKey: `to-sub-${ts}` }
    });
    const toFilingId = toSub.data?.data?.filing?._id;
    assert(
      toSub.data?.data?.filing?.status === 'TIMEOUT_UNCERTAIN' &&
        toSub.data?.data?.gstReturn?.status === 'SUBMITTED',
      'Simulated GSP timeout marks filing TIMEOUT_UNCERTAIN and keeps return SUBMITTED'
    );

    const blockedRetryDuringUncertain = await httpRequest(baseUrl, 'POST', `/gst/returns/${toId}/submit`, {
      token: tokA,
      body: { idempotencyKey: `to-dup-${ts}` }
    });
    assert(
      blockedRetryDuringUncertain.status === 409,
      'Blocks new submission while TIMEOUT_UNCERTAIN submission is pending reconciliation (409)'
    );

    mockAdapter.setMockOutcomeForTest(`${sellerA.gstin}:GSTR1:112026`, null);
    const reconcileRes = await httpRequest(baseUrl, 'POST', `/gst/filings/${toFilingId}/reconcile`, {
      token: tokA
    });
    assert(
      reconcileRes.status === 200 &&
        reconcileRes.data?.data?.filing?.status === 'FILED' &&
        Boolean(reconcileRes.data?.data?.filing?.arn),
      'POST /gst/filings/:id/reconcile resolves TIMEOUT_UNCERTAIN to FILED with ARN'
    );

    // Step 8: Mock PMT-06 Challan & CPIN/CIN Status Tracking
    const challanDenied = await httpRequest(baseUrl, 'POST', '/gst/challans', {
      token: tokPrep,
      body: {
        returnPeriod: '122026',
        taxBreakup: { cgst: { tax: 90 }, sgst: { tax: 90 } },
        idempotencyKey: `ch-denied-${ts}`
      }
    });
    assert(challanDenied.status === 403, 'STAFF without gst:pay gets 403 on challan creation');

    const challanRes = await httpRequest(baseUrl, 'POST', '/gst/challans', {
      token: tokA,
      body: {
        returnPeriod: '122026',
        gstReturnId: gstr3bId,
        taxBreakup: { cgst: { tax: 90 }, sgst: { tax: 90 } },
        paymentMode: 'UPI',
        idempotencyKey: `ch-${ts}`
      }
    });
    const challanId = challanRes.data?.data?.challan?._id;
    const cpin = challanRes.data?.data?.challan?.cpin;
    assert(
      challanRes.status === 201 && Boolean(cpin) && challanRes.data?.data?.challan?.totalAmount === 180,
      'Mock PMT-06 challan generated with CPIN and totalAmount 180'
    );

    const payNoConfirm = await httpRequest(baseUrl, 'POST', `/gst/challans/${challanId}/pay`, {
      token: tokA,
      body: { paymentMode: 'UPI', taxpayerConfirmed: false, idempotencyKey: `pay-${ts}` }
    });
    assert(payNoConfirm.status === 400, 'Mock payment initiation rejected without taxpayerConfirmed=true (400)');

    const payRes = await httpRequest(baseUrl, 'POST', `/gst/challans/${challanId}/pay`, {
      token: tokA,
      body: { paymentMode: 'UPI', taxpayerConfirmed: true, idempotencyKey: `pay-${ts}` }
    });
    assert(
      payRes.status === 200 && payRes.data?.data?.payment?.status === 'PENDING',
      'Mock payment initiated in PENDING status'
    );

    const recChallan = await httpRequest(baseUrl, 'POST', `/gst/challans/${challanId}/reconcile`, {
      token: tokA
    });
    assert(
      recChallan.status === 200 &&
        recChallan.data?.data?.challan?.status === 'PAID' &&
        String(recChallan.data?.data?.challan?.cpin || '').startsWith('MOCK') &&
        recChallan.data?.data?.payment?.status === 'RECONCILED' &&
        String(recChallan.data?.data?.payment?.brn || '').startsWith('MOCKBRN') &&
        String(recChallan.data?.data?.payment?.cin || '').startsWith('MOCKCIN'),
      'Challan reconciliation retrieves MOCK-prefixed CPIN/BRN/CIN and marks payment RECONCILED & challan PAID'
    );

    // Step 9: Registration & Company Admin Monitoring RBAC
    const regResA = await httpRequest(baseUrl, 'GET', '/gst/registration', { token: tokA });
    assert(
      regResA.status === 200 && regResA.data?.data?.validation?.gstin === sellerA.gstin,
      'GET /gst/registration returns tenant GSTIN profile'
    );

    const dealerAdminDenied = await httpRequest(baseUrl, 'GET', '/gst/admin/overview', { token: tokA });
    assert(
      dealerAdminDenied.status === 403,
      'Dealer token is rejected (403) on Company Admin /gst/admin/overview'
    );

    const adminUser = await User.create({
      name: 'Company Admin Test',
      email: `p2b.admin.${ts}@test.local`,
      passwordHash: 'TestHash123!',
      role: USER_ROLES.COMPANY_ADMIN,
      status: 'ACTIVE'
    });
    createdIds.users.push(adminUser._id);
    const tokAdmin = signToken(adminUser);
    const adminOverview = await httpRequest(baseUrl, 'GET', '/gst/admin/overview', { token: tokAdmin });
    assert(
      adminOverview.status === 200 && adminOverview.data?.data?.readOnly === true && adminOverview.data?.data?.mode === 'MOCK',
      'Company Admin gets read-only MOCK overview on GET /gst/admin/overview'
    );
  } finally {
    mockAdapter.clearTestOverrides();
    await GSTAuditLog.collection.deleteMany({ sellerId: { $in: createdIds.sellers } });
    await GSTPayment.deleteMany({ sellerId: { $in: createdIds.sellers } });
    await GSTChallan.deleteMany({ sellerId: { $in: createdIds.sellers } });
    await GSTFiling.deleteMany({ sellerId: { $in: createdIds.sellers } });
    await GSTReturn.deleteMany({ sellerId: { $in: createdIds.sellers } });
    await Invoice.deleteMany({ _id: { $in: createdIds.invoices } });
    await Purchase.deleteMany({ _id: { $in: createdIds.purchases } });
    await Party.deleteMany({ _id: { $in: createdIds.parties } });
    await User.deleteMany({ _id: { $in: createdIds.users } });
    await Seller.deleteMany({ _id: { $in: createdIds.sellers } });

    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }
}

try {
  await runTests();
  console.log(`\nPhase 2B Mock GSP Workflow Summary: ${passed} passed, ${failed} failed.`);
  process.exit(failed > 0 ? 1 : 0);
} catch (err) {
  console.error('Phase 2B test runner crashed:', err);
  process.exit(1);
}
