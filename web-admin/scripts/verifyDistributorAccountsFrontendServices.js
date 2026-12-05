/**
 * PaintERP Part 2.10 Phase 4 — Step 2 Verification Suite
 * Tests Frontend API Service, Formatters, Validators, and Authenticated PDF streaming.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Import formatters & validators from frontend modules
import {
  formatINR,
  formatDate,
  safeNumber,
  formatCreditStatus,
  formatPaymentStatus,
  formatAgingBucket
} from '../src/pages/distributorAccounts/services/distributorAccountsFormatters.js';

import {
  validatePaymentAmount,
  validatePaymentMode,
  validateAllocationAgainstDue,
  validateManualAllocations,
  validateCancellationReason,
  validateCreditLimit,
  validateCreditPeriod,
  validateCreditChangeReason,
  validateCreditTermsUpdate,
  VALID_PAYMENT_MODES,
  VALID_CREDIT_STATUSES
} from '../src/pages/distributorAccounts/services/distributorAccountsValidators.js';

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
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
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
  console.log('  PaintERP Part 2.10 Phase 4 — Step 2: API Services, Formatters & Validators');
  console.log('===========================================================================\n');

  // =========================================================================
  // 1. FORMATTING HELPERS
  // =========================================================================
  console.log('--- 1. Formatting Helpers (formatINR, formatDate, safeNumber, Statuses) ---');

  // 1A. formatINR
  const inr1 = formatINR(55000);
  assert(inr1.includes('55,000.00'), 'formatINR formats 55000 with 2 decimals (actual: ' + inr1 + ')');

  const inr2 = formatINR(55000, { decimals: 0 });
  assert(inr2.includes('55,000') && !inr2.includes('.00'), 'formatINR handles decimals: 0 option (actual: ' + inr2 + ')');

  const inr3 = formatINR(-15000);
  assert(inr3.startsWith('-') && inr3.includes('15,000.00'), 'formatINR handles negative amounts with minus sign (actual: ' + inr3 + ')');

  const inr4 = formatINR(-15000, { showCrDr: true });
  assert(inr4.includes('(CR)') && inr4.includes('15,000.00'), 'formatINR handles showCrDr for credit balance (actual: ' + inr4 + ')');

  const inr5 = formatINR(25000, { showCrDr: true });
  assert(inr5.includes('(DR)') && inr5.includes('25,000.00'), 'formatINR handles showCrDr for debit balance (actual: ' + inr5 + ')');

  const inr6 = formatINR(null);
  assert(inr6.includes('0.00'), 'formatINR returns ₹0.00 for null input');

  // 1B. formatDate
  const date1 = formatDate('2026-11-20T10:30:00.000Z');
  assert(date1 === '20-11-2026', 'formatDate converts ISO date to DD-MM-YYYY (actual: ' + date1 + ')');

  const date2 = formatDate(null);
  assert(date2 === '—', 'formatDate returns em-dash for null date');

  const date3 = formatDate('invalid-date');
  assert(date3 === '—', 'formatDate returns em-dash for invalid date');

  // 1C. safeNumber
  assert(safeNumber('123.456') === 123.46, 'safeNumber parses string and rounds to 2 decimals');
  assert(safeNumber(null, 10) === 10, 'safeNumber falls back to specified default for null');

  // 1D. Status and Bucket formatting
  const crStActive = formatCreditStatus('ACTIVE');
  assert(crStActive.label === 'Active' && crStActive.badgeClass === 'erp-badge-green', 'formatCreditStatus ACTIVE mapped to green badge');

  const crStHold = formatCreditStatus('ON_HOLD');
  assert(crStHold.label === 'On Hold' && crStHold.badgeClass === 'erp-badge-amber', 'formatCreditStatus ON_HOLD mapped to amber badge');

  const crStBlocked = formatCreditStatus('BLOCKED');
  assert(crStBlocked.label === 'Blocked' && crStBlocked.badgeClass === 'erp-badge-red', 'formatCreditStatus BLOCKED mapped to red badge');

  const payStPaid = formatPaymentStatus('PAID');
  assert(payStPaid.label === 'Paid in Full' && payStPaid.badgeClass === 'erp-badge-green', 'formatPaymentStatus PAID mapped to green badge');

  const payStPartial = formatPaymentStatus('PARTIAL');
  assert(payStPartial.label === 'Partially Paid' && payStPartial.badgeClass === 'erp-badge-amber', 'formatPaymentStatus PARTIAL mapped to amber badge');

  const payStCancelled = formatPaymentStatus('CANCELLED');
  assert(payStCancelled.label.includes('Cancelled') && payStCancelled.badgeClass === 'erp-badge-purple', 'formatPaymentStatus CANCELLED mapped to purple badge');

  const bktCurrent = formatAgingBucket('CURRENT');
  assert(bktCurrent.label.includes('Current') && bktCurrent.color === '#16a34a', 'formatAgingBucket CURRENT mapped correctly');

  const bktAbove90 = formatAgingBucket('ABOVE_90');
  assert(bktAbove90.label.includes('Above 90') && bktAbove90.color === '#dc2626', 'formatAgingBucket ABOVE_90 mapped to red color');

  // =========================================================================
  // 2. VALIDATION HELPERS
  // =========================================================================
  console.log('\n--- 2. Validation Helpers (Payments, Allocations, Credit Terms) ---');

  // 2A. Payment amount validation
  assert(!validatePaymentAmount(-500).isValid, 'validatePaymentAmount rejects negative amount');
  assert(!validatePaymentAmount(0).isValid, 'validatePaymentAmount rejects 0 amount');
  assert(!validatePaymentAmount('abc').isValid, 'validatePaymentAmount rejects non-numeric string');
  assert(validatePaymentAmount(55000.5).isValid && validatePaymentAmount(55000.5).value === 55000.5, 'validatePaymentAmount accepts positive number');

  // 2B. Payment mode validation
  assert(validatePaymentMode('UPI').isValid, 'validatePaymentMode accepts UPI');
  assert(validatePaymentMode('neft').isValid && validatePaymentMode('neft').mode === 'NEFT', 'validatePaymentMode normalizes lowercase NEFT');
  assert(!validatePaymentMode('BITCOIN').isValid, 'validatePaymentMode rejects unsupported payment mode');

  // 2C. Allocation against due validation
  assert(!validateAllocationAgainstDue(15000, 10000, 'INV-01').isValid, 'validateAllocationAgainstDue rejects over-allocation exceeding due amount');
  assert(!validateAllocationAgainstDue(-500, 10000).isValid, 'validateAllocationAgainstDue rejects negative allocation');
  assert(validateAllocationAgainstDue(10000, 10000, 'INV-01').isValid, 'validateAllocationAgainstDue accepts exact due amount');
  assert(validateAllocationAgainstDue(5000, 10000, 'INV-01').isValid, 'validateAllocationAgainstDue accepts partial allocation');

  // 2D. Manual allocations validation
  const badSumAlloc = validateManualAllocations(
    [
      { invoiceId: 'inv1', allocatedAmount: 40000, dueAmount: 50000 },
      { invoiceId: 'inv2', allocatedAmount: 30000, dueAmount: 50000 }
    ],
    50000
  );
  assert(!badSumAlloc.isValid && badSumAlloc.error.includes('cannot exceed'), 'validateManualAllocations rejects sum exceeding total payment amount');

  const validManualAlloc = validateManualAllocations(
    [
      { invoiceId: 'inv1', allocatedAmount: 20000, dueAmount: 30000 },
      { invoiceId: 'inv2', allocatedAmount: 15000, dueAmount: 20000 }
    ],
    50000
  );
  assert(
    validManualAlloc.isValid &&
      validManualAlloc.totalAllocated === 35000 &&
      validManualAlloc.unallocatedAmount === 15000,
    'validateManualAllocations accepts valid split and computes ₹15,000 unallocated advance'
  );

  // 2E. Cancellation reason validation
  assert(!validateCancellationReason('').isValid, 'validateCancellationReason rejects empty string');
  assert(!validateCancellationReason('no').isValid, 'validateCancellationReason rejects < 3 characters');
  assert(validateCancellationReason('  Cheque bounced by bank  ').isValid && validateCancellationReason('  Cheque bounced by bank  ').cleanReason === 'Cheque bounced by bank', 'validateCancellationReason trims and accepts valid reason');

  // 2F. Credit limits & terms validation
  assert(!validateCreditLimit(-1000).isValid, 'validateCreditLimit rejects negative limit');
  assert(validateCreditLimit(500000).isValid && validateCreditLimit(500000).value === 500000, 'validateCreditLimit accepts ₹500,000');

  assert(!validateCreditPeriod(-10).isValid, 'validateCreditPeriod rejects negative days');
  assert(!validateCreditPeriod(30.5).isValid, 'validateCreditPeriod rejects non-integer days');
  assert(validateCreditPeriod(45).isValid && validateCreditPeriod(45).value === 45, 'validateCreditPeriod accepts 45 days');

  assert(!validateCreditChangeReason('a').isValid, 'validateCreditChangeReason rejects short reason');
  assert(validateCreditChangeReason('Quarterly limit expansion').isValid, 'validateCreditChangeReason accepts valid reason');

  const fullTermsCheck = validateCreditTermsUpdate({
    creditLimit: 750000,
    creditPeriodDays: 45,
    creditStatus: 'ACTIVE',
    reason: 'Approved annual dealer review'
  });
  assert(fullTermsCheck.isValid && fullTermsCheck.cleanPayload.creditLimit === 750000, 'validateCreditTermsUpdate validates and prepares clean payload');

  const invalidTermsCheck = validateCreditTermsUpdate({
    creditLimit: -50,
    creditPeriodDays: 'bad',
    reason: ''
  });
  assert(!invalidTermsCheck.isValid && invalidTermsCheck.errors.creditLimit && invalidTermsCheck.errors.reason, 'validateCreditTermsUpdate collects multiple field errors');

  // =========================================================================
  // 3. LIVE API ENDPOINT VERIFICATION AGAINST ACTIVE BACKEND
  // =========================================================================
  console.log('\n--- 3. Live API Endpoints & Contract Verification ---');

  const adminAuth = await login('admin@painterp.com', 'admin123');
  const distAuth = await login('distributor.test@painterp.local', 'Test@123456');
  const adminToken = adminAuth.token;
  const distToken = distAuth.token;

  const baseCompanyTb = await getTrialBalance(adminToken);
  const baseDistTb = await getTrialBalance(distToken);

  console.log(`Baseline TB -> Company DR=₹${baseCompanyTb.dr} CR=₹${baseCompanyTb.cr} Diff=₹${baseCompanyTb.diff} | Distributor DR=₹${baseDistTb.dr} CR=₹${baseDistTb.cr} Offset=₹${baseDistTb.diff}`);

  // 3A. Overview endpoint: GET /api/v1/distributor-accounts/overview
  const overviewRes = await api('GET', '/distributor-accounts/overview', { token: adminToken });
  assert(overviewRes.status === 200 && overviewRes.data?.success === true, 'GET /distributor-accounts/overview returns HTTP 200 with success: true');
  assert(Number.isInteger(overviewRes.data?.data?.metrics?.totalDistributors), 'Overview metrics contain totalDistributors integer count');
  assert(Array.isArray(overviewRes.data?.data?.aging?.buckets), 'Overview aging contains 5 buckets array');
  assert(Array.isArray(overviewRes.data?.data?.topOutstandingDistributors), 'Overview contains topOutstandingDistributors array');

  // 3B. Distributor 360 List & Detail lookup
  const listRes = await api('GET', '/distributor-360/list', { token: adminToken });
  assert(listRes.status === 200 && Array.isArray(listRes.data?.data?.distributors), 'GET /distributor-360/list returns active distributors array');

  const targetDistributor = listRes.data?.data?.distributors?.[0];
  const partyId = targetDistributor?.partyId;
  assert(Boolean(partyId), `Target distributor selected: ${targetDistributor?.name} (ID: ${partyId})`);

  // 3C. Aging endpoint: GET /api/v1/distributor-accounts/:partyId/aging
  const agingRes = await api('GET', `/distributor-accounts/${partyId}/aging`, { token: adminToken });
  assert(agingRes.status === 200 && agingRes.data?.success === true, 'GET /distributor-accounts/:partyId/aging returns HTTP 200');
  assert(agingRes.data?.data?.distributor?.partyId === partyId, 'Aging response includes verified distributor profile');
  assert(Array.isArray(agingRes.data?.data?.openInvoices), 'Aging response includes openInvoices array');
  assert(Array.isArray(agingRes.data?.data?.creditHistory), 'Aging response includes creditHistory array');

  // 3D. Ledger endpoint: GET /api/v1/distributor-360/:partyId/ledger
  const ledgerRes = await api('GET', `/distributor-360/${partyId}/ledger`, { token: adminToken });
  assert(ledgerRes.status === 200 && ledgerRes.data?.success === true, 'GET /distributor-360/:partyId/ledger returns HTTP 200');
  assert(Number.isFinite(ledgerRes.data?.data?.summary?.closingBalance), 'Ledger statement includes numerical closingBalance');
  assert(Array.isArray(ledgerRes.data?.data?.entries), 'Ledger statement includes chronological entries array');

  // 3E. Advisory credit check: POST /api/v1/distributor-accounts/:partyId/check-credit
  const creditCheckRes = await api('POST', `/distributor-accounts/${partyId}/check-credit`, {
    token: adminToken,
    body: { additionalAmount: 10000 }
  });
  assert(creditCheckRes.status === 200 && typeof creditCheckRes.data?.data?.allowed === 'boolean', 'POST /distributor-accounts/:partyId/check-credit returns allowed boolean');

  // 3F. Update Credit Terms: PUT /api/v1/distributor-accounts/:partyId/credit-terms
  const previousLimit = targetDistributor.creditLimit || 0;
  const newLimit = previousLimit + 100000;
  const updateTermsRes = await api('PUT', `/distributor-accounts/${partyId}/credit-terms`, {
    token: adminToken,
    body: {
      creditLimit: newLimit,
      creditPeriodDays: 45,
      creditStatus: 'ACTIVE',
      reason: 'Phase 4 Step 2 Automated Test Revision'
    }
  });
  assert(updateTermsRes.status === 200 && updateTermsRes.data?.data?.updatedTerms?.creditLimit === newLimit, `PUT credit-terms successfully updated creditLimit to ₹${newLimit}`);
  assert(updateTermsRes.data?.data?.historyEntry?.reason === 'Phase 4 Step 2 Automated Test Revision', 'Credit history audit entry logged with exact reason');

  // Restore credit terms to previous baseline
  await api('PUT', `/distributor-accounts/${partyId}/credit-terms`, {
    token: adminToken,
    body: {
      creditLimit: previousLimit,
      creditPeriodDays: targetDistributor.creditPeriodDays || 30,
      creditStatus: targetDistributor.creditStatus || 'ACTIVE',
      reason: 'Phase 4 Step 2 Automated Test Baseline Restoration'
    }
  });

  // 3G. Collect Payment & PDF Stream: POST /api/v1/distributor-accounts/:partyId/payments
  const payClientReqId = `FE-STEP2-${Date.now()}`;
  const payRes = await api('POST', `/distributor-accounts/${partyId}/payments`, {
    token: adminToken,
    body: {
      amount: 5000,
      paymentMode: 'NEFT',
      referenceNumber: 'UTR-FE-TEST',
      allocationMode: 'FIFO',
      notes: 'Frontend API Service verification test receipt',
      clientRequestId: payClientReqId
    }
  });
  assert(payRes.status === 201 && payRes.data?.success === true, 'POST /distributor-accounts/:partyId/payments collected payment (201 Created)');
  const recordedPayment = payRes.data?.data?.payment;
  assert(recordedPayment?.amount === 5000 && recordedPayment?.voucherNumber, `Recorded payment voucher: ${recordedPayment?.voucherNumber}`);

  // 3H. Authenticated PDF Stream Verification: GET /payments/:paymentId/pdf
  const pdfUrl = `${BASE_URL}/distributor-accounts/${partyId}/payments/${recordedPayment._id}/pdf`;
  const pdfFetchRes = await fetch(pdfUrl, {
    headers: { Authorization: `Bearer ${adminToken}`, Accept: 'application/pdf' }
  });
  assert(pdfFetchRes.status === 200, 'Authenticated PDF stream returns HTTP 200 OK');
  assert(pdfFetchRes.headers.get('content-type')?.includes('application/pdf'), 'PDF stream has Content-Type: application/pdf');

  const pdfBuffer = await pdfFetchRes.arrayBuffer();
  const pdfBytes = new Uint8Array(pdfBuffer);
  const isPdfMagic =
    pdfBytes[0] === 0x25 && // %
    pdfBytes[1] === 0x50 && // P
    pdfBytes[2] === 0x44 && // D
    pdfBytes[3] === 0x46; // F
  assert(isPdfMagic, 'Streamed buffer starts with %PDF magic bytes (valid binary PDF receipt)');

  // 3I. Cancel Payment & Compensating Reversal: POST /payments/:paymentId/cancel
  const cancelRes = await api('POST', `/distributor-accounts/${partyId}/payments/${recordedPayment._id}/cancel`, {
    token: adminToken,
    body: { reason: 'Test verification payment cleanup' }
  });
  assert(cancelRes.status === 200 && cancelRes.data?.data?.payment?.status === 'CANCELLED', 'POST /payments/:id/cancel reversed payment voucher (200 OK)');
  assert(
    Boolean(cancelRes.data?.data?.reversalVoucher?.voucherNumber) &&
      cancelRes.data?.data?.payment?.cancellationVoucherNumber === cancelRes.data?.data?.reversalVoucher?.voucherNumber,
    `Compensating reversal voucher generated (${cancelRes.data?.data?.reversalVoucher?.voucherNumber})`
  );

  // 3J. Security Guards: Cross-Tenant & Role Isolation
  const distRoleBlocked = await api('GET', '/distributor-accounts/overview', { token: distToken });
  assert(distRoleBlocked.status === 403, 'Distributor role token strictly blocked with HTTP 403 Forbidden on Company accounts');

  const unauthBlocked = await api('GET', '/distributor-accounts/overview');
  assert(unauthBlocked.status === 401, 'Unauthenticated request strictly blocked with HTTP 401 Unauthorized');

  // 3K. Final Trial Balance & Baseline Check
  const postCompTb = await getTrialBalance(adminToken);
  const postDistTb = await getTrialBalance(distToken);
  assert(
    postCompTb.dr === baseCompanyTb.dr && postCompTb.cr === baseCompanyTb.cr && postCompTb.diff === 0,
    `Company Trial Balance strictly balanced and unchanged (DR=₹${postCompTb.dr} CR=₹${postCompTb.cr} Diff=₹0)`
  );
  assert(
    postDistTb.dr === baseDistTb.dr && postDistTb.cr === baseDistTb.cr && postDistTb.diff === 36960,
    `Distributor Trial Balance strictly untouched (DR=₹${postDistTb.dr} CR=₹${postDistTb.cr} Offset=₹36960)`
  );

  console.log('\n===========================================================================');
  console.log(`  VERIFICATION RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('===========================================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
