import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import bcrypt from 'bcryptjs';

import { User } from '../src/models/User.js';
import { Party } from '../src/models/Party.js';
import { PartyLedger } from '../src/models/PartyLedger.js';
import { Expense } from '../src/models/Expense.js';
import { Voucher } from '../src/models/Voucher.js';
import { VoucherEntry } from '../src/models/VoucherEntry.js';
import { AccountGroup } from '../src/models/AccountGroup.js';
import { AccountLedger } from '../src/models/AccountLedger.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { EXPENSE_ATTACHMENT_DIR } from '../src/middleware/expenseAttachmentUpload.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const BASE_URL = process.env.VERIFY_BASE_URL || 'http://127.0.0.1:5000/api/v1';
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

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

function getTodayIstIso() {
  const shifted = new Date(Date.now() + IST_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function api(method, endpoint, { token, body, headers = {}, formData = null } = {}) {
  const reqHeaders = { ...headers };
  if (token) {
    reqHeaders.Authorization = `Bearer ${token}`;
  }

  let fetchBody;
  if (formData) {
    fetchBody = formData;
  } else if (body !== undefined) {
    reqHeaders['Content-Type'] = 'application/json';
    fetchBody = JSON.stringify(body);
  }

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method,
    headers: reqHeaders,
    body: fetchBody
  });

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const json = await res.json();
    return { status: res.status, data: json, headers: res.headers };
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  return { status: res.status, buffer, contentType, headers: res.headers };
}

async function login(email, password) {
  const res = await api('POST', '/auth/login', { body: { email, password } });
  if (res.status !== 200 || !res.data?.data?.token) {
    throw new Error(`Login failed for ${email}: HTTP ${res.status} ${JSON.stringify(res.data)}`);
  }
  return res.data.data;
}

/**
 * Recomputes AccountLedger.currentBalance from remaining VoucherEntries + openingBalance
 * so cleanup leaves all seeded accounts in their exact original accounting state.
 */
async function recomputeLedgers(sellerIds) {
  for (const sellerId of sellerIds) {
    const ledgers = await AccountLedger.find({ sellerId }).populate('groupId');
    for (const ledger of ledgers) {
      const entries = await VoucherEntry.find({ sellerId, ledgerId: ledger._id }).lean();
      const nature = ledger.groupId?.nature || 'ASSET';
      const isDebitNormal = nature === 'ASSET' || nature === 'EXPENSE';

      let bal = Number(ledger.openingBalance) || 0;
      if (isDebitNormal && ledger.openingBalanceType === 'CR') bal = -bal;
      if (!isDebitNormal && ledger.openingBalanceType === 'DR') bal = -bal;

      for (const e of entries) {
        const amt = Number(e.amount) || 0;
        if (isDebitNormal) {
          bal += e.entryType === 'DR' ? amt : -amt;
        } else {
          bal += e.entryType === 'CR' ? amt : -amt;
        }
      }
      ledger.currentBalance = Math.round(bal * 100) / 100;
      await ledger.save();
    }
  }
}

