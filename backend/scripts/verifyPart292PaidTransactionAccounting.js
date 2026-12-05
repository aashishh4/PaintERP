import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Party } from '../src/models/Party.js';
import { PartyLedger } from '../src/models/PartyLedger.js';
import { Product } from '../src/models/Product.js';
import { InventoryBatch } from '../src/models/InventoryBatch.js';
import { Invoice } from '../src/models/Invoice.js';
import { Purchase } from '../src/models/Purchase.js';
import { Payment } from '../src/models/Payment.js';
import { BankAccount } from '../src/models/BankAccount.js';
import { Voucher } from '../src/models/Voucher.js';
import { VoucherEntry } from '../src/models/VoucherEntry.js';
import { AccountGroup } from '../src/models/AccountGroup.js';
import { AccountLedger } from '../src/models/AccountLedger.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { StockMovement } from '../src/models/StockMovement.js';
import {
  autoPostInvoiceVoucher,
  autoPostPurchaseVoucher,
  autoPostPaymentVoucher
} from '../src/services/accountingEngine.js';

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
  const reqHeaders = { ...headers };
  if (token) reqHeaders.Authorization = `Bearer ${token}`;
  if (body !== undefined) reqHeaders['Content-Type'] = 'application/json';

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method,
    headers: reqHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

async function login(email, password) {
  const res = await api('POST', '/auth/login', { body: { email, password } });
  if (res.status !== 200 || !res.data?.data?.token) {
    throw new Error(`Login failed for ${email}: HTTP ${res.status}`);
  }
  return res.data.data;
}

async function getTb(token) {
  const res = await api('GET', '/accounting/trial-balance', { token });
  const dr = Number(res.data?.data?.grandTotalDebit || 0);
  const cr = Number(res.data?.data?.grandTotalCredit || 0);
  return { dr, cr, diff: round2(dr - cr) };
}

async function getLedgerBal(sellerId, filter) {
  const led = await AccountLedger.findOne({ sellerId, ...filter }).lean();
  return led ? round2(led.currentBalance || 0) : 0;
}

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
        if (isDebitNormal) bal += e.entryType === 'DR' ? amt : -amt;
        else bal += e.entryType === 'CR' ? amt : -amt;
      }
      ledger.currentBalance = round2(bal);
      await ledger.save();
    }
  }
}

