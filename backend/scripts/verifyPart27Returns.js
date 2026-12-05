import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { User } from '../src/models/User.js';
import { Party } from '../src/models/Party.js';
import { PartyLedger } from '../src/models/PartyLedger.js';
import { Product } from '../src/models/Product.js';
import { InventoryBatch } from '../src/models/InventoryBatch.js';
import { Invoice } from '../src/models/Invoice.js';
import { Purchase } from '../src/models/Purchase.js';
import { SalesReturn } from '../src/models/SalesReturn.js';
import { PurchaseReturn } from '../src/models/PurchaseReturn.js';
import { Voucher } from '../src/models/Voucher.js';
import { VoucherEntry } from '../src/models/VoucherEntry.js';
import { AccountGroup } from '../src/models/AccountGroup.js';
import { AccountLedger } from '../src/models/AccountLedger.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { StockMovement } from '../src/models/StockMovement.js';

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

async function getTbSnapshot(token) {
  const res = await api('GET', '/accounting/trial-balance', { token });
  const dr = Number(res.data?.data?.grandTotalDebit || 0);
  const cr = Number(res.data?.data?.grandTotalCredit || 0);
  return {
    status: res.status,
    dr,
    cr,
    diff: Math.round((dr - cr) * 100) / 100
  };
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
  console.log('\n==============================================================');
  console.log('  PaintERP Part 2.7 — Sales & Purchase Return Verification');
  console.log('==============================================================\n');

  await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/painterp_db');
  await SalesReturn.syncIndexes();
  await PurchaseReturn.syncIndexes();

  const cleanup = {
    partyIds: [],
    productIds: [],
    batchIds: [],
    invoiceIds: [],
    purchaseIds: [],
    salesReturnIds: [],
    purchaseReturnIds: [],
    userIds: [],
    sellerIds: new Set()
  };

  try {
    const distAuth = await login('distributor.test@painterp.local', 'Test@123456');
    const dealerAuth = await login('dealer.test@painterp.local', 'Test@123456');

    const distToken = distAuth.token;
    const dealerToken = dealerAuth.token;
    const distSellerId = distAuth.seller?._id || distAuth.seller?.id;
    const distStateCode = distAuth.seller?.stateCode || '27';
    const distStateName = distAuth.seller?.stateName || 'Maharashtra';
    cleanup.sellerIds.add(String(distSellerId));

    const baseTb = await getTbSnapshot(distToken);
    console.log(
      `Baseline Distributor Trial Balance: DR=₹${baseTb.dr}, CR=₹${baseTb.cr}, Pre-existing Offset=₹${baseTb.diff}\n`
    );

    const todayIst = getTodayIstIso();

    // Seed temp product + batch + intra-state customer + inter-state customer + supplier
    const product = await Product.create({
      sellerId: distSellerId,
      name: `Part27 Emulsion ${Date.now()}`,
      brand: 'Nature Tree Paints',
      category: 'INTERIOR_EMULSION',
      hsnCode: '3209',
      gstRate: 18,
      packSizes: [{ size: '20L', unit: 'L', mrp: 1200, dealerPrice: 950, retailPrice: 1000 }]
    });
    cleanup.productIds.push(product._id);

    const intraCustomer = await Party.create({
      sellerId: distSellerId,
      name: 'Part27 Intra Customer',
      partyType: 'CUSTOMER',
      phone: '9820002701',
      stateCode: distStateCode,
      stateName: distStateName,
      openingBalance: 0,
      outstandingBalance: 0,
      status: 'ACTIVE'
    });
    cleanup.partyIds.push(intraCustomer._id);

    const interCustomer = await Party.create({
      sellerId: distSellerId,
      name: 'Part27 Inter Customer',
      partyType: 'CUSTOMER',
      phone: '9820002702',
      stateCode: distStateCode === '07' ? '27' : '07',
      stateName: distStateCode === '07' ? 'Maharashtra' : 'Delhi',
      openingBalance: 0,
      outstandingBalance: 0,
      status: 'ACTIVE'
    });
    cleanup.partyIds.push(interCustomer._id);

    const intraSupplier = await Party.create({
      sellerId: distSellerId,
      name: 'Part27 Intra Supplier',
      partyType: 'SUPPLIER',
      phone: '9820002703',
      stateCode: distStateCode,
      stateName: distStateName,
      openingBalance: 0,
      outstandingBalance: 0,
      status: 'ACTIVE'
    });
    cleanup.partyIds.push(intraSupplier._id);

    const interSupplier = await Party.create({
      sellerId: distSellerId,
      name: 'Part27 Inter Supplier',
      partyType: 'SUPPLIER',
      phone: '9820002704',
      stateCode: distStateCode === '07' ? '27' : '07',
      stateName: distStateCode === '07' ? 'Maharashtra' : 'Delhi',
      openingBalance: 0,
      outstandingBalance: 0,
      status: 'ACTIVE'
    });
    cleanup.partyIds.push(interSupplier._id);

    const salesBatch = await InventoryBatch.create({
      sellerId: distSellerId,
      productId: product._id,
      packSize: '20L',
      batchNumber: `P27-SB-${Date.now().toString().slice(-4)}`,
      quantity: 20,
      availableQuantity: 20,
      damagedQuantity: 0,
      unitCost: 800,
      status: 'ACTIVE'
    });
    cleanup.batchIds.push(salesBatch._id);

    // =========================================================================
    // 1. SALES RETURN: PARTIAL, EXCESS REJECTION, DUPLICATE, DAMAGED, FULL IGST
    // =========================================================================
    console.log('1. Sales Return (Partial, Excess Rejection, Duplicate, Damaged, Full IGST)');

    // Create live Intra-State Invoice (5 units @ ₹1,000 + 18% CGST/SGST = ₹5,900, UNPAID)
    const inv1Res = await api('POST', '/invoices', {
      token: distToken,
      body: {
        partyId: String(intraCustomer._id),
        paidAmount: 0,
        paymentMode: 'CREDIT',
        items: [
          {
            productId: String(product._id),
            packSize: '20L',
            batchId: String(salesBatch._id),
            quantity: 5,
            unitPrice: 1000,
            gstRate: 18
          }
        ]
      }
    });
    assert(inv1Res.status === 201, 'Seeded Intra-State Sales Invoice created via live API (HTTP 201)');
    const inv1 = inv1Res.data?.data;
    cleanup.invoiceIds.push(inv1._id);
    const inv1Item = inv1.items[0];

    const batchAfterSale1 = await InventoryBatch.findById(salesBatch._id).lean();
    assert(batchAfterSale1.availableQuantity === 15, 'Batch stock deducted 20 -> 15 on invoice');

    // Check Eligible Invoice endpoint
    const eligInvRes = await api('GET', `/sales/returns/eligible-invoices/${inv1._id}`, {
      token: distToken
    });
    assert(
      eligInvRes.status === 200 &&
        eligInvRes.data?.data?.items?.[0]?.remainingReturnableQuantity === 5,
      'Eligible invoice endpoint reports remainingReturnableQuantity = 5'
    );

    // Partial Sales Return (2 units, SELLABLE, goodsAccepted=true)
    const srKey1 = `p27-sr1-${Date.now()}`;
    const sr1Res = await api('POST', '/sales/returns', {
      token: distToken,
      body: {
        invoiceId: String(inv1._id),
        partyId: String(intraCustomer._id),
        returnDate: todayIst,
        reasonCategory: 'EXCESS_QUANTITY',
        reason: 'Customer ordered 2 extra buckets',
        stockCondition: 'SELLABLE',
        goodsAccepted: true,
        clientRequestId: srKey1,
        items: [{ invoiceItemId: String(inv1Item._id), returnedQuantity: 2 }]
      }
    });
    assert(sr1Res.status === 201, 'Partial Sales Return created (HTTP 201)');
    const sr1 = sr1Res.data?.data?.salesReturn;
    const sr1Entries = sr1Res.data?.data?.voucherEntries || [];
    cleanup.salesReturnIds.push(sr1._id);

    assert(
      sr1.returnType === 'PARTIAL' &&
        sr1.subTotal === 2000 &&
        sr1.cgstAmount === 180 &&
        sr1.sgstAmount === 180 &&
        sr1.igstAmount === 0 &&
        sr1.grandTotal === 2360,
      'Partial Sales Return computes exact intra-state GST (2000 + 180 CGST + 180 SGST = 2360)'
    );
    assert(
      sr1Entries.some((e) => e.entryType === 'DR' && e.ledgerId?.name === 'Sales Account' && e.amount === 2000) &&
        sr1Entries.some((e) => e.entryType === 'DR' && e.ledgerId?.name === 'Output CGST' && e.amount === 180) &&
        sr1Entries.some((e) => e.entryType === 'DR' && e.ledgerId?.name === 'Output SGST' && e.amount === 180) &&
        sr1Entries.some((e) => e.entryType === 'CR' && e.amount === 2360),
      'Credit Note voucher balanced (DR Sales + Output CGST/SGST === CR Customer)'
    );

    const batchAfterSr1 = await InventoryBatch.findById(salesBatch._id).lean();
    assert(
      batchAfterSr1.availableQuantity === 17 && batchAfterSr1.unitCost === 800,
      'Sellable sales return increases batch.availableQuantity 15 -> 17 & preserves unitCost ₹800'
    );

    const custLedgerAfterSr1 = await api('GET', `/ledger/${intraCustomer._id}`, { token: distToken });
    assert(
      custLedgerAfterSr1.data?.data?.summary?.closingBalance === 3540,
      'Customer Party Ledger reconciled (5900 - 2360 = ₹3,540 RECEIVABLE)',
      JSON.stringify(custLedgerAfterSr1.data?.data?.summary)
    );

    const tbAfterSr1 = await getTbSnapshot(distToken);
    assert(
      Math.abs(tbAfterSr1.diff - baseTb.diff) < 0.01,
      `Trial Balance incremental delta after Partial Sales Return is ₹0.00 (baseline ₹${baseTb.diff}, now ₹${tbAfterSr1.diff})`
    );

    // Duplicate submission protection
    const srDupRes = await api('POST', '/sales/returns', {
      token: distToken,
      body: {
        invoiceId: String(inv1._id),
        clientRequestId: srKey1,
        items: [{ invoiceItemId: String(inv1Item._id), returnedQuantity: 1 }]
      }
    });
    assert(srDupRes.status === 409, 'Duplicate Sales Return clientRequestId rejected (HTTP 409)');

    // Excess quantity rejection (2 already returned, 3 remaining -> requesting 4 must fail)
    const srExcessRes = await api('POST', '/sales/returns', {
      token: distToken,
      body: {
        invoiceId: String(inv1._id),
        items: [{ invoiceItemId: String(inv1Item._id), returnedQuantity: 4 }]
      }
    });
    assert(srExcessRes.status === 400, 'Excess Sales Return quantity (2+4 > 5) rejected (HTTP 400)');

    // Damaged return with deferred goods acceptance (goodsAccepted: false -> accept-goods)
    const sr2Res = await api('POST', '/sales/returns', {
      token: distToken,
      body: {
        invoiceId: String(inv1._id),
        returnDate: todayIst,
        reasonCategory: 'DAMAGED',
        reason: 'Leaking paint lid in transit',
        stockCondition: 'DAMAGED',
        goodsAccepted: false,
        items: [{ invoiceItemId: String(inv1Item._id), returnedQuantity: 2 }]
      }
    });
    assert(sr2Res.status === 201, 'Deferred-acceptance Damaged Sales Return created (HTTP 201)');
    const sr2 = sr2Res.data?.data?.salesReturn;
    cleanup.salesReturnIds.push(sr2._id);

    const batchBeforeAccept = await InventoryBatch.findById(salesBatch._id).lean();
    assert(
      batchBeforeAccept.availableQuantity === 17 && batchBeforeAccept.damagedQuantity === 0,
      'Inventory NOT adjusted before physical goods acceptance'
    );

    const acceptRes = await api('POST', `/sales/returns/${sr2._id}/accept-goods`, {
      token: distToken,
      body: { stockCondition: 'DAMAGED' }
    });
    assert(acceptRes.status === 200, 'Physical goods acceptance endpoint succeeds (HTTP 200)');

    const batchAfterAccept = await InventoryBatch.findById(salesBatch._id).lean();
    assert(
      batchAfterAccept.availableQuantity === 17 && batchAfterAccept.damagedQuantity === 2,
      'Damaged return increments batch.damagedQuantity (0 -> 2) without inflating sellable stock (17)'
    );

    // Full Inter-State Sales Return on a PAID invoice -> verifies IGST + Credit Payable (-3540)
    const inv2Res = await api('POST', '/invoices', {
      token: distToken,
      body: {
        partyId: String(interCustomer._id),
        paidAmount: 3540,
        paymentMode: 'UPI',
        items: [
          {
            productId: String(product._id),
            packSize: '20L',
            batchId: String(salesBatch._id),
            quantity: 3,
            unitPrice: 1000,
            gstRate: 18
          }
        ]
      }
    });
    assert(inv2Res.status === 201, 'Seeded Inter-State Paid Sales Invoice created (HTTP 201)');
    const inv2 = inv2Res.data?.data;
    cleanup.invoiceIds.push(inv2._id);

    const srFullRes = await api('POST', '/sales/returns', {
      token: distToken,
      body: {
        invoiceId: String(inv2._id),
        returnDate: todayIst,
        reasonCategory: 'WRONG_PRODUCT',
        reason: 'Wrong shade dispatched',
        stockCondition: 'SELLABLE',
        goodsAccepted: true,
        items: [{ invoiceItemId: String(inv2.items[0]._id), returnedQuantity: 3 }]
      }
    });
    assert(srFullRes.status === 201, 'Full Inter-State Sales Return created (HTTP 201)');
    const srFull = srFullRes.data?.data?.salesReturn;
    cleanup.salesReturnIds.push(srFull._id);
    assert(
      srFull.returnType === 'FULL' &&
        srFull.isInterState === true &&
        srFull.igstAmount === 540 &&
        srFull.cgstAmount === 0 &&
        srFull.sgstAmount === 0 &&
        srFull.grandTotal === 3540,
      'Full Inter-State Sales Return preserves IGST (₹540) and marks returnType=FULL'
    );

    const interCustLedger = await api('GET', `/ledger/${interCustomer._id}`, { token: distToken });
    assert(
      interCustLedger.data?.data?.summary?.closingBalance === -3540 &&
        interCustLedger.data?.data?.summary?.closingBalanceType === 'PAYABLE',
      'Paid customer full return accurately sets closingBalance=-₹3,540 PAYABLE (no zero-clamp bug)',
      JSON.stringify(interCustLedger.data?.data?.summary)
    );

    // Immutability & Controlled Reversal of sr1
    console.log('\n2. Sales Return Immutability & Controlled Reversal');
    const srPut = await api('PUT', `/sales/returns/${sr1._id}`, { token: distToken, body: { reason: 'Hack' } });
    const srDel = await api('DELETE', `/sales/returns/${sr1._id}`, { token: distToken });
    assert(srPut.status === 400 && srDel.status === 400, 'Direct PUT & DELETE on posted Sales Return rejected (HTTP 400)');

    const srRevRes = await api('POST', `/sales/returns/${sr1._id}/reverse`, {
      token: distToken,
      body: { reason: 'Customer decided to keep goods' }
    });
    assert(srRevRes.status === 200 && srRevRes.data?.data?.salesReturn?.status === 'REVERSED', 'Sales Return controlled reversal succeeds (HTTP 200)');

    const srDoubleRev = await api('POST', `/sales/returns/${sr1._id}/reverse`, {
      token: distToken,
      body: { reason: 'Repeat' }
    });
    assert(srDoubleRev.status === 409, 'Double Sales Return reversal rejected (HTTP 409)');

    const tbAfterSrRev = await getTbSnapshot(distToken);
    assert(
      Math.abs(tbAfterSrRev.diff - baseTb.diff) < 0.01,
      `Trial Balance incremental delta after Sales Return reversal is ₹0.00 (baseline ₹${baseTb.diff}, now ₹${tbAfterSrRev.diff})`
    );

    // =========================================================================
    // 3. PURCHASE RETURN: PARTIAL, ELIGIBLE STOCK CAP, FULL IGST & REVERSAL
    // =========================================================================
    console.log('\n3. Purchase Return (Partial, Stock Cap, Batch Valuation, Full IGST, Reversal)');
    const pBatchNum1 = `P27-PB1-${Date.now().toString().slice(-4)}`;
    const pur1Res = await api('POST', '/purchases', {
      token: distToken,
      body: {
        supplierId: String(intraSupplier._id),
        supplierInvoiceNumber: 'SUP-INV-2701',
        paidAmount: 0,
        items: [
          {
            productId: String(product._id),
            packSize: '20L',
            batchNumber: pBatchNum1,
            quantity: 10,
            unitPrice: 700,
            gstRate: 18
          }
        ]
      }
    });
    assert(pur1Res.status === 201, 'Seeded Intra-State Purchase created via live API (HTTP 201)');
    const pur1 = pur1Res.data?.data;
    cleanup.purchaseIds.push(pur1._id);

    const purBatch1 = await InventoryBatch.findOne({
      sellerId: distSellerId,
      productId: product._id,
      batchNumber: pBatchNum1
    });
    cleanup.batchIds.push(purBatch1._id);

    // Simulate 3 units already sold out of 10 -> only 7 remain eligible in batch
    purBatch1.availableQuantity = 7;
    await purBatch1.save();

    const eligPurRes = await api('GET', `/purchases/lifecycle/returns/eligible-purchases/${pur1._id}`, {
      token: distToken
    });
    assert(
      eligPurRes.status === 200 &&
        eligPurRes.data?.data?.items?.[0]?.maxReturnableQuantity === 7,
      'Eligible purchase endpoint caps maxReturnableQuantity to live batchAvailableQuantity (7)'
    );

    // Reject returning 8 units when only 7 available in batch
    const prExcessStock = await api('POST', '/purchases/lifecycle/returns', {
      token: distToken,
      body: {
        purchaseId: String(pur1._id),
        items: [{ purchaseItemId: String(pur1.items[0]._id), quantity: 8 }]
      }
    });
    assert(prExcessStock.status === 400, 'Rejects Purchase Return exceeding eligible batch stock (8 > 7, HTTP 400)');

    // Partial Purchase Return (4 units @ ₹700 + 18% CGST/SGST = ₹3,304)
    const prKey1 = `p27-pr1-${Date.now()}`;
    const pr1Res = await api('POST', '/purchases/lifecycle/returns', {
      token: distToken,
      body: {
        purchaseId: String(pur1._id),
        supplierId: String(intraSupplier._id),
        returnDate: todayIst,
        reasonCategory: 'QUALITY_REJECTION',
        reason: 'Shade mismatch in batch QC',
        clientRequestId: prKey1,
        items: [{ purchaseItemId: String(pur1.items[0]._id), quantity: 4 }]
      }
    });
    assert(pr1Res.status === 201, 'Partial Purchase Return created (HTTP 201)');
    const pr1 = pr1Res.data?.data?.purchaseReturn;
    const pr1Entries = pr1Res.data?.data?.voucherEntries || [];
    cleanup.purchaseReturnIds.push(pr1._id);

    assert(
      pr1.returnType === 'PARTIAL' &&
        pr1.taxableAmount === 2800 &&
        pr1.cgstAmount === 252 &&
        pr1.sgstAmount === 252 &&
        pr1.igstAmount === 0 &&
        pr1.totalAmount === 3304,
      'Partial Purchase Return computes exact intra-state Input GST (2800 + 252 CGST + 252 SGST = 3304)'
    );
    assert(
      pr1Entries.some((e) => e.entryType === 'DR' && e.amount === 3304) &&
        pr1Entries.some((e) => e.entryType === 'CR' && e.ledgerId?.name === 'Purchase Account' && e.amount === 2800) &&
        pr1Entries.some((e) => e.entryType === 'CR' && e.ledgerId?.name === 'Input CGST' && e.amount === 252) &&
        pr1Entries.some((e) => e.entryType === 'CR' && e.ledgerId?.name === 'Input SGST' && e.amount === 252),
      'Debit Note voucher balanced (DR Supplier 3304 === CR Purchase 2800 + Input CGST 252 + Input SGST 252)'
    );

    const purBatchAfterPr1 = await InventoryBatch.findById(purBatch1._id).lean();
    assert(
      purBatchAfterPr1.availableQuantity === 3 && purBatchAfterPr1.unitCost === 700,
      'Purchase return deducts batch.availableQuantity 7 -> 3 & preserves batch unitCost ₹700'
    );

    const supLedgerAfterPr1 = await api('GET', `/ledger/${intraSupplier._id}`, { token: distToken });
    assert(
      supLedgerAfterPr1.data?.data?.summary?.closingBalance === -4956 &&
        supLedgerAfterPr1.data?.data?.summary?.closingBalanceType === 'PAYABLE',
      'Supplier Party Ledger reconciled (-8260 + 3304 = -₹4,956 PAYABLE)',
      JSON.stringify(supLedgerAfterPr1.data?.data?.summary)
    );

    const prDupRes = await api('POST', '/purchases/lifecycle/returns', {
      token: distToken,
      body: {
        purchaseId: String(pur1._id),
        clientRequestId: prKey1,
        items: [{ purchaseItemId: String(pur1.items[0]._id), quantity: 1 }]
      }
    });
    assert(prDupRes.status === 409, 'Duplicate Purchase Return clientRequestId rejected (HTTP 409)');

    // Full Inter-State Purchase Return (2 units @ ₹500 + 18% IGST = ₹1,180 -> batch DEPLETED)
    const pBatchNum2 = `P27-PB2-${Date.now().toString().slice(-4)}`;
    const pur2Res = await api('POST', '/purchases', {
      token: distToken,
      body: {
        supplierId: String(interSupplier._id),
        supplierInvoiceNumber: 'SUP-IGST-2702',
        paidAmount: 0,
        items: [
          {
            productId: String(product._id),
            packSize: '20L',
            batchNumber: pBatchNum2,
            quantity: 2,
            unitPrice: 500,
            gstRate: 18
          }
        ]
      }
    });
    assert(pur2Res.status === 201, 'Seeded Inter-State Purchase created (HTTP 201)');
    const pur2 = pur2Res.data?.data;
    cleanup.purchaseIds.push(pur2._id);

    const purBatch2 = await InventoryBatch.findOne({
      sellerId: distSellerId,
      productId: product._id,
      batchNumber: pBatchNum2
    });
    cleanup.batchIds.push(purBatch2._id);

    const prFullRes = await api('POST', '/purchases/lifecycle/returns', {
      token: distToken,
      body: {
        purchaseId: String(pur2._id),
        returnDate: todayIst,
        reasonCategory: 'DAMAGED',
        reason: 'Damaged shipment rejected in full',
        items: [{ purchaseItemId: String(pur2.items[0]._id), quantity: 2 }]
      }
    });
    assert(prFullRes.status === 201, 'Full Inter-State Purchase Return created (HTTP 201)');
    const prFull = prFullRes.data?.data?.purchaseReturn;
    cleanup.purchaseReturnIds.push(prFull._id);
    assert(
      prFull.returnType === 'FULL' &&
        prFull.isInterState === true &&
        prFull.igstAmount === 180 &&
        prFull.cgstAmount === 0 &&
        prFull.sgstAmount === 0 &&
        prFull.totalAmount === 1180,
      'Full Inter-State Purchase Return reverses Input IGST (₹180) and marks returnType=FULL'
    );

    const purBatch2After = await InventoryBatch.findById(purBatch2._id).lean();
    assert(
      purBatch2After.availableQuantity === 0 && purBatch2After.status === 'DEPLETED',
      'Full purchase return depletes batch cleanly (available=0, status=DEPLETED)'
    );

    const tbAfterPr = await getTbSnapshot(distToken);
    assert(
      Math.abs(tbAfterPr.diff - baseTb.diff) < 0.01,
      `Trial Balance incremental delta after Purchase Returns is ₹0.00 (baseline ₹${baseTb.diff}, now ₹${tbAfterPr.diff})`
    );

    // Immutability & Controlled Reversal of pr1
    const prPut = await api('PUT', `/purchases/lifecycle/returns/${pr1._id}`, { token: distToken, body: { reason: 'Hack' } });
    const prDel = await api('DELETE', `/purchases/lifecycle/returns/${pr1._id}`, { token: distToken });
    assert(prPut.status === 400 && prDel.status === 400, 'Direct PUT & DELETE on posted Purchase Return rejected (HTTP 400)');

    const prRevRes = await api('POST', `/purchases/lifecycle/returns/${pr1._id}/reverse`, {
      token: distToken,
      body: { reason: 'Supplier replaced stock on site' }
    });
    assert(prRevRes.status === 200 && prRevRes.data?.data?.purchaseReturn?.status === 'REVERSED', 'Purchase Return controlled reversal succeeds (HTTP 200)');

    const purBatch1Restored = await InventoryBatch.findById(purBatch1._id).lean();
    assert(purBatch1Restored.availableQuantity === 7, 'Purchase Return reversal restores batch availableQuantity 3 -> 7');

    const supLedgerAfterRev = await api('GET', `/ledger/${intraSupplier._id}`, { token: distToken });
    assert(
      supLedgerAfterRev.data?.data?.summary?.closingBalance === -8260,
      'Supplier Party Ledger restored to -₹8,260 PAYABLE after Purchase Return reversal'
    );

    const tbAfterPrRev = await getTbSnapshot(distToken);
    assert(
      Math.abs(tbAfterPrRev.diff - baseTb.diff) < 0.01,
      `Trial Balance incremental delta after Purchase Return reversal is ₹0.00 (baseline ₹${baseTb.diff}, now ₹${tbAfterPrRev.diff})`
    );

    // =========================================================================
    // 3B. INDEPENDENT DEALER END-TO-END SALES RETURN & PURCHASE RETURN
    // =========================================================================
    console.log('\n3B. Independent Dealer End-to-End Returns (Stock, Shade, GST, Ledger, Trial Balance, Reversal)');
    const dealerSellerId = dealerAuth.seller?._id || dealerAuth.seller?.id;
    const dealerStateCode = dealerAuth.seller?.stateCode || '27';
    const dealerStateName = dealerAuth.seller?.stateName || 'Maharashtra';
    cleanup.sellerIds.add(String(dealerSellerId));

    const dealerBaseTb = await getTbSnapshot(dealerToken);
    console.log(
      `  Baseline Dealer Trial Balance: DR=₹${dealerBaseTb.dr}, CR=₹${dealerBaseTb.cr}, Offset=₹${dealerBaseTb.diff}`
    );

    const dealerProd = await Product.create({
      sellerId: dealerSellerId,
      name: `Part27 Dealer Satin ${Date.now()}`,
      brand: 'Nature Tree Paints',
      category: 'INTERIOR_EMULSION',
      hsnCode: '3209',
      gstRate: 18,
      packSizes: [{ size: '4L', unit: 'L', mrp: 600, dealerPrice: 450, retailPrice: 500 }],
      shades: [{ code: 'NT-104', name: 'Ivory Mist', hex: '#F5F1E6' }]
    });
    cleanup.productIds.push(dealerProd._id);

    const dealerCust = await Party.create({
      sellerId: dealerSellerId,
      name: 'Part27 Retail Painter',
      partyType: 'CUSTOMER',
      phone: '9820002751',
      stateCode: dealerStateCode,
      stateName: dealerStateName,
      openingBalance: 0,
      outstandingBalance: 0,
      status: 'ACTIVE'
    });
    cleanup.partyIds.push(dealerCust._id);

    const dealerSup = await Party.create({
      sellerId: dealerSellerId,
      name: 'Part27 Wholesale Distributor',
      partyType: 'SUPPLIER',
      phone: '9820002752',
      stateCode: dealerStateCode,
      stateName: dealerStateName,
      openingBalance: 0,
      outstandingBalance: 0,
      status: 'ACTIVE'
    });
    cleanup.partyIds.push(dealerSup._id);

    const dealerPurBatchNum = `D27-PB-${Date.now().toString().slice(-4)}`;
    const dPurRes = await api('POST', '/purchases', {
      token: dealerToken,
      body: {
        supplierId: String(dealerSup._id),
        supplierInvoiceNumber: 'DIST-BILL-271',
        paidAmount: 0,
        items: [
          {
            productId: String(dealerProd._id),
            packSize: '4L',
            batchNumber: dealerPurBatchNum,
            quantity: 6,
            unitPrice: 400,
            gstRate: 18
          }
        ]
      }
    });
    assert(dPurRes.status === 201, 'Dealer Purchase created via live API (HTTP 201)');
    const dPur = dPurRes.data?.data;
    cleanup.purchaseIds.push(dPur._id);

    const dBatch = await InventoryBatch.findOne({
      sellerId: dealerSellerId,
      productId: dealerProd._id,
      batchNumber: dealerPurBatchNum
    });
    cleanup.batchIds.push(dBatch._id);

    // Dealer sells 4 cans (with Shade NT-104 Ivory Mist) @ ₹500 + 18% CGST/SGST = ₹2,360
    const dInvRes = await api('POST', '/invoices', {
      token: dealerToken,
      body: {
        partyId: String(dealerCust._id),
        paidAmount: 0,
        paymentMode: 'CREDIT',
        items: [
          {
            productId: String(dealerProd._id),
            packSize: '4L',
            shadeCode: 'NT-104',
            shadeName: 'Ivory Mist',
            batchId: String(dBatch._id),
            quantity: 4,
            unitPrice: 500,
            gstRate: 18
          }
        ]
      }
    });
    assert(dInvRes.status === 201, 'Dealer Sales Invoice with Shade created (HTTP 201)');
    const dInv = dInvRes.data?.data;
    cleanup.invoiceIds.push(dInv._id);

    // Dealer Partial Sales Return (2 cans SELLABLE -> batch 2 -> 4, preserves shade NT-104)
    const dSrRes = await api('POST', '/sales/returns', {
      token: dealerToken,
      body: {
        invoiceId: String(dInv._id),
        returnDate: todayIst,
        reasonCategory: 'EXCESS_QUANTITY',
        reason: 'Painter returned 2 unused 4L cans',
        stockCondition: 'SELLABLE',
        goodsAccepted: true,
        items: [{ invoiceItemId: String(dInv.items[0]._id), returnedQuantity: 2 }]
      }
    });
    assert(dSrRes.status === 201, 'Dealer Partial Sales Return created (HTTP 201)');
    const dSr = dSrRes.data?.data?.salesReturn;
    cleanup.salesReturnIds.push(dSr._id);
    assert(
      dSr.items?.[0]?.shadeCode === 'NT-104' &&
        dSr.items?.[0]?.shadeName === 'Ivory Mist' &&
        dSr.grandTotal === 1180 &&
        dSr.cgstAmount === 90 &&
        dSr.sgstAmount === 90,
      'Dealer Sales Return preserves Shade (NT-104 Ivory Mist) and intra-state GST (₹1,180)'
    );

    const dBatchAfterSr = await InventoryBatch.findById(dBatch._id).lean();
    assert(dBatchAfterSr.availableQuantity === 4, 'Dealer batch stock restored 2 -> 4 after Sales Return');

    const dCustLedger = await api('GET', `/ledger/${dealerCust._id}`, { token: dealerToken });
    assert(
      dCustLedger.data?.data?.summary?.closingBalance === 1180,
      'Dealer Customer Ledger reconciled (2360 - 1180 = ₹1,180 RECEIVABLE)'
    );

    // Dealer Partial Purchase Return (2 cans back to Wholesale Distributor -> batch 4 -> 2)
    const dPrRes = await api('POST', '/purchases/lifecycle/returns', {
      token: dealerToken,
      body: {
        purchaseId: String(dPur._id),
        returnDate: todayIst,
        reasonCategory: 'DEFECTIVE',
        reason: 'Dented tins returned to distributor',
        items: [{ purchaseItemId: String(dPur.items[0]._id), quantity: 2 }]
      }
    });
    assert(dPrRes.status === 201, 'Dealer Partial Purchase Return created (HTTP 201)');
    const dPr = dPrRes.data?.data?.purchaseReturn;
    cleanup.purchaseReturnIds.push(dPr._id);
    assert(
      dPr.totalAmount === 944 && dPr.cgstAmount === 72 && dPr.sgstAmount === 72,
      'Dealer Purchase Return computes exact Debit Note (800 + 72 CGST + 72 SGST = ₹944)'
    );

    const dBatchAfterPr = await InventoryBatch.findById(dBatch._id).lean();
    assert(dBatchAfterPr.availableQuantity === 2, 'Dealer batch stock deducted 4 -> 2 after Purchase Return');

    const dSupLedger = await api('GET', `/ledger/${dealerSup._id}`, { token: dealerToken });
    assert(
      dSupLedger.data?.data?.summary?.closingBalance === -1888,
      'Dealer Supplier Ledger reconciled (-2832 + 944 = -₹1,888 PAYABLE)'
    );

    const dealerTbAfterReturns = await getTbSnapshot(dealerToken);
    assert(
      Math.abs(dealerTbAfterReturns.diff - dealerBaseTb.diff) < 0.01,
      `Dealer Trial Balance incremental delta after Sales & Purchase Returns is ₹0.00 (baseline ₹${dealerBaseTb.diff}, now ₹${dealerTbAfterReturns.diff})`
    );

    // Dealer Reversals
    const dSrRev = await api('POST', `/sales/returns/${dSr._id}/reverse`, {
      token: dealerToken,
      body: { reason: 'Dealer test reversal' }
    });
    const dPrRev = await api('POST', `/purchases/lifecycle/returns/${dPr._id}/reverse`, {
      token: dealerToken,
      body: { reason: 'Dealer purchase return reversal' }
    });
    assert(dSrRev.status === 200 && dPrRev.status === 200, 'Dealer Sales Return & Purchase Return reversals succeed (HTTP 200)');

    const dealerTbAfterRev = await getTbSnapshot(dealerToken);
    assert(
      Math.abs(dealerTbAfterRev.diff - dealerBaseTb.diff) < 0.01,
      `Dealer Trial Balance incremental delta after reversals is ₹0.00 (baseline ₹${dealerBaseTb.diff}, now ₹${dealerTbAfterRev.diff})`
    );

    // Distributor blocked from accessing Dealer returns (reverse direction cross-tenant test)
    const distCrossDealerSr = await api('GET', `/sales/returns/${dSr._id}`, { token: distToken });
    const distCrossDealerPr = await api('GET', `/purchases/lifecycle/returns/${dPr._id}`, { token: distToken });
    assert(
      distCrossDealerSr.status === 404 && distCrossDealerPr.status === 404,
      'Distributor blocked from viewing Dealer Sales & Purchase Returns (HTTP 404)'
    );

    // =========================================================================
    // 4. CROSS-TENANT ISOLATION & STAFF RBAC
    // =========================================================================
    console.log('\n4. Cross-Tenant Isolation & STAFF Permissions');
    const crossSrRead = await api('GET', `/sales/returns/${srFull._id}`, {
      token: dealerToken,
      headers: { 'x-seller-id': String(distSellerId) }
    });
    const crossSrCreate = await api('POST', '/sales/returns', {
      token: dealerToken,
      headers: { 'x-seller-id': String(distSellerId) },
      body: {
        sellerId: String(distSellerId),
        invoiceId: String(inv1._id),
        items: [{ invoiceItemId: String(inv1Item._id), returnedQuantity: 1 }]
      }
    });
    const crossPrRead = await api('GET', `/purchases/lifecycle/returns/${prFull._id}`, {
      token: dealerToken,
      headers: { 'x-seller-id': String(distSellerId) }
    });
    const crossPrCreate = await api('POST', '/purchases/lifecycle/returns', {
      token: dealerToken,
      body: {
        sellerId: String(distSellerId),
        purchaseId: String(pur1._id),
        items: [{ purchaseItemId: String(pur1.items[0]._id), quantity: 1 }]
      }
    });
    assert(crossSrRead.status === 404, 'Dealer blocked from viewing Distributor Sales Return (HTTP 404)');
    assert(crossSrCreate.status === 404, 'Dealer blocked from creating Sales Return on Distributor Invoice (HTTP 404)');
    assert(crossPrRead.status === 404, 'Dealer blocked from viewing Distributor Purchase Return (HTTP 404)');
    assert(crossPrCreate.status === 404, 'Dealer blocked from creating Purchase Return on Distributor Purchase (HTTP 404)');

    const staffEmail = `staff.ret.${Date.now()}@painterp.local`;
    const staffPwd = 'Staff@123456';
    const staffUser = await User.create({
      sellerId: distSellerId,
      name: 'Part27 Restricted Staff',
      email: staffEmail,
      phone: '9000027271',
      passwordHash: staffPwd,
      role: 'STAFF',
      permissions: ['party:view'],
      status: 'ACTIVE',
      isActive: true,
      mustChangePassword: false,
      isTemporaryPassword: false
    });
    cleanup.userIds.push(staffUser._id);

    const staffAuth = await login(staffEmail, staffPwd);
    const stfSrGetDeny = await api('GET', '/sales/returns', { token: staffAuth.token });
    const stfSrPostDeny = await api('POST', '/sales/returns', {
      token: staffAuth.token,
      body: { invoiceId: String(inv1._id), items: [{ invoiceItemId: String(inv1Item._id), returnedQuantity: 1 }] }
    });
    const stfPrGetDeny = await api('GET', '/purchases/lifecycle/returns', { token: staffAuth.token });
    const stfPrPostDeny = await api('POST', '/purchases/lifecycle/returns', {
      token: staffAuth.token,
      body: { purchaseId: String(pur1._id), items: [{ purchaseItemId: String(pur1.items[0]._id), quantity: 1 }] }
    });
    assert(stfSrGetDeny.status === 403 && stfSrPostDeny.status === 403, 'STAFF without billing permissions blocked from Sales Returns (HTTP 403)');
    assert(stfPrGetDeny.status === 403 && stfPrPostDeny.status === 403, 'STAFF without purchase permissions blocked from Purchase Returns (HTTP 403)');

    // Grant view-only permissions -> GET allowed, POST still 403
    staffUser.permissions = ['billing:view', 'purchase:view'];
    await staffUser.save();

    const stfSrGetOk = await api('GET', '/sales/returns', { token: staffAuth.token });
    const stfPrGetOk = await api('GET', '/purchases/lifecycle/returns', { token: staffAuth.token });
    const stfSrPostStillDeny = await api('POST', '/sales/returns', {
      token: staffAuth.token,
      body: { invoiceId: String(inv1._id), items: [{ invoiceItemId: String(inv1Item._id), returnedQuantity: 1 }] }
    });
    assert(stfSrGetOk.status === 200 && stfPrGetOk.status === 200, 'STAFF with billing:view & purchase:view can read Returns (HTTP 200)');
    assert(stfSrPostStillDeny.status === 403, 'View-only STAFF still blocked from creating Sales Return (HTTP 403)');
  } finally {
    console.log('\nCleaning up temporary Part 2.7 verification records...');
    const voucherIdsToDelete = [];

    if (cleanup.salesReturnIds.length) {
      const srs = await SalesReturn.find({ _id: { $in: cleanup.salesReturnIds } }).lean();
      for (const s of srs) {
        if (s.voucherId) voucherIdsToDelete.push(s.voucherId);
        if (s.reversalVoucherId) voucherIdsToDelete.push(s.reversalVoucherId);
      }
      await SalesReturn.deleteMany({ _id: { $in: cleanup.salesReturnIds } });
    }
    if (cleanup.purchaseReturnIds.length) {
      const prs = await PurchaseReturn.find({ _id: { $in: cleanup.purchaseReturnIds } }).lean();
      for (const p of prs) {
        if (p.debitNoteVoucherId) voucherIdsToDelete.push(p.debitNoteVoucherId);
        if (p.reversalVoucherId) voucherIdsToDelete.push(p.reversalVoucherId);
      }
      await PurchaseReturn.deleteMany({ _id: { $in: cleanup.purchaseReturnIds } });
    }
    if (cleanup.invoiceIds.length) {
      const invVch = await Voucher.find({
        'sourceEntity.entityType': 'Invoice',
        'sourceEntity.entityId': { $in: cleanup.invoiceIds }
      }).lean();
      invVch.forEach((v) => voucherIdsToDelete.push(v._id));
      await Invoice.deleteMany({ _id: { $in: cleanup.invoiceIds } });
    }
    if (cleanup.purchaseIds.length) {
      const purVch = await Voucher.find({
        'sourceEntity.entityType': 'Purchase',
        'sourceEntity.entityId': { $in: cleanup.purchaseIds }
      }).lean();
      purVch.forEach((v) => voucherIdsToDelete.push(v._id));
      await Purchase.deleteMany({ _id: { $in: cleanup.purchaseIds } });
    }
    if (voucherIdsToDelete.length) {
      await VoucherEntry.deleteMany({ voucherId: { $in: voucherIdsToDelete } });
      await Voucher.deleteMany({ _id: { $in: voucherIdsToDelete } });
    }
    if (cleanup.batchIds.length) {
      await StockMovement.deleteMany({ batchId: { $in: cleanup.batchIds } });
      await InventoryBatch.deleteMany({ _id: { $in: cleanup.batchIds } });
    }
    if (cleanup.productIds.length) {
      await Product.deleteMany({ _id: { $in: cleanup.productIds } });
    }
    if (cleanup.partyIds.length) {
      await PartyLedger.deleteMany({ partyId: { $in: cleanup.partyIds } });
      await AccountLedger.deleteMany({ partyId: { $in: cleanup.partyIds } });
      await Party.deleteMany({ _id: { $in: cleanup.partyIds } });
    }
    if (cleanup.userIds.length) {
      await User.deleteMany({ _id: { $in: cleanup.userIds } });
    }
    await AuditLog.deleteMany({
      entityId: {
        $in: [
          ...cleanup.salesReturnIds.map(String),
          ...cleanup.purchaseReturnIds.map(String),
          ...cleanup.invoiceIds.map(String),
          ...cleanup.purchaseIds.map(String)
        ]
      }
    });
    await recomputeLedgers(Array.from(cleanup.sellerIds));
    await mongoose.disconnect();
  }

  console.log('\n==============================================================');
  console.log(`  RESULT: ${passed} passed, ${failed} failed`);
  console.log('==============================================================\n');
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Part 2.7 Verification crashed:', err);
  process.exit(1);
});
