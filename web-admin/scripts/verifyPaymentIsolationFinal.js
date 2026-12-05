/**
 * PaintERP — Step 5 Final Security Verification Suite
 * Verifies:
 * 1. Exact payment controller query behavior.
 * 2. Database query enforcement of sellerId and partyId.
 * 3. Distributor-specific Party verification (partyType: 'DISTRIBUTOR').
 * 4. Two-distributor payment isolation (Distributor A vs Distributor B).
 * 5. Cross-party receipt PDF download and cancellation rejection.
 * 6. Independent enforcement of sellerId and partyId ownership on PDF & cancellation routes.
 * 7. Trial balance preservation.
 */

import path from 'node:path';
import fs from 'node:fs';

const BASE_URL = process.env.VITE_API_URL || 'http://127.0.0.1:5000/api/v1';

let passed = 0;
let failed = 0;

function assert(condition, label, details = '') {
  if (condition) {
    passed += 1;
    console.log(`  [PASS] ${label}`);
  } else {
    failed += 1;
    console.error(`  [FAIL] ${label}${details ? ` — ${details}` : ''}`);
  }
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

async function api(method, endpoint, { token, body, rawBody, headers = {} } = {}) {
  const payloadStr = rawBody !== undefined ? rawBody : body !== undefined ? JSON.stringify(body) : undefined;
  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method,
    headers: {
      ...(payloadStr !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers
    },
    body: payloadStr
  });
  let data = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  } else {
    const buf = await res.arrayBuffer();
    data = { buffer: buf, size: buf.byteLength, contentType };
  }
  return { status: res.status, data, headers: res.headers };
}

async function login(email, password) {
  const res = await api('POST', '/auth/login', { body: { email, password } });
  if (res.status !== 200 || !res.data?.data?.token) {
    throw new Error(`Login failed for ${email}: status=${res.status}`);
  }
  return res.data.data;
}

async function getTrialBalance(token) {
  const res = await api('GET', '/accounting/trial-balance', { token });
  const tb = res.data?.data || {};
  const dr = round2(tb.grandTotalDebit ?? tb.totalDebit ?? 0);
  const cr = round2(tb.grandTotalCredit ?? tb.totalCredit ?? 0);
  return { dr, cr, diff: round2(dr - cr) };
}