async function main() {
  console.log('\n=======================================================================');
  console.log('  PaintERP Part 2.9.2 — Immediate Payment Double-Entry Accounting Test');
  console.log('=======================================================================\n');

  await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/painterp_db');
  await Invoice.syncIndexes();
  await Purchase.syncIndexes();
  await Payment.syncIndexes();

  const cleanup = {
    partyIds: [],
    productIds: [],
    batchIds: [],
    invoiceIds: [],
    purchaseIds: [],
    paymentIds: [],
    bankAccountIds: [],
    bankLedgerIds: [],
    sellerIds: new Set()
  };

  try {
    const distAuth = await login('distributor.test@painterp.local', 'Test@123456');
    const dealerAuth = await login('dealer.test@painterp.local', 'Test@123456');

    const distToken = distAuth.token;
    const dealerToken = dealerAuth.token;
    const distSellerId = distAuth.seller?._id || distAuth.seller?.id;
    const dealerSellerId = dealerAuth.seller?._id || dealerAuth.seller?.id;
    const distStateCode = distAuth.seller?.stateCode || '27';
    const distStateName = distAuth.seller?.stateName || 'Maharashtra';
    cleanup.sellerIds.add(String(distSellerId));
    cleanup.sellerIds.add(String(dealerSellerId));

    const baseDistTb = await getTb(distToken);
    const baseDealerTb = await getTb(dealerToken);
    console.log(
      `Baseline Distributor TB: DR=₹${baseDistTb.dr}, CR=₹${baseDistTb.cr}, Legacy Offset=₹${baseDistTb.diff}`
    );
    console.log(
      `Baseline Dealer TB:      DR=₹${baseDealerTb.dr}, CR=₹${baseDealerTb.cr}, Offset=₹${baseDealerTb.diff}\n`
    );

    const ts = Date.now();

    // Seed isolated Product, Batch, Customers, Suppliers & dedicated BankAccount
    const product = await Product.create({
      sellerId: distSellerId,
      name: `Part292 Paint ${ts}`,
      brand: 'Nature Tree Paints',
      category: 'INTERIOR_EMULSION',
      hsnCode: '3209',
      gstRate: 18,
      packSizes: [{ size: '20L', unit: 'L', mrp: 1200, dealerPrice: 900, retailPrice: 1000 }]
    });
    cleanup.productIds.push(product._id);

    const batch = await InventoryBatch.create({
      sellerId: distSellerId,
      productId: product._id,
      packSize: '20L',
      batchNumber: `P292-B-${String(ts).slice(-4)}`,
      quantity: 50,
      availableQuantity: 50,
      unitCost: 750,
      status: 'ACTIVE'
    });
    cleanup.batchIds.push(batch._id);

    const customer = await Party.create({
      sellerId: distSellerId,
      name: `Part292 Customer ${ts}`,
      partyType: 'CUSTOMER',
      phone: '9820292001',
      stateCode: distStateCode,
      stateName: distStateName,
      outstandingBalance: 0,
      status: 'ACTIVE'
    });
    cleanup.partyIds.push(customer._id);

    const supplier = await Party.create({
      sellerId: distSellerId,
      name: `Part292 Supplier ${ts}`,
      partyType: 'SUPPLIER',
      phone: '9820292002',
      stateCode: distStateCode,
      stateName: distStateName,
      outstandingBalance: 0,
      status: 'ACTIVE'
    });
    cleanup.partyIds.push(supplier._id);

    // Create explicit BankAccount via banking API
    const bankAccRes = await api('POST', '/banking/accounts', {
      token: distToken,
      body: {
        accountName: `HDFC Operating ${String(ts).slice(-4)}`,
        bankName: 'HDFC Bank',
        accountNumber: `502000${String(ts).slice(-8)}`,
        ifscCode: 'HDFC0001234',
        openingBalance: 0
      }
    });
    assert(bankAccRes.status === 201, 'Dedicated BankAccount created via /banking/accounts (HTTP 201)');
    const bankAcc = bankAccRes.data?.data;
    cleanup.bankAccountIds.push(bankAcc._id);
    if (bankAcc.ledgerId) cleanup.bankLedgerIds.push(bankAcc.ledgerId);

    const cashBefore = await getLedgerBal(distSellerId, { name: 'Cash' });
    const hdfcBefore = await getLedgerBal(distSellerId, { _id: bankAcc.ledgerId });

    // =========================================================================
    // 1. FULLY PAID CASH INVOICE (₹5,900 -> DR Cash 5900, DR Customer 0)
    // =========================================================================
    console.log('1. Fully Paid Cash Invoice');
    const inv1Key = `p292-inv1-${ts}`;
    const inv1Res = await api('POST', '/invoices', {
      token: distToken,
      body: {
        partyId: String(customer._id),
        paidAmount: 5900,
        paymentMode: 'CASH',
        clientRequestId: inv1Key,
        items: [
          {
            productId: String(product._id),
            packSize: '20L',
            batchId: String(batch._id),
            quantity: 5,
            unitPrice: 1000,
            gstRate: 18
          }
        ]
      }
    });
    assert(inv1Res.status === 201, 'Fully paid CASH invoice created (HTTP 201)');
    const inv1 = inv1Res.data?.data;
    cleanup.invoiceIds.push(inv1._id);

    const inv1Entries = await VoucherEntry.find({ voucherId: inv1.voucherId }).populate('ledgerId', 'name').lean();
    assert(
      inv1.paymentStatus === 'PAID' &&
        inv1.dueAmount === 0 &&
        inv1Entries.some((e) => e.entryType === 'DR' && e.ledgerId?.name === 'Cash' && e.amount === 5900) &&
        !inv1Entries.some((e) => e.partyId && String(e.partyId) === String(customer._id)) &&
        inv1Entries.some((e) => e.entryType === 'CR' && e.ledgerId?.name === 'Sales Account' && e.amount === 5000) &&
        inv1Entries.some((e) => e.entryType === 'CR' && e.ledgerId?.name === 'Output CGST' && e.amount === 450) &&
        inv1Entries.some((e) => e.entryType === 'CR' && e.ledgerId?.name === 'Output SGST' && e.amount === 450),
      'Fully paid Cash invoice posts DR Cash ₹5,900 & CR Sales/CGST/SGST (₹0 Customer A/R debit)'
    );

    const cashAfterInv1 = await getLedgerBal(distSellerId, { name: 'Cash' });
    const custAfterInv1 = await Party.findById(customer._id).lean();
    assert(
      round2(cashAfterInv1 - cashBefore) === 5900 && custAfterInv1.outstandingBalance === 0,
      'Cash ledger increased +₹5,900 & customer.outstandingBalance remains ₹0'
    );

    // Duplicate invoice clientRequestId
    const inv1Dup = await api('POST', '/invoices', {
      token: distToken,
      body: {
        partyId: String(customer._id),
        paidAmount: 5900,
        paymentMode: 'CASH',
        clientRequestId: inv1Key,
        items: [{ productId: String(product._id), packSize: '20L', quantity: 5, unitPrice: 1000, gstRate: 18 }]
      }
    });
    assert(inv1Dup.status === 409, 'Duplicate invoice clientRequestId rejected (HTTP 409)');

    // =========================================================================
    // 2. PARTIALLY PAID CASH INVOICE (Grand ₹11,800, Paid ₹4,800, Due ₹7,000)
    // =========================================================================
    console.log('\n2. Partially Paid Cash Invoice');
    const inv2Res = await api('POST', '/invoices', {
      token: distToken,
      body: {
        partyId: String(customer._id),
        paidAmount: 4800,
        paymentMode: 'CASH',
        items: [
          {
            productId: String(product._id),
            packSize: '20L',
            batchId: String(batch._id),
            quantity: 10,
            unitPrice: 1000,
            gstRate: 18
          }
        ]
      }
    });
    assert(inv2Res.status === 201, 'Partially paid CASH invoice created (HTTP 201)');
    const inv2 = inv2Res.data?.data;
    cleanup.invoiceIds.push(inv2._id);

    const inv2Entries = await VoucherEntry.find({ voucherId: inv2.voucherId }).populate('ledgerId', 'name').lean();
    assert(
      inv2.paymentStatus === 'PARTIAL' &&
        inv2.paidAmount === 4800 &&
        inv2.dueAmount === 7000 &&
        inv2Entries.some((e) => e.entryType === 'DR' && e.ledgerId?.name === 'Cash' && e.amount === 4800) &&
        inv2Entries.some((e) => e.entryType === 'DR' && String(e.partyId) === String(customer._id) && e.amount === 7000) &&
        inv2Entries.some((e) => e.entryType === 'CR' && e.ledgerId?.name === 'Sales Account' && e.amount === 10000),
      'Partial Cash invoice posts DR Cash ₹4,800 + DR Customer Receivable ₹7,000 === CR Sales+GST ₹11,800'
    );

    const custLedgerBal2 = await getLedgerBal(distSellerId, { partyId: customer._id });
    const custStmt2 = await api('GET', `/ledger/${customer._id}`, { token: distToken });
    const custDoc2 = await Party.findById(customer._id).lean();
    assert(
      custDoc2.outstandingBalance === 7000 &&
        custLedgerBal2 === 7000 &&
        custStmt2.data?.data?.summary?.closingBalance === 7000,
      `Customer 3-way reconciliation exact: Party=₹${custDoc2.outstandingBalance}, AccountLedger=₹${custLedgerBal2}, PartyLedger=₹${custStmt2.data?.data?.summary?.closingBalance}`
    );

    // =========================================================================
    // 3. UPI & BANK_TRANSFER INVOICES (Never Fall Back to Cash!)
    // =========================================================================
    console.log('\n3. UPI & Bank Transfer Invoices');
    const cashBeforeBankInvs = await getLedgerBal(distSellerId, { name: 'Cash' });

    const invUpiRes = await api('POST', '/invoices', {
      token: distToken,
      body: {
        partyId: String(customer._id),
        paidAmount: 2360,
        paymentMode: 'UPI',
        items: [
          {
            productId: String(product._id),
            packSize: '20L',
            batchId: String(batch._id),
            quantity: 2,
            unitPrice: 1000,
            gstRate: 18
          }
        ]
      }
    });
    assert(invUpiRes.status === 201, 'Fully paid UPI invoice created (HTTP 201)');
    const invUpi = invUpiRes.data?.data;
    cleanup.invoiceIds.push(invUpi._id);

    const invBankRes = await api('POST', '/invoices', {
      token: distToken,
      body: {
        partyId: String(customer._id),
        paidAmount: 2000,
        paymentMode: 'BANK_TRANSFER',
        bankAccountId: String(bankAcc._id),
        items: [
          {
            productId: String(product._id),
            packSize: '20L',
            batchId: String(batch._id),
            quantity: 3,
            unitPrice: 1000,
            gstRate: 18
          }
        ]
      }
    });
    assert(invBankRes.status === 201, 'Partially paid BANK_TRANSFER invoice created (HTTP 201)');
    const invBank = invBankRes.data?.data;
    cleanup.invoiceIds.push(invBank._id);

    const cashAfterBankInvs = await getLedgerBal(distSellerId, { name: 'Cash' });
    const hdfcAfterBankInvs = await getLedgerBal(distSellerId, { _id: bankAcc.ledgerId });
    const hdfcBankDoc = await BankAccount.findById(bankAcc._id).lean();
    assert(
      cashAfterBankInvs === cashBeforeBankInvs,
      'UPI & BANK_TRANSFER invoices NEVER debit Cash account (Cash delta = ₹0)'
    );
    assert(
      round2(hdfcAfterBankInvs - hdfcBefore) === 4360 && round2(hdfcBankDoc.currentBalance) === 4360,
      `Bank Account ledger & BankAccount.currentBalance both increased by exact +₹4,360 (2360 UPI + 2000 Bank Transfer)`
    );

    // Customer outstanding should now be 7000 + 1540 = 8540 across all 3 sources
    const custLedgerBal3 = await getLedgerBal(distSellerId, { partyId: customer._id });
    const custStmt3 = await api('GET', `/ledger/${customer._id}`, { token: distToken });
    const custDoc3 = await Party.findById(customer._id).lean();
    assert(
      custDoc3.outstandingBalance === 8540 &&
        custLedgerBal3 === 8540 &&
        custStmt3.data?.data?.summary?.closingBalance === 8540,
      'Customer 3-way reconciliation remains exact (₹8,540 across Party, AccountLedger & PartyLedger)'
    );

    // =========================================================================
    // 4. FULLY PAID & PARTIALLY PAID PURCHASES
    // =========================================================================
    console.log('\n4. Fully Paid & Partially Paid Purchases');
    const cashBeforePur = await getLedgerBal(distSellerId, { name: 'Cash' });
    const hdfcBeforePur = await getLedgerBal(distSellerId, { _id: bankAcc.ledgerId });

    // 4A. Fully paid Cash Purchase (₹5,900, paid ₹5,900, CASH)
    const pur1Key = `p292-pur1-${ts}`;
    const pur1Res = await api('POST', '/purchases', {
      token: distToken,
      body: {
        supplierId: String(supplier._id),
        supplierInvoiceNumber: 'SUP-CASH-292',
        paidAmount: 5900,
        paymentMode: 'CASH',
        clientRequestId: pur1Key,
        items: [
          {
            productId: String(product._id),
            packSize: '20L',
            batchNumber: `P292-PB1-${String(ts).slice(-4)}`,
            quantity: 5,
            unitPrice: 1000,
            gstRate: 18
          }
        ]
      }
    });
    assert(pur1Res.status === 201, 'Fully paid CASH purchase created (HTTP 201)');
    const pur1 = pur1Res.data?.data;
    cleanup.purchaseIds.push(pur1._id);
    const pb1 = await InventoryBatch.findOne({ sellerId: distSellerId, batchNumber: pur1.items[0].batchNumber });
    if (pb1) cleanup.batchIds.push(pb1._id);

    const supBalAfterPur1 = await getLedgerBal(distSellerId, { partyId: supplier._id });
    const supDocAfterPur1 = await Party.findById(supplier._id).lean();
    const supStmtAfterPur1 = await api('GET', `/ledger/${supplier._id}`, { token: distToken });
    const cashAfterPur1 = await getLedgerBal(distSellerId, { name: 'Cash' });
    assert(
      pur1.paymentStatus === 'PAID' &&
        pur1.dueAmount === 0 &&
        Boolean(pur1.voucherId) &&
        Boolean(pur1.paymentVoucherId),
      'Fully paid Purchase posts both PURCHASE bill voucher & immediate PAYMENT settlement voucher'
    );
    assert(
      supDocAfterPur1.outstandingBalance === 0 &&
        supBalAfterPur1 === 0 &&
        supStmtAfterPur1.data?.data?.summary?.closingBalance === 0 &&
        round2(cashBeforePur - cashAfterPur1) === 5900,
      'Fully paid Cash Purchase: Supplier balance ₹0 across Party/AccountLedger/PartyLedger & Cash reduced -₹5,900'
    );

    // Duplicate purchase clientRequestId
    const pur1Dup = await api('POST', '/purchases', {
      token: distToken,
      body: {
        supplierId: String(supplier._id),
        paidAmount: 5900,
        paymentMode: 'CASH',
        clientRequestId: pur1Key,
        items: [{ productId: String(product._id), packSize: '20L', batchNumber: 'DUP', quantity: 1, unitPrice: 1000, gstRate: 18 }]
      }
    });
    assert(pur1Dup.status === 409, 'Duplicate purchase clientRequestId rejected (HTTP 409)');

    // 4B. Partially Paid Bank Transfer Purchase (Grand ₹11,800, Paid ₹4,800 via HDFC, Due ₹7,000)
    const pur2Res = await api('POST', '/purchases', {
      token: distToken,
      body: {
        supplierId: String(supplier._id),
        supplierInvoiceNumber: 'SUP-BANK-292',
        paidAmount: 4800,
        paymentMode: 'BANK_TRANSFER',
        bankAccountId: String(bankAcc._id),
        items: [
          {
            productId: String(product._id),
            packSize: '20L',
            batchNumber: `P292-PB2-${String(ts).slice(-4)}`,
            quantity: 10,
            unitPrice: 1000,
            gstRate: 18
          }
        ]
      }
    });
    assert(pur2Res.status === 201, 'Partially paid BANK_TRANSFER purchase created (HTTP 201)');
    const pur2 = pur2Res.data?.data;
    cleanup.purchaseIds.push(pur2._id);
    const pb2 = await InventoryBatch.findOne({ sellerId: distSellerId, batchNumber: pur2.items[0].batchNumber });
    if (pb2) cleanup.batchIds.push(pb2._id);

    const supBalAfterPur2 = await getLedgerBal(distSellerId, { partyId: supplier._id });
    const supDocAfterPur2 = await Party.findById(supplier._id).lean();
    const supStmtAfterPur2 = await api('GET', `/ledger/${supplier._id}`, { token: distToken });
    const hdfcAfterPur2 = await getLedgerBal(distSellerId, { _id: bankAcc.ledgerId });
    const cashAfterPur2 = await getLedgerBal(distSellerId, { name: 'Cash' });

    assert(
      supDocAfterPur2.outstandingBalance === -7000 &&
        supBalAfterPur2 === 7000 &&
        supStmtAfterPur2.data?.data?.summary?.closingBalance === -7000 &&
        supStmtAfterPur2.data?.data?.summary?.closingBalanceType === 'PAYABLE',
      `Supplier 3-way reconciliation exact: Party=₹${supDocAfterPur2.outstandingBalance}, AccountLedger=₹${supBalAfterPur2} CR, PartyLedger=₹${supStmtAfterPur2.data?.data?.summary?.closingBalance}`
    );
    assert(
      round2(hdfcBeforePur - hdfcAfterPur2) === 4800 && cashAfterPur2 === cashAfterPur1,
      'Partial Bank Purchase credits Bank Account -₹4,800 without touching Cash'
    );

    // =========================================================================
    // 5. ACCOUNTING FAILURE ATOMIC ROLLBACK, IDEMPOTENT RETRY & CROSS-TENANT
    // =========================================================================
    console.log('\n5. Failure Rollback, Idempotent Retry, Trial Balance & Cross-Tenant Isolation');
    const fakeBankId = new mongoose.Types.ObjectId();
    const batchBeforeFail = await InventoryBatch.findById(batch._id).lean();

    const failInvRes = await api('POST', '/invoices', {
      token: distToken,
      body: {
        partyId: String(customer._id),
        paidAmount: 1180,
        paymentMode: 'UPI',
        bankAccountId: String(fakeBankId),
        items: [
          {
            productId: String(product._id),
            packSize: '20L',
            batchId: String(batch._id),
            quantity: 1,
            unitPrice: 1000,
            gstRate: 18
          }
        ]
      }
    });
    const batchAfterFail = await InventoryBatch.findById(batch._id).lean();
    assert(
      failInvRes.status === 400 && batchAfterFail.availableQuantity === batchBeforeFail.availableQuantity,
      'Invalid BankAccount on UPI Invoice returns HTTP 400 & atomically rolls back stock (no Cash fallback)'
    );

    const failPurBatchName = `P292-FAIL-${String(ts).slice(-4)}`;
    const failPurRes = await api('POST', '/purchases', {
      token: distToken,
      body: {
        supplierId: String(supplier._id),
        paidAmount: 500,
        paymentMode: 'BANK_TRANSFER',
        bankAccountId: String(fakeBankId),
        items: [
          {
            productId: String(product._id),
            packSize: '20L',
            batchNumber: failPurBatchName,
            quantity: 3,
            unitPrice: 1000,
            gstRate: 18
          }
        ]
      }
    });
    const orphanBatch = await InventoryBatch.findOne({ sellerId: distSellerId, batchNumber: failPurBatchName });
    assert(
      failPurRes.status === 400 && !orphanBatch,
      'Invalid BankAccount on Bank Purchase returns HTTP 400 & atomically rolls back (no orphan batch/purchase)'
    );

    const failPayRes = await api('POST', '/payments', {
      token: distToken,
      body: {
        partyId: String(customer._id),
        paymentType: 'RECEIPT',
        amount: 500,
        paymentMode: 'UPI',
        bankAccountId: String(fakeBankId)
      }
    });
    assert(failPayRes.status === 400, 'Invalid BankAccount on UPI Payment returns HTTP 400 & rolls back cleanly');

    // Idempotent retry verification: re-calling autoPost* does NOT create duplicate vouchers
    const vCountBeforeRetry = await Voucher.countDocuments({ sellerId: distSellerId });
    await autoPostInvoiceVoucher(await Invoice.findById(inv2._id));
    await autoPostPurchaseVoucher(await Purchase.findById(pur2._id));
    const vCountAfterRetry = await Voucher.countDocuments({ sellerId: distSellerId });
    assert(
      vCountBeforeRetry === vCountAfterRetry,
      'Idempotent voucher retry creates ZERO duplicate vouchers'
    );

    // Duplicate Payment clientRequestId
    const payKey = `p292-pay-${ts}`;
    const payOk = await api('POST', '/payments', {
      token: distToken,
      body: {
        partyId: String(customer._id),
        paymentType: 'RECEIPT',
        amount: 540,
        paymentMode: 'UPI',
        bankAccountId: String(bankAcc._id),
        clientRequestId: payKey
      }
    });
    assert(payOk.status === 201, 'Payment receipt with explicit BankAccount created (HTTP 201)');
    if (payOk.data?.data?._id) cleanup.paymentIds.push(payOk.data.data._id);

    const payDup = await api('POST', '/payments', {
      token: distToken,
      body: {
        partyId: String(customer._id),
        paymentType: 'RECEIPT',
        amount: 540,
        paymentMode: 'UPI',
        clientRequestId: payKey
      }
    });
    assert(payDup.status === 409, 'Duplicate payment clientRequestId rejected (HTTP 409)');

    // Cross-tenant isolation: Dealer cannot use Distributor's BankAccount
    const dealerCrossBank = await api('POST', '/payments', {
      token: dealerToken,
      body: {
        partyId: String(customer._id),
        paymentType: 'RECEIPT',
        amount: 100,
        paymentMode: 'UPI',
        bankAccountId: String(bankAcc._id)
      }
    });
    assert(
      dealerCrossBank.status === 404 || dealerCrossBank.status === 400,
      `Cross-tenant Dealer blocked from using Distributor Party/BankAccount (HTTP ${dealerCrossBank.status})`
    );

    // Trial Balance equality check (incremental delta MUST be ₹0.00!)
    const afterDistTb = await getTb(distToken);
    const afterDealerTb = await getTb(dealerToken);
    assert(
      Math.abs(afterDistTb.diff - baseDistTb.diff) < 0.01,
      `Distributor Trial Balance incremental DR-CR delta is ₹0.00 (baseline ₹${baseDistTb.diff}, now ₹${afterDistTb.diff})`
    );
    assert(
      Math.abs(afterDealerTb.diff - baseDealerTb.diff) < 0.01 && afterDealerTb.diff === 0,
      `Dealer Trial Balance remains strictly balanced (DR=₹${afterDealerTb.dr}, CR=₹${afterDealerTb.cr}, Offset=₹${afterDealerTb.diff})`
    );
  } finally {
    console.log('\nCleaning up temporary Part 2.9.2 verification records...');
    const voucherIds = [];
    if (cleanup.invoiceIds.length) {
      const ivs = await Voucher.find({
        'sourceEntity.entityType': 'Invoice',
        'sourceEntity.entityId': { $in: cleanup.invoiceIds }
      }).lean();
      ivs.forEach((v) => voucherIds.push(v._id));
      await Invoice.deleteMany({ _id: { $in: cleanup.invoiceIds } });
    }
    if (cleanup.purchaseIds.length) {
      const pvs = await Voucher.find({
        'sourceEntity.entityType': { $in: ['Purchase', 'PurchasePayment'] },
        'sourceEntity.entityId': { $in: cleanup.purchaseIds }
      }).lean();
      pvs.forEach((v) => voucherIds.push(v._id));
      await Purchase.deleteMany({ _id: { $in: cleanup.purchaseIds } });
    }
    if (cleanup.paymentIds.length) {
      const payvs = await Voucher.find({
        'sourceEntity.entityType': 'Payment',
        'sourceEntity.entityId': { $in: cleanup.paymentIds }
      }).lean();
      payvs.forEach((v) => voucherIds.push(v._id));
      await Payment.deleteMany({ _id: { $in: cleanup.paymentIds } });
    }
    if (voucherIds.length) {
      await VoucherEntry.deleteMany({ voucherId: { $in: voucherIds } });
      await Voucher.deleteMany({ _id: { $in: voucherIds } });
    }
    if (cleanup.batchIds.length) {
      await StockMovement.deleteMany({ batchId: { $in: cleanup.batchIds } });
      await InventoryBatch.deleteMany({ _id: { $in: cleanup.batchIds } });
    }
    if (cleanup.productIds.length) await Product.deleteMany({ _id: { $in: cleanup.productIds } });
    if (cleanup.partyIds.length) {
      await PartyLedger.deleteMany({ partyId: { $in: cleanup.partyIds } });
      await AccountLedger.deleteMany({ partyId: { $in: cleanup.partyIds } });
      await Party.deleteMany({ _id: { $in: cleanup.partyIds } });
    }
    if (cleanup.bankAccountIds.length) await BankAccount.deleteMany({ _id: { $in: cleanup.bankAccountIds } });
    if (cleanup.bankLedgerIds.length) await AccountLedger.deleteMany({ _id: { $in: cleanup.bankLedgerIds } });
    await AuditLog.deleteMany({
      entityId: {
        $in: [
          ...cleanup.invoiceIds.map(String),
          ...cleanup.purchaseIds.map(String),
          ...cleanup.paymentIds.map(String)
        ]
      }
    });
    await recomputeLedgers(Array.from(cleanup.sellerIds));
    await mongoose.disconnect();
  }

  console.log('\n=======================================================================');
  console.log(`  RESULT: ${passed} passed, ${failed} failed`);
  console.log('=======================================================================\n');
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Part 2.9.2 verification crashed:', err);
  process.exit(1);
});
