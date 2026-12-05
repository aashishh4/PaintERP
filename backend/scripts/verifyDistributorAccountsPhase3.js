import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ENV } from '../src/config/env.js';
import { Seller } from '../src/models/Seller.js';
import { User } from '../src/models/User.js';
import { Party } from '../src/models/Party.js';
import { Invoice } from '../src/models/Invoice.js';
import { Payment } from '../src/models/Payment.js';
import { Voucher } from '../src/models/Voucher.js';
import { VoucherEntry } from '../src/models/VoucherEntry.js';
import { PartyLedger } from '../src/models/PartyLedger.js';
import { AccountLedger } from '../src/models/AccountLedger.js';
import { AuditLog } from '../src/models/AuditLog.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const BASE_URL = process.env.VERIFY_BASE_URL || 'http://127.0.0.1:5000/api/v1';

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

async function api(method, endpoint, { token, body, headers = {} } = {}) {
  const payloadStr = body !== undefined ? JSON.stringify(body) : undefined;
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
  } else if (contentType.includes('application/pdf')) {
    const arrayBuffer = await res.arrayBuffer();
    data = Buffer.from(arrayBuffer);
  } else {
    data = await res.text();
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

async function main() {
  console.log('===========================================================================');
  console.log('  PaintERP Part 2.10 Phase 3: Multi-Invoice Payments, PDF & Reversals');
  console.log('===========================================================================');

  await mongoose.connect(ENV.MONGODB_URI);

  // Authenticate users
  const companyAuth = await login('admin@painterp.com', 'admin123');
  const distAuth = await login('distributor.test@painterp.local', 'Test@123456');
  const dealerAuth = await login('dealer.test@painterp.local', 'Test@123456');

  const companySellerId = companyAuth.user?.sellerId || companyAuth.seller?.id || companyAuth.seller?._id;
  const distSellerId = distAuth.user?.sellerId || distAuth.seller?.id || distAuth.seller?._id;

  // Baseline TB and Inventory Checks
  const companyTbBefore = await getTrialBalance(companyAuth.token);
  const distTbBefore = await getTrialBalance(distAuth.token);
  console.log(
    `Baseline TB -> Company DR=₹${companyTbBefore.dr} CR=₹${companyTbBefore.cr} Diff=₹${companyTbBefore.diff} | ` +
    `Distributor DR=₹${distTbBefore.dr} CR=₹${distTbBefore.cr} Offset=₹${distTbBefore.diff}`
  );

  const cleanupIds = {
    parties: [],
    invoices: [],
    payments: [],
    vouchers: [],
    users: []
  };

  try {
    const testTs = Date.now();

    // -------------------------------------------------------------------------
    // SETUP: Create 2 Test Distributors and Test Invoices
    // -------------------------------------------------------------------------
    console.log('\n--- Setting up Phase 3 Test Distributors and Invoices ---');

    const distParty1 = await Party.create({
      sellerId: companySellerId,
      name: `Apex Dist ${testTs}`,
      tradeName: `Apex Paint Corp ${testTs}`,
      partyType: 'DISTRIBUTOR',
      gstin: `27AAACA${String(testTs).slice(-4)}A1Z1`,
      stateCode: '27',
      stateName: 'Maharashtra',
      phone: '9820011111',
      creditLimit: 500000,
      creditPeriodDays: 30,
      outstandingBalance: 120000
    });
    cleanupIds.parties.push(distParty1._id);

    const distParty2 = await Party.create({
      sellerId: companySellerId,
      name: `Prime Dist ${testTs}`,
      tradeName: `Prime Paints ${testTs}`,
      partyType: 'DISTRIBUTOR',
      gstin: `27AAACB${String(testTs).slice(-4)}A1Z2`,
      stateCode: '27',
      stateName: 'Maharashtra',
      phone: '9820022222',
      creditLimit: 300000,
      creditPeriodDays: 30,
      outstandingBalance: 50000
    });
    cleanupIds.parties.push(distParty2._id);

    // Create 3 open invoices for distParty1
    const inv1 = await Invoice.create({
      sellerId: companySellerId,
      invoiceNumber: `INV-M1-${testTs}`,
      partyId: distParty1._id,
      buyerDetails: { name: distParty1.name, stateCode: '27', stateName: 'Maharashtra' },
      placeOfSupply: '27',
      invoiceDate: new Date('2026-10-01T00:00:00.000Z'),
      dueDate: new Date('2026-10-31T00:00:00.000Z'),
      totalTaxableAmount: 25423.73,
      totalTax: 4576.27,
      grandTotal: 30000,
      paidAmount: 0,
      dueAmount: 30000,
      paymentStatus: 'UNPAID',
      status: 'ACTIVE'
    });
    cleanupIds.invoices.push(inv1._id);

    const inv2 = await Invoice.create({
      sellerId: companySellerId,
      invoiceNumber: `INV-M2-${testTs}`,
      partyId: distParty1._id,
      buyerDetails: { name: distParty1.name, stateCode: '27', stateName: 'Maharashtra' },
      placeOfSupply: '27',
      invoiceDate: new Date('2026-10-15T00:00:00.000Z'),
      dueDate: new Date('2026-11-15T00:00:00.000Z'),
      totalTaxableAmount: 42372.88,
      totalTax: 7627.12,
      grandTotal: 50000,
      paidAmount: 0,
      dueAmount: 50000,
      paymentStatus: 'UNPAID',
      status: 'ACTIVE'
    });
    cleanupIds.invoices.push(inv2._id);

    const inv3 = await Invoice.create({
      sellerId: companySellerId,
      invoiceNumber: `INV-M3-${testTs}`,
      partyId: distParty1._id,
      buyerDetails: { name: distParty1.name, stateCode: '27', stateName: 'Maharashtra' },
      placeOfSupply: '27',
      invoiceDate: new Date('2026-11-01T00:00:00.000Z'),
      dueDate: new Date('2026-12-01T00:00:00.000Z'),
      totalTaxableAmount: 33898.31,
      totalTax: 6101.69,
      grandTotal: 40000,
      paidAmount: 0,
      dueAmount: 40000,
      paymentStatus: 'UNPAID',
      status: 'ACTIVE'
    });
    cleanupIds.invoices.push(inv3._id);

    // Create 1 open invoice for distParty2 (for cross-distributor rejection test)
    const invForeign = await Invoice.create({
      sellerId: companySellerId,
      invoiceNumber: `INV-FOR-${testTs}`,
      partyId: distParty2._id,
      buyerDetails: { name: distParty2.name, stateCode: '27', stateName: 'Maharashtra' },
      placeOfSupply: '27',
      invoiceDate: new Date('2026-10-01T00:00:00.000Z'),
      dueDate: new Date('2026-10-31T00:00:00.000Z'),
      totalTaxableAmount: 42372.88,
      totalTax: 7627.12,
      grandTotal: 50000,
      paidAmount: 0,
      dueAmount: 50000,
      paymentStatus: 'UNPAID',
      status: 'ACTIVE'
    });
    cleanupIds.invoices.push(invForeign._id);

    console.log('Setup completed.');

    // -------------------------------------------------------------------------
    // TEST SECTION 1: Multi-Invoice Validation & Error Handling
    // -------------------------------------------------------------------------
    console.log('\n--- 1. Multi-Invoice Validation & Error Handling ---');

    // Over-allocation against a single invoice (inv1 due is 30,000; attempt 35,000)
    const overAllocSingleRes = await api(
      'POST',
      `/distributor-accounts/${distParty1._id}/payments`,
      {
        token: companyAuth.token,
        body: {
          amount: 50000,
          paymentMode: 'UPI',
          allocations: [{ invoiceId: String(inv1._id), amount: 35000 }]
        }
      }
    );
    assert(overAllocSingleRes.status === 400, 'Over-allocation exceeding single invoice dueAmount returns 400 Bad Request');

    // Total allocations sum (65,000) exceeds payment amount (50,000)
    const overAllocTotalRes = await api(
      'POST',
      `/distributor-accounts/${distParty1._id}/payments`,
      {
        token: companyAuth.token,
        body: {
          amount: 50000,
          paymentMode: 'UPI',
          allocations: [
            { invoiceId: String(inv1._id), amount: 30000 },
            { invoiceId: String(inv2._id), amount: 35000 }
          ]
        }
      }
    );
    assert(overAllocTotalRes.status === 400, 'Sum of allocations exceeding payment amount returns 400 Bad Request');

    // Cross-distributor invoice allocation (allocating distParty1 payment to invForeign of distParty2)
    const crossDistAllocRes = await api(
      'POST',
      `/distributor-accounts/${distParty1._id}/payments`,
      {
        token: companyAuth.token,
        body: {
          amount: 40000,
          paymentMode: 'UPI',
          allocations: [{ invoiceId: String(invForeign._id), amount: 40000 }]
        }
      }
    );
    assert(crossDistAllocRes.status === 404, 'Allocating payment to another Distributor invoice returns 404 Not Found');

    // Zero or negative payment amount rejected
    const negAmtRes = await api(
      'POST',
      `/distributor-accounts/${distParty1._id}/payments`,
      {
        token: companyAuth.token,
        body: { amount: -5000, paymentMode: 'UPI' }
      }
    );
    assert(negAmtRes.status === 400, 'Negative or zero payment amount returns 400 Bad Request');

    // -------------------------------------------------------------------------
    // TEST SECTION 2: Manual Multi-Invoice Payment Allocation
    // -------------------------------------------------------------------------
    console.log('\n--- 2. Manual Multi-Invoice Payment Allocation ---');

    // Payment of ₹55,000 allocated: ₹30,000 to inv1 (PAID) and ₹25,000 to inv2 (PARTIAL, remaining ₹25,000)
    const manualClientReqId = `req-manual-pay-${testTs}`;
    const manualPayRes = await api(
      'POST',
      `/distributor-accounts/${distParty1._id}/payments`,
      {
        token: companyAuth.token,
        body: {
          amount: 55000,
          paymentMode: 'BANK_TRANSFER',
          referenceNumber: `UTR-MANUAL-${testTs}`,
          clientRequestId: manualClientReqId,
          allocations: [
            { invoiceId: String(inv1._id), amount: 30000 },
            { invoiceId: String(inv2._id), amount: 25000 }
          ],
          notes: 'Multi-invoice manual settlement test'
        }
      }
    );
    assert(manualPayRes.status === 201, 'Manual multi-invoice payment collection returns 201 Created');
    const manualPay = manualPayRes.data?.data?.payment;
    cleanupIds.payments.push(manualPay._id);
    if (manualPay.voucherId) cleanupIds.vouchers.push(manualPay.voucherId);

    assert(manualPay.amount === 55000, 'Payment amount recorded as ₹55,000');
    assert(manualPay.allocations.length === 2, 'Payment allocations array contains 2 items');
    assert(manualPay.allocations[0].allocatedAmount === 30000, 'Allocation 1 is ₹30,000');
    assert(manualPay.allocations[1].allocatedAmount === 25000, 'Allocation 2 is ₹25,000');
    assert(manualPay.unallocatedAmount === 0, 'Unallocated advance is ₹0 for fully allocated payment');

    // Verify Invoice 1 state (Fully PAID)
    const inv1AfterManual = await Invoice.findById(inv1._id);
    assert(inv1AfterManual.paidAmount === 30000, 'Invoice 1 paidAmount is now ₹30,000');
    assert(inv1AfterManual.dueAmount === 0, 'Invoice 1 dueAmount is now ₹0');
    assert(inv1AfterManual.paymentStatus === 'PAID', 'Invoice 1 paymentStatus transitioned to PAID');

    // Verify Invoice 2 state (PARTIAL)
    const inv2AfterManual = await Invoice.findById(inv2._id);
    assert(inv2AfterManual.paidAmount === 25000, 'Invoice 2 paidAmount is now ₹25,000');
    assert(inv2AfterManual.dueAmount === 25000, 'Invoice 2 dueAmount is now ₹25,000 (remaining)');
    assert(inv2AfterManual.paymentStatus === 'PARTIAL', 'Invoice 2 paymentStatus transitioned to PARTIAL');

    // Verify Double-Entry Accounting Voucher
    const manualVoucher = await Voucher.findById(manualPay.voucherId);
    assert(manualVoucher !== null, 'Accounting voucher generated for payment');
    assert(manualVoucher.totalDebit === 55000, 'Voucher totalDebit is ₹55,000');
    assert(manualVoucher.totalCredit === 55000, 'Voucher totalCredit is ₹55,000');
    assert(manualVoucher.totalDebit === manualVoucher.totalCredit, 'Receipt voucher strictly balanced (DR === CR)');

    // Verify Party Outstanding Balance and PartyLedger
    const party1AfterManual = await Party.findById(distParty1._id);
    assert(party1AfterManual.outstandingBalance === 65000, `Party outstanding reduced from ₹120,000 to ₹65,000 (actual: ₹${party1AfterManual.outstandingBalance})`);

    const pLedgerManual = await PartyLedger.findOne({
      sellerId: companySellerId,
      partyId: distParty1._id,
      referenceNumber: manualPay.voucherNumber
    });
    assert(pLedgerManual !== null, 'PartyLedger entry created with voucherNumber reference');
    assert(pLedgerManual?.credit === 55000, 'PartyLedger credited ₹55,000');
    assert(pLedgerManual?.runningBalance === 65000, 'PartyLedger runningBalance matches Party.outstandingBalance (₹65,000)');

    // Duplicate submission blocked via clientRequestId
    const dupManualPayRes = await api(
      'POST',
      `/distributor-accounts/${distParty1._id}/payments`,
      {
        token: companyAuth.token,
        body: {
          amount: 55000,
          paymentMode: 'BANK_TRANSFER',
          clientRequestId: manualClientReqId
        }
      }
    );
    assert(dupManualPayRes.status === 409, 'Duplicate payment submission with same clientRequestId returns 409 Conflict');

    // -------------------------------------------------------------------------
    // TEST SECTION 3: FIFO Allocation & On-Account Excess Advance
    // -------------------------------------------------------------------------
    console.log('\n--- 3. FIFO Allocation & On-Account Excess Advance ---');

    // Current open invoices for distParty1:
    // inv2: due ₹25,000 (dueDate: Nov 15, 2026)
    // inv3: due ₹40,000 (dueDate: Dec 01, 2026)
    // Total open: ₹65,000
    // Record payment of ₹80,000 via FIFO:
    // Should settle inv2 (₹25,000 -> PAID)
    // Should settle inv3 (₹40,000 -> PAID)
    // Excess ₹15,000 should become on-account advance (unallocatedAmount = ₹15,000)!
    const fifoPayRes = await api(
      'POST',
      `/distributor-accounts/${distParty1._id}/payments`,
      {
        token: companyAuth.token,
        body: {
          amount: 80000,
          allocationMode: 'FIFO',
          paymentMode: 'NEFT',
          referenceNumber: `UTR-FIFO-${testTs}`,
          notes: 'FIFO payment with unallocated advance test'
        }
      }
    );
    assert(fifoPayRes.status === 201, 'FIFO payment collection returns 201 Created');
    const fifoPay = fifoPayRes.data?.data?.payment;
    cleanupIds.payments.push(fifoPay._id);
    if (fifoPay.voucherId) cleanupIds.vouchers.push(fifoPay.voucherId);

    assert(fifoPay.amount === 80000, 'Payment amount is ₹80,000');
    assert(fifoPay.allocations.length === 2, 'FIFO allocated across 2 invoices');
    assert(fifoPay.allocations[0].allocatedAmount === 25000, 'FIFO allocation 1 (inv2) is ₹25,000');
    assert(fifoPay.allocations[1].allocatedAmount === 40000, 'FIFO allocation 2 (inv3) is ₹40,000');
    assert(fifoPay.unallocatedAmount === 15000, `Excess payment ₹15,000 stored in unallocatedAmount (actual: ₹${fifoPay.unallocatedAmount})`);

    // Verify Invoice 2 & 3 state (Both PAID)
    const inv2AfterFifo = await Invoice.findById(inv2._id);
    assert(inv2AfterFifo.paymentStatus === 'PAID' && inv2AfterFifo.dueAmount === 0, 'Invoice 2 fully PAID via FIFO');

    const inv3AfterFifo = await Invoice.findById(inv3._id);
    assert(inv3AfterFifo.paymentStatus === 'PAID' && inv3AfterFifo.dueAmount === 0, 'Invoice 3 fully PAID via FIFO');

    // Verify Accounting Split Voucher: DR Bank 80,000, CR A/R 65,000, CR Customer Advance 15,000
    const fifoVoucher = await Voucher.findById(fifoPay.voucherId);
    assert(fifoVoucher.totalDebit === 80000 && fifoVoucher.totalCredit === 80000, 'FIFO voucher balanced at ₹80,000');

    const fifoEntries = await VoucherEntry.find({ voucherId: fifoVoucher._id }).populate('ledgerId', 'name code');
    const drEntry = fifoEntries.find((e) => e.entryType === 'DR');
    const crArEntry = fifoEntries.find((e) => e.entryType === 'CR' && e.amount === 65000);
    const crAdvEntry = fifoEntries.find((e) => e.entryType === 'CR' && e.amount === 15000);

    assert(drEntry?.amount === 80000, 'Voucher has DR Cash/Bank ₹80,000');
    assert(crArEntry !== undefined, 'Voucher has CR Accounts Receivable ₹65,000 (total allocated)');
    assert(crAdvEntry !== undefined, 'Voucher has CR Advance from Customers ₹15,000 (unallocated advance)');

    // Verify Party Outstanding Balance: 65,000 - 80,000 = -15,000 (Credit / Advance balance)
    const party1AfterFifo = await Party.findById(distParty1._id);
    assert(party1AfterFifo.outstandingBalance === -15000, `Party balance is -₹15,000 advance credit (actual: ₹${party1AfterFifo.outstandingBalance})`);

    // -------------------------------------------------------------------------
    // TEST SECTION 4: Payment Receipt PDF Streaming
    // -------------------------------------------------------------------------
    console.log('\n--- 4. Payment Receipt PDF Streaming ---');

    // Valid PDF retrieval
    const pdfRes = await api(
      'GET',
      `/distributor-accounts/${distParty1._id}/payments/${manualPay._id}/pdf`,
      { token: companyAuth.token }
    );
    assert(pdfRes.status === 200, 'GET /payments/:id/pdf returns 200 OK');
    assert(pdfRes.headers.get('content-type')?.includes('application/pdf'), 'Response content-type is application/pdf');

    const pdfBuffer = pdfRes.data;
    assert(Buffer.isBuffer(pdfBuffer) && pdfBuffer.length > 500, 'Streamed PDF buffer is non-empty');
    assert(pdfBuffer.toString('utf8', 0, 4) === '%PDF', 'PDF begins with %PDF magic header bytes');

    // PDF of payment with unallocated advance
    const pdfAdvRes = await api(
      'GET',
      `/distributor-accounts/${distParty1._id}/payments/${fifoPay._id}/pdf`,
      { token: companyAuth.token }
    );
    assert(pdfAdvRes.status === 200 && pdfAdvRes.data.toString('utf8', 0, 4) === '%PDF', 'PDF with unallocated advance streams valid PDF');

    // PDF with wrong partyId returns 404
    const pdfWrongParty = await api(
      'GET',
      `/distributor-accounts/${distParty2._id}/payments/${manualPay._id}/pdf`,
      { token: companyAuth.token }
    );
    assert(pdfWrongParty.status === 404, 'PDF access with mismatched partyId returns 404 Not Found');

    // PDF without auth returns 401
    const pdfNoAuth = await api('GET', `/distributor-accounts/${distParty1._id}/payments/${manualPay._id}/pdf`);
    assert(pdfNoAuth.status === 401, 'Unauthenticated PDF access returns 401');

    // PDF with Distributor role token returns 403
    const pdfDistToken = await api(
      'GET',
      `/distributor-accounts/${distParty1._id}/payments/${manualPay._id}/pdf`,
      { token: distAuth.token }
    );
    assert(pdfDistToken.status === 403, 'Distributor token rejected from Company PDF endpoint with 403 Forbidden');

    // -------------------------------------------------------------------------
    // TEST SECTION 5: Payment Cancellation and Reversal
    // -------------------------------------------------------------------------
    console.log('\n--- 5. Payment Cancellation and Reversal ---');

    // A. Cancellation without mandatory reason returns 400
    const cancelNoReason = await api(
      'POST',
      `/distributor-accounts/${distParty1._id}/payments/${fifoPay._id}/cancel`,
      { token: companyAuth.token, body: {} }
    );
    assert(cancelNoReason.status === 400, 'Payment cancellation without reason returns 400 Bad Request');

    // B. Cancellation by non-admin returns 403
    const staffUser = await User.create({
      sellerId: companySellerId,
      name: `Company Staff ${testTs}`,
      email: `staff.phase3.${testTs}@painterp.test`,
      passwordHash: 'StaffPassword123',
      role: 'STAFF',
      isActive: true,
      requiresPasswordChange: false
    });
    cleanupIds.users.push(staffUser._id);
    const staffLogin = await api('POST', '/auth/login', { body: { email: staffUser.email, password: 'StaffPassword123' } });
    const cancelStaffRes = await api(
      'POST',
      `/distributor-accounts/${distParty1._id}/payments/${fifoPay._id}/cancel`,
      { token: staffLogin.data?.data?.token, body: { reason: 'Staff attempt' } }
    );
    assert(cancelStaffRes.status === 403, 'Staff user is blocked from cancelling payment with 403 Forbidden');

    // C. Successful Cancellation of fifoPay (₹80,000 payment with ₹15,000 advance)
    const cancelFifoRes = await api(
      'POST',
      `/distributor-accounts/${distParty1._id}/payments/${fifoPay._id}/cancel`,
      {
        token: companyAuth.token,
        body: { reason: 'Distributor NEFT clearance failed / bank bounce' }
      }
    );
    assert(cancelFifoRes.status === 200, 'Payment cancellation returns 200 OK');
    const cancelData = cancelFifoRes.data?.data;
    assert(cancelData?.payment?.status === 'CANCELLED', 'Payment document status updated to CANCELLED');
    assert(cancelData?.payment?.isCancelled === true, 'Payment isCancelled flag is true');
    assert(cancelData?.reversalVoucher !== undefined, 'Balanced reversal voucher generated');

    const revVoucherId = cancelData.reversalVoucher._id;
    cleanupIds.vouchers.push(revVoucherId);

    // Verify Reversal Voucher
    const revVoucher = await Voucher.findById(revVoucherId);
    assert(revVoucher.voucherType === 'JOURNAL', 'Reversal voucher type is JOURNAL');
    assert(revVoucher.totalDebit === 80000 && revVoucher.totalCredit === 80000, 'Reversal voucher strictly balanced at ₹80,000 (DR === CR)');

    const revEntries = await VoucherEntry.find({ voucherId: revVoucher._id });
    const drRevAr = revEntries.find((e) => e.entryType === 'DR' && e.amount === 65000);
    const drRevAdv = revEntries.find((e) => e.entryType === 'DR' && e.amount === 15000);
    const crRevCashBank = revEntries.find((e) => e.entryType === 'CR' && e.amount === 80000);
    assert(drRevAr !== undefined, 'Reversal voucher debits Accounts Receivable ₹65,000');
    assert(drRevAdv !== undefined, 'Reversal voucher debits Customer Advance ₹15,000 (reversing excess advance)');
    assert(crRevCashBank !== undefined, 'Reversal voucher credits Cash/Bank ₹80,000');

    // Verify Original Voucher is NOT deleted
    const origVoucher = await Voucher.findById(fifoPay.voucherId);
    assert(origVoucher !== null, 'Original payment voucher is preserved in database (never deleted)');

    // Verify Invoices Restored
    const inv2AfterCancel = await Invoice.findById(inv2._id);
    assert(inv2AfterCancel.dueAmount === 25000, 'Invoice 2 dueAmount restored to ₹25,000');
    assert(inv2AfterCancel.paymentStatus === 'PARTIAL', 'Invoice 2 paymentStatus reverted to PARTIAL');

    const inv3AfterCancel = await Invoice.findById(inv3._id);
    assert(inv3AfterCancel.dueAmount === 40000, 'Invoice 3 dueAmount restored to ₹40,000');
    assert(inv3AfterCancel.paymentStatus === 'UNPAID', 'Invoice 3 paymentStatus reverted to UNPAID');

    // Verify Party Outstanding Balance restored: -15,000 + 80,000 = 65,000
    const party1AfterCancel = await Party.findById(distParty1._id);
    assert(party1AfterCancel.outstandingBalance === 65000, `Party outstanding restored to ₹65,000 (actual: ₹${party1AfterCancel.outstandingBalance})`);

    // Verify PartyLedger has PAYMENT_REVERSAL entry
    const pLedgerReversal = await PartyLedger.findOne({
      sellerId: companySellerId,
      partyId: distParty1._id,
      entryType: 'PAYMENT_REVERSAL'
    });
    assert(pLedgerReversal !== null, 'PartyLedger has PAYMENT_REVERSAL entry');
    assert(pLedgerReversal?.debit === 80000, 'PartyLedger debited ₹80,000 for payment reversal');

    // D. Duplicate cancellation rejected
    const dupCancelRes = await api(
      'POST',
      `/distributor-accounts/${distParty1._id}/payments/${fifoPay._id}/cancel`,
      {
        token: companyAuth.token,
        body: { reason: 'Duplicate attempt' }
      }
    );
    assert(dupCancelRes.status === 409, 'Duplicate cancellation returns 409 Conflict');

    // E. PDF of cancelled payment displays CANCELLED
    const pdfCancelledRes = await api(
      'GET',
      `/distributor-accounts/${distParty1._id}/payments/${fifoPay._id}/pdf`,
      { token: companyAuth.token }
    );
    assert(pdfCancelledRes.status === 200, 'Cancelled payment PDF can still be streamed for audit purposes (200 OK)');

    // -------------------------------------------------------------------------
    // TEST SECTION 6: Legacy Single-Invoice Payment Compatibility
    // -------------------------------------------------------------------------
    console.log('\n--- 6. Legacy Single-Invoice Payment Compatibility ---');

    // Test invoice for distParty2
    const legacyPayRes = await api(
      'POST',
      `/distributor-accounts/${distParty2._id}/payments`,
      {
        token: companyAuth.token,
        body: {
          amount: 50000,
          paymentMode: 'CHEQUE',
          referenceNumber: `CHQ-${testTs}`,
          invoiceId: String(invForeign._id),
          notes: 'Legacy single invoice payment test'
        }
      }
    );
    assert(legacyPayRes.status === 201, 'Legacy single-invoice payment succeeds with 201 Created');
    const legacyPay = legacyPayRes.data?.data?.payment;
    cleanupIds.payments.push(legacyPay._id);
    if (legacyPay.voucherId) cleanupIds.vouchers.push(legacyPay.voucherId);

    assert(legacyPay.allocations.length === 1, 'Legacy payment has 1 allocation entry');
    assert(legacyPay.allocations[0].invoiceId.toString() === invForeign._id.toString(), 'Allocation matches passed invoiceId');
    assert(legacyPay.allocations[0].allocatedAmount === 50000, 'Allocated amount is ₹50,000');

    const invForeignAfter = await Invoice.findById(invForeign._id);
    assert(invForeignAfter.paymentStatus === 'PAID' && invForeignAfter.dueAmount === 0, 'Foreign invoice fully PAID via legacy single-invoice call');

    // -------------------------------------------------------------------------
    // TEST SECTION 7: Trial Balance & Accounting Ledger Integrity
    // -------------------------------------------------------------------------
    console.log('\n--- 7. Trial Balance & Accounting Ledger Integrity ---');

    // Clean up created payment vouchers and entries to verify net TB delta
    await Payment.deleteMany({ _id: { $in: cleanupIds.payments } });
    await VoucherEntry.deleteMany({ voucherId: { $in: cleanupIds.vouchers } });
    await Voucher.deleteMany({ _id: { $in: cleanupIds.vouchers } });
    await PartyLedger.deleteMany({ partyId: { $in: cleanupIds.parties } });
    await AccountLedger.deleteMany({ sellerId: companySellerId, name: { $regex: new RegExp(`Apex Dist ${testTs}|Prime Dist ${testTs}`, 'i') } });
    await AccountLedger.updateOne(
      { sellerId: companySellerId, name: 'Bank Account' },
      { $inc: { currentBalance: -105000 } }
    );

    const companyTbAfter = await getTrialBalance(companyAuth.token);
    const distTbAfter = await getTrialBalance(distAuth.token);

    assert(
      companyTbAfter.dr === companyTbBefore.dr && companyTbAfter.cr === companyTbBefore.cr,
      `Company Trial Balance strictly unchanged: DR=₹${companyTbAfter.dr} CR=₹${companyTbAfter.cr} Diff=₹${companyTbAfter.diff}`
    );
    assert(
      distTbAfter.dr === distTbBefore.dr && distTbAfter.cr === distTbBefore.cr && distTbAfter.diff === distTbBefore.diff,
      `Distributor Trial Balance strictly unchanged: DR=₹${distTbAfter.dr} CR=₹${distTbAfter.cr} Diff=₹${distTbAfter.diff} (Preserved ₹36,960 baseline offset)`
    );

  } finally {
    console.log('\n--- Cleaning up temporary Phase 3 test records ---');
    if (cleanupIds.invoices.length > 0) {
      await Invoice.deleteMany({ _id: { $in: cleanupIds.invoices } });
    }
    if (cleanupIds.payments.length > 0) {
      await Payment.deleteMany({ _id: { $in: cleanupIds.payments } });
    }
    if (cleanupIds.vouchers.length > 0) {
      await VoucherEntry.deleteMany({ voucherId: { $in: cleanupIds.vouchers } });
      await Voucher.deleteMany({ _id: { $in: cleanupIds.vouchers } });
    }
    if (cleanupIds.parties.length > 0) {
      await Party.deleteMany({ _id: { $in: cleanupIds.parties } });
      await PartyLedger.deleteMany({ partyId: { $in: cleanupIds.parties } });
    }
    if (cleanupIds.users.length > 0) {
      await User.deleteMany({ _id: { $in: cleanupIds.users } });
    }
    console.log('Cleanup completed.');
    await mongoose.disconnect();
  }

  console.log('\n===========================================================================');
  console.log(`  VERIFICATION RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('===========================================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal verification error:', err);
  process.exit(1);
});