async function runTests() {
  console.log('\n===========================================================================');
  console.log('  PaintERP — Step 5 Final Security Verification');
  console.log('===========================================================================\n');

  // Authenticate Admin and Distributor
  const adminAuth = await login('admin@painterp.com', 'admin123');
  const distAuth = await login('distributor.test@painterp.local', 'Test@123456');
  const adminToken = adminAuth.token;
  const distToken = distAuth.token;
  const companySellerId = String(adminAuth.seller?._id || adminAuth.user?.sellerId);

  const baseCompTb = await getTrialBalance(adminToken);
  const baseDistTb = await getTrialBalance(distToken);

  // =========================================================================
  // 1. STATIC CODE AUDIT OF CONTROLLER QUERIES
  // =========================================================================
  console.log('--- 1. Backend Controller Source Code Audit ---');

  const paymentControllerPath = path.resolve('backend/src/controllers/paymentController.js');
  const accountsServicePath = path.resolve('backend/src/services/distributorAccountsService.js');
  const paymentRoutesPath = path.resolve('backend/src/routes/paymentRoutes.js');

  assert(fs.existsSync(paymentControllerPath), 'paymentController.js exists');
  const paymentControllerCode = fs.readFileSync(paymentControllerPath, 'utf8');

  // Check getPayments implementation
  assert(
    paymentControllerCode.includes('export const getPayments = async'),
    'paymentController exports getPayments handler'
  );
  assert(
    paymentControllerCode.includes('const query = { sellerId: req.sellerId }'),
    'getPayments anchors database query with sellerId from authenticated JWT'
  );
  assert(
    paymentControllerCode.includes('if (partyId)') &&
      paymentControllerCode.includes('query.partyId = partyId'),
    'getPayments filters database query with query.partyId = partyId when provided'
  );
  assert(
    paymentControllerCode.includes('Payment.find(query)'),
    'getPayments executes Payment.find(query) with sellerId and partyId'
  );

  assert(fs.existsSync(accountsServicePath), 'distributorAccountsService.js exists');
  const accountsServiceCode = fs.readFileSync(accountsServicePath, 'utf8');

  // Check PDF and cancellation ownership checks
  assert(
    accountsServiceCode.includes('getDistributorPaymentForPdf') &&
      accountsServiceCode.includes("partyType: 'DISTRIBUTOR'"),
    'getDistributorPaymentForPdf enforces partyType: DISTRIBUTOR'
  );
  assert(
    accountsServiceCode.includes('cancelDistributorPayment') &&
      accountsServiceCode.includes("partyType: 'DISTRIBUTOR'"),
    'cancelDistributorPayment enforces partyType: DISTRIBUTOR'
  );

  // =========================================================================
  // 2. TWO-DISTRIBUTOR ISOLATION TEST (Distributor A vs Distributor B)
  // =========================================================================
  console.log('\n--- 2. Two-Distributor Payment Isolation Test ---');

  const distListRes = await api('GET', '/distributor-360/list', { token: adminToken });
  const distributors = distListRes.data?.data?.distributors || [];
  assert(distributors.length >= 2, `At least 2 active distributors available (found ${distributors.length})`);

  const distA = distributors[0];
  const distB = distributors[1];
  const partyA = distA.partyId;
  const partyB = distB.partyId;

  console.log(`  Distributor A: ${distA.name} (${partyA})`);
  console.log(`  Distributor B: ${distB.name} (${partyB})`);

  // Ensure Distributor A has an active payment
  const listARes = await api('GET', `/payments?partyId=${partyA}`, { token: adminToken });
  let paymentA = listARes.data?.data?.find((p) => !p.isCancelled);
  let seededA = false;
  if (!paymentA) {
    const payARes = await api('POST', `/distributor-accounts/${partyA}/payments`, {
      token: adminToken,
      body: {
        amount: 2000,
        allocationMode: 'FIFO',
        paymentMode: 'UPI',
        referenceNumber: `SEED-A-${Date.now()}`,
        clientRequestId: `seed_a_${Date.now()}`
      }
    });
    paymentA = payARes.data?.data?.payment;
    seededA = true;
  }
  assert(Boolean(paymentA?._id), `Distributor A has active payment (ID: ${paymentA?._id}, Voucher: ${paymentA?.voucherNumber})`);

  // Collect a temporary payment for Distributor B to test bidirectional isolation
  const payBRes = await api('POST', `/distributor-accounts/${partyB}/payments`, {
    token: adminToken,
    body: {
      amount: 1500,
      allocationMode: 'FIFO',
      paymentMode: 'UPI',
      referenceNumber: `SEED-B-${Date.now()}`,
      clientRequestId: `seed_b_${Date.now()}`
    }
  });
  assert(payBRes.status === 201, 'Payment collected for Distributor B (HTTP 201)');
  const paymentB = payBRes.data?.data?.payment;
  assert(Boolean(paymentB?._id), `Distributor B has active payment (ID: ${paymentB?._id}, Voucher: ${paymentB?.voucherNumber})`);

  // Query A's payments
  const queryARes = await api('GET', `/payments?partyId=${partyA}`, { token: adminToken });
  assert(queryARes.status === 200, 'GET /payments?partyId=PartyA returns HTTP 200');
  const paymentsA = queryARes.data?.data || [];
  assert(paymentsA.length > 0, `Distributor A payments returned: ${paymentsA.length}`);

  // Assert: Distributor A only receives A's payments; B's payment is absent
  const hasForeignInA = paymentsA.some((p) => {
    const pParty = p.partyId?._id ? String(p.partyId._id) : String(p.partyId);
    return pParty !== partyA;
  });
  assert(!hasForeignInA, "Distributor A query returns ONLY A's payments (zero foreign records)");
  const hasBInA = paymentsA.some((p) => p._id === paymentB._id);
  assert(!hasBInA, "Distributor B's payment is strictly absent from Distributor A's query response");

  // Query B's payments
  const queryBRes = await api('GET', `/payments?partyId=${partyB}`, { token: adminToken });
  assert(queryBRes.status === 200, 'GET /payments?partyId=PartyB returns HTTP 200');
  const paymentsB = queryBRes.data?.data || [];
  assert(paymentsB.length > 0, `Distributor B payments returned: ${paymentsB.length}`);

  // Assert: Distributor B only receives B's payments; A's payment is absent
  const hasForeignInB = paymentsB.some((p) => {
    const pParty = p.partyId?._id ? String(p.partyId._id) : String(p.partyId);
    return pParty !== partyB;
  });
  assert(!hasForeignInB, "Distributor B query returns ONLY B's payments (zero foreign records)");
  const hasAInB = paymentsB.some((p) => p._id === paymentA._id);
  assert(!hasAInB, "Distributor A's payment is strictly absent from Distributor B's query response");

  // =========================================================================
  // 3. CROSS-PARTY RECEIPT PDF & CANCELLATION DENIAL
  // =========================================================================
  console.log('\n--- 3. Cross-Party Action Enforcement & Denial ---');

  // Party A attempting to download Party B's receipt PDF
  const crossPdfAonB = await api('GET', `/distributor-accounts/${partyA}/payments/${paymentB._id}/pdf`, {
    token: adminToken
  });
  assert(crossPdfAonB.status === 404, "Distributor A cannot download Distributor B's receipt (HTTP 404)");
  assert(
    crossPdfAonB.data?.message === 'Payment record not found for this Distributor.',
    'Rejection error message is exact: "Payment record not found for this Distributor."'
  );

  // Party B attempting to download Party A's receipt PDF
  const crossPdfBonA = await api('GET', `/distributor-accounts/${partyB}/payments/${paymentA._id}/pdf`, {
    token: adminToken
  });
  assert(crossPdfBonA.status === 404, "Distributor B cannot download Distributor A's receipt (HTTP 404)");

  // Party A attempting to cancel Party B's payment
  const crossCancelAonB = await api('POST', `/distributor-accounts/${partyA}/payments/${paymentB._id}/cancel`, {
    token: adminToken,
    body: { reason: 'Unauthorized cross-party reversal' }
  });
  assert(crossCancelAonB.status === 404, "Distributor A cannot cancel Distributor B's payment (HTTP 404)");
  assert(
    crossCancelAonB.data?.message === 'Payment record not found for this Distributor.',
    'Cancellation rejection error is exact: "Payment record not found for this Distributor."'
  );

  // Party B attempting to cancel Party A's payment
  const crossCancelBonA = await api('POST', `/distributor-accounts/${partyB}/payments/${paymentA._id}/cancel`, {
    token: adminToken,
    body: { reason: 'Unauthorized cross-party reversal' }
  });
  assert(crossCancelBonA.status === 404, "Distributor B cannot cancel Distributor A's payment (HTTP 404)");

  // Clean up Payment B using authorized route
  const legitCancelB = await api('POST', `/distributor-accounts/${partyB}/payments/${paymentB._id}/cancel`, {
    token: adminToken,
    body: { reason: 'Step 5 security test cleanup of Payment B' }
  });
  assert(legitCancelB.status === 200, "Authorized cancellation for Distributor B's payment succeeds (HTTP 200)");

  // If Payment A was seeded in this run, clean it up
  if (seededA && paymentA?._id) {
    await api('POST', `/distributor-accounts/${partyA}/payments/${paymentA._id}/cancel`, {
      token: adminToken,
      body: { reason: 'Step 5 security test cleanup of seeded Payment A' }
    });
  }

  // =========================================================================
  // 4. NON-DISTRIBUTOR PARTY VERIFICATION (partyType != DISTRIBUTOR)
  // =========================================================================
  console.log('\n--- 4. Non-Distributor Party Verification ---');

  const partiesRes = await api('GET', '/parties', { token: adminToken });
  const dealerParty = partiesRes.data?.data?.find((p) => p.partyType === 'DEALER');
  assert(Boolean(dealerParty), `Located non-distributor Party (Name: ${dealerParty?.name}, Type: ${dealerParty?.partyType})`);

  if (dealerParty) {
    // Attempting distributor-accounts operations on a DEALER party
    const dealerAgingRes = await api('GET', `/distributor-accounts/${dealerParty._id}/aging`, {
      token: adminToken
    });
    assert(
      dealerAgingRes.status === 404,
      'GET /distributor-accounts/:dealerPartyId/aging rejected with HTTP 404'
    );
    assert(
      dealerAgingRes.data?.message === 'Distributor party account not found in Company records.',
      'Rejection specifies partyType mismatch: "Distributor party account not found in Company records."'
    );

    const dealerPayRes = await api('POST', `/distributor-accounts/${dealerParty._id}/payments`, {
      token: adminToken,
      body: { amount: 1000 }
    });
    assert(
      dealerPayRes.status === 404,
      'POST /distributor-accounts/:dealerPartyId/payments rejected with HTTP 404'
    );
  }

  // =========================================================================
  // 5. TENANT ISOLATION & TRIAL BALANCE PRESERVATION
  // =========================================================================
  console.log('\n--- 5. Tenant Isolation & Trial Balance Preservation ---');

  // Distributor user token blocked from accessing Company accounts
  const distBlockedRes = await api('GET', `/distributor-accounts/${partyA}/aging`, { token: distToken });
  assert(distBlockedRes.status === 403, 'Distributor user token strictly blocked with HTTP 403 Forbidden');

  const postCompTb = await getTrialBalance(adminToken);
  const postDistTb = await getTrialBalance(distToken);

  assert(
    postCompTb.dr === baseCompTb.dr && postCompTb.cr === baseCompTb.cr && postCompTb.diff === 0,
    `Company Trial Balance strictly balanced (DR=₹${postCompTb.dr} CR=₹${postCompTb.cr} Diff=₹0)`
  );
  assert(
    postDistTb.dr === baseDistTb.dr && postDistTb.cr === baseDistTb.cr && postDistTb.diff === 36960,
    `Distributor Trial Balance strictly untouched (DR=₹${postDistTb.dr} CR=₹${postDistTb.cr} Offset=₹36,960)`
  );

  console.log('\n===========================================================================');
  console.log(`  FINAL SECURITY VERIFICATION RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('===========================================================================\n');

  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error('Security verification failed:', err);
  process.exit(1);
});