async function main() {
  console.log('\n======================================================');
  console.log('  PaintERP Part 2.6 — Expense Management Verification');
  console.log('======================================================\n');

  await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/painterp_db');
  await Expense.syncIndexes();

  const createdExpenseIds = [];
  const createdPartyIds = [];
  const createdUserIds = [];
  const createdAttachmentFiles = [];
  const touchedSellerIds = new Set();

  try {
    // 1. Authenticate Distributor & Dealer
    const distAuth = await login('distributor.test@painterp.local', 'Test@123456');
    const dealerAuth = await login('dealer.test@painterp.local', 'Test@123456');

    const distToken = distAuth.token;
    const dealerToken = dealerAuth.token;
    const distSellerId = distAuth.seller?._id || distAuth.seller?.id;
    const dealerSellerId = dealerAuth.seller?._id || dealerAuth.seller?.id;
    touchedSellerIds.add(String(distSellerId));
    touchedSellerIds.add(String(dealerSellerId));

    // Snapshot baseline P&L and Trial Balance for Distributor
    const baselinePnlRes = await api('GET', '/accounting/profit-loss', { token: distToken });
    const baselineTbRes = await api('GET', '/accounting/trial-balance', { token: distToken });
    const baseIndirectExp = Number(baselinePnlRes.data?.data?.pnlAccount?.indirectExpenses?.total || 0);
    const baseDirectAndPurchases = Number(baselinePnlRes.data?.data?.tradingAccount?.purchases?.total || 0);
    const baseTbDiff =
      Math.round(
        (Number(baselineTbRes.data?.data?.grandTotalDebit || 0) -
          Number(baselineTbRes.data?.data?.grandTotalCredit || 0)) *
          100
      ) / 100;

    console.log('1. Expense Categories & Validation');
    const catRes = await api('GET', '/expenses/categories', { token: distToken });
    const catLabels = (catRes.data?.data || []).map((c) => c.label);
    const requiredCategories = [
      'Office Rent',
      'Employee Salary',
      'Transportation / Delivery',
      'Loading & Unloading',
      'Electricity',
      'Internet & Mobile',
      'Marketing & Advertising',
      'Fuel',
      'Maintenance & Repair',
      'Packaging',
      'Other Expenses'
    ];
    assert(catRes.status === 200, 'GET /expenses/categories returns HTTP 200');
    assert(
      requiredCategories.every((lbl) => catLabels.includes(lbl)),
      'All 11 required expense categories are present',
      `Missing: ${requiredCategories.filter((l) => !catLabels.includes(l)).join(', ')}`
    );

    const badAmtRes = await api('POST', '/expenses', {
      token: distToken,
      body: { categoryCode: 'OFFICE_RENT', title: 'Invalid', amount: -100, paymentMode: 'CASH' }
    });
    assert(badAmtRes.status === 400, 'Rejects negative expense amount with HTTP 400');

    const badPaidRes = await api('POST', '/expenses', {
      token: distToken,
      body: { categoryCode: 'OFFICE_RENT', title: 'Overpaid', amount: 500, paidAmount: 600, paymentMode: 'CASH' }
    });
    assert(badPaidRes.status === 400, 'Rejects paidAmount > amount with HTTP 400');

    const missingTitleRes = await api('POST', '/expenses', {
      token: distToken,
      body: { categoryCode: 'OFFICE_RENT', title: '   ', amount: 500, paymentMode: 'CASH' }
    });
    assert(missingTitleRes.status === 400, 'Rejects blank title with HTTP 400');

    console.log('\n2. Create Cash, UPI/Bank, Partial (with Party), Unpaid & Receipt Attachment Expenses');
    const todayIst = getTodayIstIso();

    // A) Cash Expense (Office Rent - Indirect Expense) + duplicate-posting guard
    const reqKey = `verify-26-cash-${Date.now()}`;
    const cashRes = await api('POST', '/expenses', {
      token: distToken,
      body: {
        expenseDate: todayIst,
        categoryCode: 'OFFICE_RENT',
        title: 'Part26 Verify Warehouse Rent',
        amount: 12000,
        paidAmount: 12000,
        paymentMode: 'CASH',
        payeeName: 'Sharma Estates',
        referenceNumber: 'RENT-NOV-01',
        clientRequestId: reqKey
      }
    });
    assert(cashRes.status === 201, 'Creates CASH expense (HTTP 201)');
    const cashExp = cashRes.data?.data?.expense;
    const cashEntries = cashRes.data?.data?.voucherEntries || [];
    if (cashExp?._id) createdExpenseIds.push(cashExp._id);
    assert(cashExp?.paymentStatus === 'PAID' && cashExp?.outstandingAmount === 0, 'Cash expense marked PAID with ₹0 outstanding');
    assert(
      cashEntries.some((e) => e.entryType === 'DR' && e.ledgerId?.name === 'Office Rent' && e.amount === 12000) &&
        cashEntries.some((e) => e.entryType === 'CR' && e.ledgerId?.name === 'Cash' && e.amount === 12000),
      'Cash expense posts balanced DR Office Rent / CR Cash voucher'
    );

    const dupRes = await api('POST', '/expenses', {
      token: distToken,
      body: {
        expenseDate: todayIst,
        categoryCode: 'OFFICE_RENT',
        title: 'Part26 Verify Warehouse Rent',
        amount: 12000,
        paidAmount: 12000,
        paymentMode: 'CASH',
        clientRequestId: reqKey
      }
    });
    assert(dupRes.status === 409, 'Duplicate clientRequestId is blocked with HTTP 409 (prevents duplicate posting)');

    // B) UPI / Bank Expense (Transportation / Delivery - Direct Expense)
    const upiRes = await api('POST', '/expenses', {
      token: distToken,
      body: {
        expenseDate: todayIst,
        categoryCode: 'TRANSPORTATION_DELIVERY',
        title: 'Part26 Verify Tempo Freight Delivery',
        amount: 4500,
        paidAmount: 4500,
        paymentMode: 'UPI',
        payeeName: 'Mahadev Transport',
        referenceNumber: 'UTR99887766'
      }
    });
    assert(upiRes.status === 201, 'Creates UPI/Bank expense (HTTP 201)');
    const upiExp = upiRes.data?.data?.expense;
    const upiEntries = upiRes.data?.data?.voucherEntries || [];
    if (upiExp?._id) createdExpenseIds.push(upiExp._id);
    assert(
      upiEntries.some((e) => e.entryType === 'DR' && e.ledgerId?.name === 'Transportation & Delivery' && e.amount === 4500) &&
        upiEntries.some((e) => e.entryType === 'CR' && e.ledgerId?.name !== 'Cash' && e.amount === 4500),
      'UPI expense credits Bank Accounts ledger (distinct from Cash)'
    );

    // C) Partial Payment Expense linked to a Supplier Party
    const tempSupplier = await Party.create({
      sellerId: distSellerId,
      name: 'Part26 Tint Machine Services',
      partyType: 'SUPPLIER',
      phone: '9820002626',
      stateName: 'Maharashtra',
      stateCode: '27',
      openingBalance: 0,
      outstandingBalance: 0,
      status: 'ACTIVE'
    });
    createdPartyIds.push(tempSupplier._id);

    const partialRes = await api('POST', '/expenses', {
      token: distToken,
      body: {
        expenseDate: todayIst,
        categoryCode: 'MAINTENANCE_REPAIR',
        title: 'Part26 Verify Tinting Machine Annual Service',
        amount: 5000,
        paidAmount: 2000,
        paymentMode: 'BANK',
        partyId: String(tempSupplier._id),
        referenceNumber: 'NEFT-2601'
      }
    });
    assert(partialRes.status === 201, 'Creates PARTIAL payment expense linked to Supplier Party (HTTP 201)');
    const partialExp = partialRes.data?.data?.expense;
    const partialEntries = partialRes.data?.data?.voucherEntries || [];
    if (partialExp?._id) createdExpenseIds.push(partialExp._id);
    assert(
      partialExp?.paymentStatus === 'PARTIAL' &&
        partialExp?.paidAmount === 2000 &&
        partialExp?.outstandingAmount === 3000,
      'Partial expense records paidAmount=2000, outstandingAmount=3000, status=PARTIAL'
    );
    assert(
      partialEntries.length === 3 &&
        partialEntries.some((e) => e.entryType === 'DR' && e.amount === 5000) &&
        partialEntries.some((e) => e.entryType === 'CR' && e.amount === 2000) &&
        partialEntries.some((e) => e.entryType === 'CR' && e.amount === 3000),
      'Partial expense voucher has 3 balanced DR/CR lines (5000 DR = 2000 CR Bank + 3000 CR Party)'
    );

    // Verify Party Ledger shows the partial expense accurately
    const partyLedgerRes = await api('GET', `/ledger/${tempSupplier._id}`, { token: distToken });
    assert(
      partyLedgerRes.status === 200 &&
        partyLedgerRes.data?.data?.summary?.closingBalance === -3000 &&
        partyLedgerRes.data?.data?.summary?.closingBalanceType === 'PAYABLE',
      'Party Ledger reconciles partial expense closing balance to -₹3,000 PAYABLE',
      JSON.stringify(partyLedgerRes.data?.data?.summary)
    );

    // D) Unpaid / Accrued Expense without Party (uses Expenses Payable)
    const unpaidRes = await api('POST', '/expenses', {
      token: distToken,
      body: {
        expenseDate: todayIst,
        categoryCode: 'ELECTRICITY',
        title: 'Part26 Verify Electricity Bill Accrued',
        amount: 1800,
        paidAmount: 0,
        paymentMode: 'CHEQUE'
      }
    });
    assert(unpaidRes.status === 201, 'Creates UNPAID/accrued expense (HTTP 201)');
    const unpaidExp = unpaidRes.data?.data?.expense;
    const unpaidEntries = unpaidRes.data?.data?.voucherEntries || [];
    if (unpaidExp?._id) createdExpenseIds.push(unpaidExp._id);
    assert(
      unpaidExp?.paymentStatus === 'UNPAID' &&
        unpaidRes.data?.data?.voucher?.voucherType === 'JOURNAL' &&
        unpaidEntries.some((e) => e.entryType === 'CR' && e.ledgerId?.name === 'Expenses Payable' && e.amount === 1800),
      'Unpaid expense without Party posts JOURNAL voucher crediting Expenses Payable'
    );

    // E) Multipart Receipt Attachment Expense
    const tinyPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    );
    const fd = new FormData();
    fd.append('expenseDate', todayIst);
    fd.append('categoryCode', 'FUEL');
    fd.append('title', 'Part26 Verify Fuel Receipt');
    fd.append('amount', '950');
    fd.append('paidAmount', '950');
    fd.append('paymentMode', 'CASH');
    fd.append('attachment', new Blob([tinyPng], { type: 'image/png' }), 'fuel_bill.png');

    const attachRes = await api('POST', '/expenses', { token: distToken, formData: fd });
    assert(attachRes.status === 201, 'Creates expense with multipart PNG receipt attachment (HTTP 201)');
    const attachExp = attachRes.data?.data?.expense;
    if (attachExp?._id) createdExpenseIds.push(attachExp._id);
    if (attachExp?.attachment?.storedName) {
      createdAttachmentFiles.push(path.join(EXPENSE_ATTACHMENT_DIR, attachExp.attachment.storedName));
    }
    assert(
      attachExp?.attachment?.originalName === 'fuel_bill.png' && attachExp?.attachment?.size > 0,
      'Receipt attachment metadata persisted on expense'
    );

    const downloadRes = await api('GET', `/expenses/${attachExp._id}/attachment`, { token: distToken });
    assert(
      downloadRes.status === 200 && downloadRes.buffer?.length === tinyPng.length,
      'Authenticated receipt attachment download returns exact uploaded bytes'
    );

    console.log('\n3. Filtering, Summary KPIs & Accounting Statement Reconciliation');
    const listAllRes = await api('GET', '/expenses', { token: distToken });
    assert(listAllRes.status === 200, 'GET /expenses returns HTTP 200');
    const summary = listAllRes.data?.data?.summary;
    const expectedAddedTotal = 12000 + 4500 + 5000 + 1800 + 950; // 24250
    assert(
      summary?.todayExpenses >= expectedAddedTotal && summary?.monthlyExpenses >= expectedAddedTotal,
      `Today & Monthly expense summaries include all ₹${expectedAddedTotal} posted today`,
      JSON.stringify(summary)
    );

    const catFilterRes = await api('GET', '/expenses?category=OFFICE_RENT', { token: distToken });
    const catFilteredList = catFilterRes.data?.data?.expenses || [];
    assert(
      catFilterRes.status === 200 &&
        catFilteredList.length >= 1 &&
        catFilteredList.every((e) => e.categoryCode === 'OFFICE_RENT'),
      'Category filter returns only OFFICE_RENT expenses'
    );

    const dateFilterRes = await api(
      'GET',
      `/expenses?fromDate=${todayIst}&toDate=${todayIst}`,
      { token: distToken }
    );
    assert(
      dateFilterRes.status === 200 &&
        (dateFilterRes.data?.data?.expenses || []).some((e) => String(e._id) === String(cashExp._id)),
      'IST date filter matches expenses recorded for today'
    );

    // Day Book check
    const dayBookRes = await api('GET', `/accounting/day-book?date=${todayIst}`, { token: distToken });
    const dayBookVouchers = dayBookRes.data?.data || [];
    assert(
      dayBookRes.status === 200 &&
        dayBookVouchers.some((v) => v.voucherNumber === cashExp.voucherNumber) &&
        dayBookVouchers.some((v) => v.voucherNumber === partialExp.voucherNumber),
      'Posted expense vouchers appear in Accounting Day Book'
    );

    // Profit & Loss check
    const afterPnlRes = await api('GET', '/accounting/profit-loss', { token: distToken });
    const afterIndirectExp = Number(afterPnlRes.data?.data?.pnlAccount?.indirectExpenses?.total || 0);
    const afterDirectAndPurchases = Number(afterPnlRes.data?.data?.tradingAccount?.purchases?.total || 0);
    const indirectDelta = Math.round((afterIndirectExp - baseIndirectExp) * 100) / 100;
    const directDelta = Math.round((afterDirectAndPurchases - baseDirectAndPurchases) * 100) / 100;
    assert(
      indirectDelta === 19750,
      'Profit & Loss Indirect Expenses increased by exact ₹19,750 (Rent 12000 + Repair 5000 + Elec 1800 + Fuel 950)',
      `actual delta=${indirectDelta}`
    );
    assert(
      directDelta === 4500,
      'Profit & Loss Direct Expenses increased by exact ₹4,500 (Transportation / Delivery)',
      `actual delta=${directDelta}`
    );

    // Trial Balance check (every expense voucher adds equal DR and CR -> zero imbalance delta!)
    const afterTbRes = await api('GET', '/accounting/trial-balance', { token: distToken });
    const afterTbDiff =
      Math.round(
        (Number(afterTbRes.data?.data?.grandTotalDebit || 0) -
          Number(afterTbRes.data?.data?.grandTotalCredit || 0)) *
          100
      ) / 100;
    assert(
      afterTbRes.status === 200 && Math.abs(afterTbDiff - baseTbDiff) < 0.01,
      `Trial Balance DR-CR delta from all 5 expenses is ₹0.00 (baseline diff ₹${baseTbDiff}, after diff ₹${afterTbDiff})`
    );

    console.log('\n4. Controlled Reversal & Accounting Immutability');
    const editRes = await api('PUT', `/expenses/${partialExp._id}`, {
      token: distToken,
      body: { amount: 9999 }
    });
    assert(editRes.status === 400, 'Direct PUT edit of posted expense is strictly rejected (HTTP 400)');

    const revRes = await api('POST', `/expenses/${partialExp._id}/reverse`, {
      token: distToken,
      body: { reason: 'Duplicate service invoice entry' }
    });
    assert(revRes.status === 200, 'Controlled reversal posts reversal voucher (HTTP 200)');
    assert(
      revRes.data?.data?.expense?.status === 'REVERSED' &&
        Boolean(revRes.data?.data?.reversalVoucher?.voucherNumber),
      'Expense marked REVERSED with reversal voucher reference'
    );

    const doubleRevRes = await api('POST', `/expenses/${partialExp._id}/reverse`, {
      token: distToken,
      body: { reason: 'Second attempt' }
    });
    assert(doubleRevRes.status === 409, 'Double reversal is rejected with HTTP 409');

    // Verify Party Ledger & P&L & Trial Balance after reversal
    const partyLedgerAfterRev = await api('GET', `/ledger/${tempSupplier._id}`, { token: distToken });
    assert(
      partyLedgerAfterRev.data?.data?.summary?.closingBalance === 0 &&
        partyLedgerAfterRev.data?.data?.summary?.closingBalanceType === 'SETTLED',
      'Party Ledger closing balance cleanly restored to ₹0 SETTLED after reversal',
      JSON.stringify(partyLedgerAfterRev.data?.data?.summary)
    );

    const pnlAfterRev = await api('GET', '/accounting/profit-loss', { token: distToken });
    const indirectAfterRevDelta =
      Math.round((Number(pnlAfterRev.data?.data?.pnlAccount?.indirectExpenses?.total || 0) - baseIndirectExp) * 100) /
      100;
    assert(
      indirectAfterRevDelta === 14750,
      'Profit & Loss Indirect Expenses reduced by exact ₹5,000 after reversal (net ₹14,750)',
      `actual=${indirectAfterRevDelta}`
    );

    const tbAfterRev = await api('GET', '/accounting/trial-balance', { token: distToken });
    const revTbDiff =
      Math.round(
        (Number(tbAfterRev.data?.data?.grandTotalDebit || 0) -
          Number(tbAfterRev.data?.data?.grandTotalCredit || 0)) *
          100
      ) / 100;
    assert(
      tbAfterRev.status === 200 && Math.abs(revTbDiff - baseTbDiff) < 0.01,
      `Trial Balance DR-CR delta remains ₹0.00 after reversal (baseline diff ₹${baseTbDiff}, post-reversal diff ₹${revTbDiff})`
    );

    console.log('\n5. Cross-Tenant Isolation (Distributor vs Dealer + Spoofed sellerId)');
    const dealerExpRes = await api('POST', '/expenses', {
      token: dealerToken,
      headers: { 'x-seller-id': String(distSellerId) },
      body: {
        sellerId: String(distSellerId), // spoof attempt — must be ignored!
        expenseDate: todayIst,
        categoryCode: 'PACKAGING',
        title: 'Part26 Dealer Packaging Tape',
        amount: 650,
        paidAmount: 650,
        paymentMode: 'CASH'
      }
    });
    assert(dealerExpRes.status === 201, 'Dealer creates own expense (HTTP 201)');
    const dealerExp = dealerExpRes.data?.data?.expense;
    if (dealerExp?._id) createdExpenseIds.push(dealerExp._id);
    assert(
      String(dealerExp?.sellerId) === String(dealerSellerId),
      'Backend ignores spoofed sellerId / x-seller-id and enforces authenticated Dealer sellerId'
    );

    const crossRead1 = await api('GET', `/expenses/${dealerExp._id}`, { token: distToken });
    const crossRead2 = await api('GET', `/expenses/${cashExp._id}`, { token: dealerToken });
    const crossAttach = await api('GET', `/expenses/${attachExp._id}/attachment`, { token: dealerToken });
    const crossReverse = await api('POST', `/expenses/${cashExp._id}/reverse`, {
      token: dealerToken,
      body: { reason: 'Cross tenant attack' }
    });
    assert(crossRead1.status === 404, 'Distributor cannot view Dealer expense (HTTP 404)');
    assert(crossRead2.status === 404, 'Dealer cannot view Distributor expense (HTTP 404)');
    assert(crossAttach.status === 404, 'Dealer cannot download Distributor receipt attachment (HTTP 404)');
    assert(crossReverse.status === 404, 'Dealer cannot reverse Distributor expense (HTTP 404)');

    console.log('\n6. STAFF Permission Enforcement (RBAC)');
    const staffEmail = `staff.exp.${Date.now()}@painterp.local`;
    const staffPassword = 'Staff@123456';
    const staffUser = await User.create({
      sellerId: distSellerId,
      name: 'Part26 Restricted Staff',
      email: staffEmail,
      phone: '9000026261',
      passwordHash: staffPassword, // hashed automatically by User pre('save') hook
      role: 'STAFF',
      permissions: ['billing:view'], // NO expenses permissions
      status: 'ACTIVE',
      isActive: true,
      mustChangePassword: false,
      isTemporaryPassword: false
    });
    createdUserIds.push(staffUser._id);

    const staffLogin1 = await login(staffEmail, staffPassword);
    const staffGetDenied = await api('GET', '/expenses', { token: staffLogin1.token });
    const staffCatDenied = await api('GET', '/expenses/categories', { token: staffLogin1.token });
    const staffPostDenied = await api('POST', '/expenses', {
      token: staffLogin1.token,
      body: { categoryCode: 'FUEL', title: 'Blocked Staff Fuel', amount: 200, paymentMode: 'CASH' }
    });
    assert(staffGetDenied.status === 403, 'STAFF without expenses:view blocked from GET /expenses (HTTP 403)');
    assert(staffCatDenied.status === 403, 'STAFF without expenses:view blocked from GET /expenses/categories (HTTP 403)');
    assert(staffPostDenied.status === 403, 'STAFF without expenses:create blocked from POST /expenses (HTTP 403)');

    // Grant expenses:view + expenses:create (but NOT expenses:manage)
    staffUser.permissions = ['expenses:view', 'expenses:create'];
    await staffUser.save();

    const staffGetAllowed = await api('GET', '/expenses', { token: staffLogin1.token });
    const staffPostAllowed = await api('POST', '/expenses', {
      token: staffLogin1.token,
      body: {
        expenseDate: todayIst,
        categoryCode: 'INTERNET_MOBILE',
        title: 'Part26 Staff Broadband Bill',
        amount: 799,
        paidAmount: 799,
        paymentMode: 'UPI'
      }
    });
    assert(staffGetAllowed.status === 200, 'STAFF with expenses:view allowed GET /expenses (HTTP 200)');
    assert(staffPostAllowed.status === 201, 'STAFF with expenses:create allowed POST /expenses (HTTP 201)');
    const staffExp = staffPostAllowed.data?.data?.expense;
    if (staffExp?._id) createdExpenseIds.push(staffExp._id);

    const staffRevDenied = await api('POST', `/expenses/${staffExp._id}/reverse`, {
      token: staffLogin1.token,
      body: { reason: 'Unauthorized reversal' }
    });
    assert(staffRevDenied.status === 403, 'STAFF without expenses:manage blocked from reversing expense (HTTP 403)');

    // Sanity check baseline trial balance flag didn't break
    assert(baselineTbRes.status === 200, 'Baseline accounting Trial Balance endpoint healthy');
  } finally {
    // Thorough cleanup of all temporary verification artifacts
    console.log('\nCleaning up temporary Part 2.6 verification data...');
    if (createdExpenseIds.length) {
      const expDocs = await Expense.find({ _id: { $in: createdExpenseIds } }).lean();
      const voucherIds = [];
      for (const exp of expDocs) {
        if (exp.voucherId) voucherIds.push(exp.voucherId);
        if (exp.reversalVoucherId) voucherIds.push(exp.reversalVoucherId);
      }
      if (voucherIds.length) {
        await VoucherEntry.deleteMany({ voucherId: { $in: voucherIds } });
        await Voucher.deleteMany({ _id: { $in: voucherIds } });
      }
      await Expense.deleteMany({ _id: { $in: createdExpenseIds } });
      await AuditLog.deleteMany({
        entityType: 'Expense',
        entityId: { $in: createdExpenseIds.map(String) }
      });
    }
    if (createdPartyIds.length) {
      await PartyLedger.deleteMany({ partyId: { $in: createdPartyIds } });
      await AccountLedger.deleteMany({ partyId: { $in: createdPartyIds } });
      await Party.deleteMany({ _id: { $in: createdPartyIds } });
    }
    if (createdUserIds.length) {
      await User.deleteMany({ _id: { $in: createdUserIds } });
    }
    for (const fPath of createdAttachmentFiles) {
      try {
        if (fs.existsSync(fPath)) fs.unlinkSync(fPath);
      } catch {
        // ignore
      }
    }
    await recomputeLedgers(Array.from(touchedSellerIds));
    await mongoose.disconnect();
  }

  console.log(`\n======================================================`);
  console.log(`  RESULT: ${passed} passed, ${failed} failed`);
  console.log(`======================================================\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Verification script crashed:', err);
  process.exit(1);
});
