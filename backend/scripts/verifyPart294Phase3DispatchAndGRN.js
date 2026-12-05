import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ENV } from '../src/config/env.js';
import { Seller } from '../src/models/Seller.js';
import { Party } from '../src/models/Party.js';
import { PartyLedger } from '../src/models/PartyLedger.js';
import { Product } from '../src/models/Product.js';
import { InventoryBatch } from '../src/models/InventoryBatch.js';
import { StockMovement } from '../src/models/StockMovement.js';
import { Invoice } from '../src/models/Invoice.js';
import { Purchase } from '../src/models/Purchase.js';
import { SalesOrder } from '../src/models/SalesOrder.js';
import { PurchaseOrder } from '../src/models/PurchaseOrder.js';
import { Voucher } from '../src/models/Voucher.js';
import { VoucherEntry } from '../src/models/VoucherEntry.js';
import { AccountGroup } from '../src/models/AccountGroup.js';
import { AccountLedger } from '../src/models/AccountLedger.js';
import { ExternalSellerMapping } from '../src/models/ExternalSellerMapping.js';
import { ExternalProductMapping } from '../src/models/ExternalProductMapping.js';
import { IntegrationEventLog } from '../src/models/IntegrationEventLog.js';
import { ExternalOrder } from '../src/models/ExternalOrder.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { computeMallWebhookSignature } from '../src/middleware/mallWebhookMiddleware.js';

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

async function sendSignedWebhook(payloadObj) {
  const rawStr = JSON.stringify(payloadObj);
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = computeMallWebhookSignature(ENV.MALL_WEBHOOK_SECRET, ts, rawStr);
  return api('POST', '/integrations/mall/events', {
    rawBody: rawStr,
    headers: {
      'x-mall-source': 'MALL_APP',
      'x-mall-key-id': ENV.MALL_WEBHOOK_KEY_ID || 'mall_dev_k1',
      'x-mall-event-id': payloadObj.eventId,
      'x-mall-timestamp': ts,
      'x-mall-signature': sig
    }
  });
}

async function recomputeLedgers(sellerIds) {
  for (const sellerId of sellerIds) {
    const groups = await AccountGroup.find({ sellerId }).lean();
    const gMap = new Map(groups.map((g) => [String(g._id), g.nature]));
    const ledgers = await AccountLedger.find({ sellerId });
    for (const l of ledgers) {
      const nature = gMap.get(String(l.groupId)) || 'ASSET';
      const entries = await VoucherEntry.find({ sellerId, ledgerId: l._id }).lean();
      let bal = l.openingBalance || 0;
      if (l.openingBalanceType === 'CR' && ['ASSET', 'EXPENSE'].includes(nature)) bal = -bal;
      if (l.openingBalanceType === 'DR' && ['LIABILITY', 'INCOME', 'EQUITY'].includes(nature)) bal = -bal;
      for (const e of entries) {
        if (['ASSET', 'EXPENSE'].includes(nature)) {
          bal += e.entryType === 'DR' ? e.amount : -e.amount;
        } else {
          bal += e.entryType === 'CR' ? e.amount : -e.amount;
        }
      }
      l.currentBalance = round2(bal);
      await l.save();
    }
  }
}

async function main() {
  console.log('\n===========================================================================');
  console.log('  PaintERP Part 2.9.4 Phase 3 — Company Dispatch-to-Invoice & Dealer GRN');
  console.log('===========================================================================\n');

  await mongoose.connect(
    process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/painterp_db'
  );
  await Promise.all([
    ExternalSellerMapping.syncIndexes(),
    ExternalProductMapping.syncIndexes(),
    IntegrationEventLog.syncIndexes(),
    ExternalOrder.syncIndexes(),
    SalesOrder.syncIndexes(),
    PurchaseOrder.syncIndexes(),
    Invoice.syncIndexes(),
    Purchase.syncIndexes(),
    StockMovement.syncIndexes()
  ]);

  const cleanup = {
    sellerIds: new Set(),
    sellerMappingIds: [],
    productMappingIds: [],
    eventIds: [],
    externalOrderIds: [],
    salesOrderIds: [],
    purchaseOrderIds: [],
    invoiceIds: [],
    purchaseIds: [],
    voucherIds: [],
    batchIds: [],
    productIds: [],
    partyIds: []
  };

  try {
    const adminAuth = await login('admin@painterp.com', 'admin123');
    const distAuth = await login('distributor.test@painterp.local', 'Test@123456');
    const dealerAuth = await login('dealer.test@painterp.local', 'Test@123456');

    const adminToken = adminAuth.token;
    const distToken = distAuth.token;
    const dealerToken = dealerAuth.token;

    const companySeller = await Seller.findOne({ sellerType: 'MANUFACTURER', status: 'ACTIVE' }).lean();
    const companySellerId = companySeller._id;
    const distSellerId = distAuth.seller?._id || distAuth.seller?.id || distAuth.user?.sellerId;
    const dealerSellerId = dealerAuth.seller?._id || dealerAuth.seller?.id || dealerAuth.user?.sellerId;
    cleanup.sellerIds.add(companySellerId);
    cleanup.sellerIds.add(distSellerId);
    cleanup.sellerIds.add(dealerSellerId);

    const cfgRes = await api('POST', '/integrations/mall/config/clearing-ledgers', { token: adminToken });
    const clearingLedgerId = cfgRes.data?.data?.paymentClearingLedger?._id;
    const advancesLedgerId = cfgRes.data?.data?.customerAdvancesLedger?._id;

    const getLedgerBal = async (sellerId, filter) => {
      const l = await AccountLedger.findOne({ sellerId, ...filter }).lean();
      return l ? round2(l.currentBalance || 0) : 0;
    };

    const [
      baseCompTb,
      baseDistTb,
      baseDealerTb,
      baseDistBatches,
      baseDistMovements,
      baseClearingBal,
      baseAdvancesBal
    ] = await Promise.all([
      getTrialBalance(adminToken),
      getTrialBalance(distToken),
      getTrialBalance(dealerToken),
      InventoryBatch.countDocuments({ sellerId: distSellerId }),
      StockMovement.countDocuments({ sellerId: distSellerId }),
      getLedgerBal(companySellerId, { _id: clearingLedgerId }),
      getLedgerBal(companySellerId, { _id: advancesLedgerId })
    ]);

    console.log(
      `Baseline TB -> Company DR=₹${baseCompTb.dr} CR=₹${baseCompTb.cr} Offset=₹${baseCompTb.diff} | Distributor DR=₹${baseDistTb.dr} CR=₹${baseDistTb.cr} Offset=₹${baseDistTb.diff} | Dealer DR=₹${baseDealerTb.dr} CR=₹${baseDealerTb.cr} Offset=₹${baseDealerTb.diff}\n`
    );

    const tag = String(Date.now()).slice(-6);

    // Ensure Seller & Product Mappings
    const existingCompMap = await ExternalSellerMapping.findOne({
      sourceSystem: 'MALL_APP',
      externalEntityType: 'COMPANY',
      sellerId: companySellerId
    }).lean();
    const existingDlrMap = await ExternalSellerMapping.findOne({
      sourceSystem: 'MALL_APP',
      externalEntityType: 'DEALER',
      sellerId: dealerSellerId
    }).lean();

    const extCompanyId = existingCompMap?.externalId || `NTPL-P3-${tag}`;
    const extDealerId = existingDlrMap?.externalId || `DLR-P3-${tag}`;

    if (!existingCompMap) {
      const m = await api('POST', '/integrations/mall/mappings/sellers', {
        token: adminToken,
        body: { externalEntityType: 'COMPANY', externalId: extCompanyId, sellerId: String(companySellerId) }
      });
      if (m.data?.data?._id) cleanup.sellerMappingIds.push(m.data.data._id);
    }
    if (!existingDlrMap) {
      const m = await api('POST', '/integrations/mall/mappings/sellers', {
        token: adminToken,
        body: { externalEntityType: 'DEALER', externalId: extDealerId, sellerId: String(dealerSellerId) }
      });
      if (m.data?.data?._id) cleanup.sellerMappingIds.push(m.data.data._id);
    }

    const preCompDealerParty = await Party.findOne({ sellerId: companySellerId, linkedSellerId: dealerSellerId }).lean();
    const preDealerCompParty = await Party.findOne({ sellerId: dealerSellerId, linkedSellerId: companySellerId }).lean();

    // Create Company & Dealer Products + Company Stock Batch (20 units) + Foreign Distributor Batch
    const compProd = await Product.create({
      sellerId: companySellerId,
      name: `P294-3 Nature Shield ${tag}`,
      brand: 'Nature Tree Paints',
      category: 'EXTERIOR_EMULSION',
      hsnCode: '3209',
      gstRate: 18,
      packSizes: [{ size: '10L', mrp: 2000, retailPrice: 1200, dealerPrice: 1000 }]
    });
    const dealerProd = await Product.create({
      sellerId: dealerSellerId,
      name: `P294-3 Dealer Nature Shield ${tag}`,
      brand: 'Nature Tree Paints',
      category: 'EXTERIOR_EMULSION',
      hsnCode: '3209',
      gstRate: 18,
      packSizes: [{ size: '10L', mrp: 2000, retailPrice: 1250, dealerPrice: 1000 }]
    });
    const distForeignProd = await Product.create({
      sellerId: distSellerId,
      name: `P294-3 Foreign Dist Paint ${tag}`,
      brand: 'Nature Tree Paints',
      category: 'EXTERIOR_EMULSION',
      hsnCode: '3209',
      gstRate: 18,
      packSizes: [{ size: '10L', mrp: 2000, retailPrice: 1200, dealerPrice: 1000 }]
    });
    cleanup.productIds.push(compProd._id, dealerProd._id, distForeignProd._id);

    const compBatch = await InventoryBatch.create({
      sellerId: companySellerId,
      productId: compProd._id,
      packSize: '10L',
      shadeCode: 'NT-104',
      shadeName: 'Ivory Mist',
      batchNumber: `NT-CMP-${tag}`,
      quantity: 20,
      availableQuantity: 20,
      damagedQuantity: 0,
      unitCost: 650,
      status: 'ACTIVE'
    });
    const distForeignBatch = await InventoryBatch.create({
      sellerId: distSellerId,
      productId: distForeignProd._id,
      packSize: '10L',
      batchNumber: `DIST-FOR-${tag}`,
      quantity: 15,
      availableQuantity: 15,
      unitCost: 700,
      status: 'ACTIVE'
    });
    cleanup.batchIds.push(compBatch._id, distForeignBatch._id);

    const extProdId = `MALL-P3-${tag}`;
    const cpm = await api('POST', '/integrations/mall/mappings/products', {
      token: adminToken,
      body: {
        sellerId: String(companySellerId),
        externalProductId: extProdId,
        skuCode: `NT-P3-${tag}`,
        externalPackSize: '10L',
        externalShadeCode: 'NT-104',
        productId: String(compProd._id),
        packSize: '10L',
        shadeCode: 'NT-104',
        shadeName: 'Ivory Mist'
      }
    });
    const dpm = await api('POST', '/integrations/mall/mappings/products', {
      token: adminToken,
      body: {
        sellerId: String(dealerSellerId),
        externalProductId: extProdId,
        skuCode: `NT-P3-${tag}`,
        externalPackSize: '10L',
        externalShadeCode: 'NT-104',
        productId: String(dealerProd._id),
        packSize: '10L',
        shadeCode: 'NT-104',
        shadeName: 'Ivory Mist'
      }
    });
    if (cpm.data?.data?._id) cleanup.productMappingIds.push(cpm.data.data._id);
    if (dpm.data?.data?._id) cleanup.productMappingIds.push(dpm.data.data._id);

    // =========================================================================
    // SCENARIO 1: FULL ADVANCE ORDER -> COMPANY DISPATCH -> DEALER GRN (DAMAGE + SHORTAGE)
    // =========================================================================
    console.log('1. Full Advance Order: Dispatch-to-Invoice & Dealer GRN (Sellable + Damaged Split)');

    const ord1 = `MALL-P3-FULL-${tag}`;
    const acc1Evt = `evt-p3-acc1-${tag}`;
    const pay1Evt = `evt-p3-pay1-${tag}`;
    cleanup.externalOrderIds.push(ord1);
    cleanup.eventIds.push(acc1Evt, pay1Evt);

    const acc1Res = await sendSignedWebhook({
      schemaVersion: '1.0',
      eventId: acc1Evt,
      eventType: 'ORDER_ACCEPTED',
      order: {
        externalOrderId: ord1,
        externalOrderNumber: `NT-MALL/P3F/${tag}`,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompanyId },
        buyerDealer: { externalDealerId: extDealerId },
        items: [
          {
            externalLineId: 'L1',
            externalProductId: extProdId,
            productName: compProd.name,
            packSize: '10L',
            shadeCode: 'NT-104',
            quantity: 10,
            unitPrice: 1000,
            gstRate: 18
          }
        ],
        totals: { currency: 'INR', taxableTotal: 10000, cgstTotal: 900, sgstTotal: 900, igstTotal: 0, grandTotal: 11800 }
      }
    });
    if (acc1Res.data?.data?.salesOrderId) cleanup.salesOrderIds.push(acc1Res.data.data.salesOrderId);
    if (acc1Res.data?.data?.purchaseOrderId) cleanup.purchaseOrderIds.push(acc1Res.data.data.purchaseOrderId);

    const extOrd1 = await ExternalOrder.findOne({ externalOrderId: ord1 }).lean();
    if (!preCompDealerParty && extOrd1?.companyPartyId) cleanup.partyIds.push(extOrd1.companyPartyId);
    if (!preDealerCompParty && extOrd1?.dealerSupplierPartyId) cleanup.partyIds.push(extOrd1.dealerSupplierPartyId);

    // Full advance capture ₹11,800
    const pay1Res = await sendSignedWebhook({
      schemaVersion: '1.0',
      eventId: pay1Evt,
      eventType: 'PAYMENT_CAPTURED',
      order: {
        externalOrderId: ord1,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompanyId },
        buyerDealer: { externalDealerId: extDealerId }
      },
      payment: {
        paymentStatus: 'CAPTURED',
        currency: 'INR',
        paymentMode: 'UPI',
        gatewayProvider: 'RAZORPAY',
        gatewayPaymentId: `pay_p3_full_${tag}`,
        capturedAmount: 11800
      }
    });
    if (pay1Res.data?.data?.clearingVoucherId) cleanup.voucherIds.push(pay1Res.data.data.clearingVoucherId);

    // 1A. Cross-tenant batch & product rejection on Company dispatch
    const badForeignBatchDisp = await api('POST', `/integrations/mall/company/orders/${ord1}/dispatch`, {
      token: adminToken,
      body: {
        items: [{ externalLineId: 'L1', batchId: String(distForeignBatch._id), dispatchedQuantity: 10 }]
      }
    });
    const badForeignProdDisp = await api('POST', `/integrations/mall/company/orders/${ord1}/dispatch`, {
      token: adminToken,
      body: {
        items: [{ externalLineId: 'L1', productId: String(dealerProd._id), batchId: String(compBatch._id), dispatchedQuantity: 10 }]
      }
    });
    assert(
      badForeignBatchDisp.status === 404 && badForeignProdDisp.status === 400,
      'Cross-tenant batchId (404) and mismatched/cross-tenant productId (400) strictly rejected at dispatch'
    );

    // 1B. Valid Company Dispatch -> creates 1 Company GST Invoice & deducts Company stock 20 -> 10
    const disp1Res = await api('POST', `/integrations/mall/company/orders/${ord1}/dispatch`, {
      token: adminToken,
      body: {
        items: [{ externalLineId: 'L1', batchId: String(compBatch._id), dispatchedQuantity: 10 }]
      }
    });
    const inv1 = disp1Res.data?.data?.invoice;
    if (inv1?._id) cleanup.invoiceIds.push(inv1._id);

    const [compBatchAfterDisp1, saleOutMov1, inv1Entries, advBalAfterDisp1, compPartyAfterDisp1, dealerBatchCountBeforeGrn] =
      await Promise.all([
        InventoryBatch.findById(compBatch._id).lean(),
        StockMovement.find({ sellerId: companySellerId, referenceType: 'INVOICE', referenceId: inv1?._id }).lean(),
        VoucherEntry.find({ voucherId: inv1?.voucherId }).lean(),
        getLedgerBal(companySellerId, { _id: advancesLedgerId }),
        Party.findById(extOrd1.companyPartyId).lean(),
        InventoryBatch.countDocuments({ sellerId: dealerSellerId, productId: dealerProd._id })
      ]);

    assert(
      disp1Res.status === 201 &&
        inv1?.grandTotal === 11800 &&
        inv1?.advanceAdjustedAmount === 11800 &&
        inv1?.dueAmount === 0 &&
        inv1?.paymentStatus === 'PAID',
      `Company dispatch created 1 GST Invoice (${inv1?.invoiceNumber}, ₹11,800, Advance Adjusted=₹11,800, Due=₹0)`
    );
    assert(
      compBatchAfterDisp1.availableQuantity === 10 &&
        saleOutMov1.length === 1 &&
        saleOutMov1[0].movementType === 'SALE_OUT' &&
        saleOutMov1[0].availableQuantityBefore === 20 &&
        saleOutMov1[0].availableQuantityAfter === 10,
      'Company stock deducted 20 -> 10 with exact immutable SALE_OUT StockMovement'
    );

    const drAdvEntry1 = inv1Entries.find((e) => e.entryType === 'DR' && String(e.ledgerId) === String(advancesLedgerId));
    const drSum1 = round2(inv1Entries.filter((e) => e.entryType === 'DR').reduce((s, e) => s + e.amount, 0));
    const crSum1 = round2(inv1Entries.filter((e) => e.entryType === 'CR').reduce((s, e) => s + e.amount, 0));
    const baseCompDealerPartyBal = round2(preCompDealerParty?.outstandingBalance || 0);
    assert(
      drSum1 === 11800 &&
        crSum1 === 11800 &&
        round2(drAdvEntry1?.amount || 0) === 11800 &&
        round2(advBalAfterDisp1 - baseAdvancesBal) === 0 &&
        round2(compPartyAfterDisp1.outstandingBalance) === baseCompDealerPartyBal,
      'Full advance adjusted cleanly against invoice (DR Advance from Customers ₹11,800; Advance nets to ₹0; Dealer Receivable = ₹0)'
    );
    assert(
      dealerBatchCountBeforeGrn === 0,
      'Dealer inventory remains 0 after Company dispatch (never increases before physical GRN)'
    );

    // 1C. Duplicate dispatch (HTTP + Webhook) creates NO duplicate invoice or stock deduction
    const dupDispHttp = await api('POST', `/integrations/mall/company/orders/${ord1}/dispatch`, {
      token: adminToken,
      body: {}
    });
    const dupDispWhEvt = `evt-p3-dupdisp1-${tag}`;
    cleanup.eventIds.push(dupDispWhEvt);
    const dupDispWh = await sendSignedWebhook({
      schemaVersion: '1.0',
      eventId: dupDispWhEvt,
      eventType: 'ORDER_DISPATCHED',
      order: {
        externalOrderId: ord1,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompanyId },
        buyerDealer: { externalDealerId: extDealerId }
      }
    });
    const compBatchAfterDupDisp = await InventoryBatch.findById(compBatch._id).lean();
    assert(
      dupDispHttp.status === 409 &&
        dupDispWh.status === 200 &&
        dupDispWh.data?.data?.alreadyDispatched === true &&
        compBatchAfterDupDisp.availableQuantity === 10,
      'Duplicate dispatch (HTTP 409 & Webhook idempotent) creates ZERO duplicate invoice or stock deduction'
    );

    // 1D. Dealer GRN with shortage & damaged split: 7 sellable + 2 damaged (9 received of 10 dispatched)
    const badGrnCrossProd = await api('POST', `/integrations/mall/dealer/orders/${ord1}/receive-goods`, {
      token: dealerToken,
      body: {
        items: [{ externalLineId: 'L1', productId: String(compProd._id), sellableQuantity: 7, damagedQuantity: 2 }]
      }
    });
    assert(badGrnCrossProd.status === 400, 'Cross-tenant productId rejected on Dealer GRN (HTTP 400)');

    const grn1Res = await api('POST', `/integrations/mall/dealer/orders/${ord1}/receive-goods`, {
      token: dealerToken,
      body: {
        discrepancyNotes: '1 tin short, 2 tins dented in transit',
        items: [{ externalLineId: 'L1', sellableQuantity: 7, damagedQuantity: 2, notes: '2 dented' }]
      }
    });
    const pur1 = grn1Res.data?.data?.purchase;
    if (pur1?._id) cleanup.purchaseIds.push(pur1._id);

    const dealerBatch1 = await InventoryBatch.findOne({
      sellerId: dealerSellerId,
      productId: dealerProd._id,
      batchNumber: compBatch.batchNumber
    }).lean();
    if (dealerBatch1?._id) cleanup.batchIds.push(dealerBatch1._id);

    const [grnMovements1, compBatchAfterGrn1, dealerSupParty1, dealerPurEntries1, dlrPoAfterGrn1] =
      await Promise.all([
        StockMovement.find({ sellerId: dealerSellerId, referenceType: 'PURCHASE', referenceId: pur1?._id }).lean(),
        InventoryBatch.findById(compBatch._id).lean(),
        Party.findById(extOrd1.dealerSupplierPartyId).lean(),
        VoucherEntry.find({ voucherId: pur1?.voucherId }).lean(),
        PurchaseOrder.findById(extOrd1.purchaseOrderId).lean()
      ]);

    const purInMov1 = grnMovements1.find((m) => m.movementType === 'PURCHASE_IN');
    const dmgInMov1 = grnMovements1.find((m) => m.movementType === 'DAMAGE_IN');

    assert(
      grn1Res.status === 201 &&
        pur1?.supplierInvoiceNumber === inv1.invoiceNumber &&
        pur1?.grandTotal === 10620 &&
        dlrPoAfterGrn1?.status === 'PARTIALLY_RECEIVED',
      `Dealer GRN created 1 Purchase (${pur1?.purchaseNumber}, ₹10,620 for 9 received units, Supplier Inv=${inv1.invoiceNumber})`
    );
    assert(
      dealerBatch1?.availableQuantity === 7 &&
        dealerBatch1?.damagedQuantity === 2 &&
        purInMov1?.quantity === 7 &&
        dmgInMov1?.quantity === 2 &&
        compBatchAfterGrn1.availableQuantity === 10,
      'Dealer sellable stock = 7 (PURCHASE_IN), damaged = 2 (DAMAGE_IN, NEVER enters sellable stock); Company stock untouched (10)'
    );

    const baseDealerCompPartyBal = round2(preDealerCompParty?.outstandingBalance || 0);
    const dlrSupLedgerRes1 = await api('GET', `/ledger/${extOrd1.dealerSupplierPartyId}`, { token: dealerToken });
    const dlrSupAcctLedger1 = await AccountLedger.findOne({
      sellerId: dealerSellerId,
      partyId: extOrd1.dealerSupplierPartyId
    }).lean();
    const purDrSum1 = round2(dealerPurEntries1.filter((e) => e.entryType === 'DR').reduce((s, e) => s + e.amount, 0));
    const purCrSum1 = round2(dealerPurEntries1.filter((e) => e.entryType === 'CR').reduce((s, e) => s + e.amount, 0));
    assert(
      purDrSum1 === 10620 &&
        purCrSum1 === 10620 &&
        round2(dealerSupParty1.outstandingBalance) === round2(baseDealerCompPartyBal - 10620) &&
        round2(dlrSupLedgerRes1.data?.data?.summary?.closingBalance) === round2(baseDealerCompPartyBal - 10620) &&
        round2(dlrSupAcctLedger1?.currentBalance || 0) === 10620,
      'Dealer Purchase voucher balanced (₹10620) & Supplier Ledger reconciled 3-way (-₹10,620 PAYABLE)'
    );

    // 1E. Duplicate GRN (HTTP + Webhook) creates NO duplicate purchase or stock increase
    const dupGrnHttp = await api('POST', `/integrations/mall/dealer/orders/${ord1}/receive-goods`, {
      token: dealerToken,
      body: {}
    });
    const dupGrnWhEvt = `evt-p3-dupgrn1-${tag}`;
    cleanup.eventIds.push(dupGrnWhEvt);
    const dupGrnWh = await sendSignedWebhook({
      schemaVersion: '1.0',
      eventId: dupGrnWhEvt,
      eventType: 'GOODS_RECEIVED',
      order: {
        externalOrderId: ord1,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompanyId },
        buyerDealer: { externalDealerId: extDealerId }
      }
    });
    const dealerBatchAfterDupGrn = await InventoryBatch.findById(dealerBatch1._id).lean();
    assert(
      dupGrnHttp.status === 409 &&
        dupGrnWh.status === 200 &&
        dupGrnWh.data?.data?.alreadyReceived === true &&
        dealerBatchAfterDupGrn.availableQuantity === 7 &&
        dealerBatchAfterDupGrn.damagedQuantity === 2,
      'Duplicate GRN (HTTP 409 & Webhook idempotent) creates ZERO duplicate purchase or stock increase'
    );

    // =========================================================================
    // SCENARIO 2: PARTIAL ADVANCE ORDER -> WEBHOOK ORDER_DISPATCHED & GOODS_RECEIVED
    // =========================================================================
    console.log('\n2. Partial Advance Order (₹5,000 of ₹11,800) via Signed Webhooks');

    const ord2 = `MALL-P3-PART-${tag}`;
    const acc2Evt = `evt-p3-acc2-${tag}`;
    const pay2Evt = `evt-p3-pay2-${tag}`;
    const disp2Evt = `evt-p3-disp2-${tag}`;
    const grn2Evt = `evt-p3-grn2-${tag}`;
    cleanup.externalOrderIds.push(ord2);
    cleanup.eventIds.push(acc2Evt, pay2Evt, disp2Evt, grn2Evt);

    const acc2Res = await sendSignedWebhook({
      schemaVersion: '1.0',
      eventId: acc2Evt,
      eventType: 'ORDER_ACCEPTED',
      order: {
        externalOrderId: ord2,
        externalOrderNumber: `NT-MALL/P3P/${tag}`,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompanyId },
        buyerDealer: { externalDealerId: extDealerId },
        items: [
          {
            externalLineId: 'L1',
            externalProductId: extProdId,
            productName: compProd.name,
            packSize: '10L',
            shadeCode: 'NT-104',
            quantity: 10,
            unitPrice: 1000,
            gstRate: 18
          }
        ],
        totals: { currency: 'INR', taxableTotal: 10000, cgstTotal: 900, sgstTotal: 900, igstTotal: 0, grandTotal: 11800 }
      }
    });
    if (acc2Res.data?.data?.salesOrderId) cleanup.salesOrderIds.push(acc2Res.data.data.salesOrderId);
    if (acc2Res.data?.data?.purchaseOrderId) cleanup.purchaseOrderIds.push(acc2Res.data.data.purchaseOrderId);

    const pay2Res = await sendSignedWebhook({
      schemaVersion: '1.0',
      eventId: pay2Evt,
      eventType: 'PAYMENT_CAPTURED',
      order: {
        externalOrderId: ord2,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompanyId },
        buyerDealer: { externalDealerId: extDealerId }
      },
      payment: {
        paymentStatus: 'CAPTURED',
        currency: 'INR',
        paymentMode: 'UPI',
        gatewayProvider: 'RAZORPAY',
        gatewayPaymentId: `pay_p3_part_${tag}`,
        capturedAmount: 5000
      }
    });
    if (pay2Res.data?.data?.clearingVoucherId) cleanup.voucherIds.push(pay2Res.data.data.clearingVoucherId);

    // Webhook ORDER_DISPATCHED (auto-allocates remaining 10 units from Company batch)
    const disp2Res = await sendSignedWebhook({
      schemaVersion: '1.0',
      eventId: disp2Evt,
      eventType: 'ORDER_DISPATCHED',
      order: {
        externalOrderId: ord2,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompanyId },
        buyerDealer: { externalDealerId: extDealerId }
      }
    });
    const inv2Id = disp2Res.data?.data?.companyInvoiceId;
    if (inv2Id) cleanup.invoiceIds.push(inv2Id);
    const inv2 = await Invoice.findById(inv2Id).lean();
    const compPartyAfterDisp2 = await Party.findById(extOrd1.companyPartyId).lean();
    const compPartyAcctLedger2 = await AccountLedger.findOne({
      sellerId: companySellerId,
      partyId: extOrd1.companyPartyId
    }).lean();
    const advBalAfterDisp2 = await getLedgerBal(companySellerId, { _id: advancesLedgerId });

    assert(
      disp2Res.status === 200 &&
        inv2?.advanceAdjustedAmount === 5000 &&
        inv2?.dueAmount === 6800 &&
        inv2?.paymentStatus === 'PARTIAL' &&
        round2(advBalAfterDisp2 - baseAdvancesBal) === 0 &&
        round2(compPartyAfterDisp2.outstandingBalance) === round2(baseCompDealerPartyBal + 6800) &&
        round2(compPartyAcctLedger2?.currentBalance || 0) === 6800,
      'Partial advance ₹5,000 adjusted against ₹11,800 invoice -> Advance nets to ₹0, remaining Dealer Receivable = exact ₹6,800'
    );

    // Webhook GOODS_RECEIVED (full 10 sellable)
    const grn2Res = await sendSignedWebhook({
      schemaVersion: '1.0',
      eventId: grn2Evt,
      eventType: 'GOODS_RECEIVED',
      order: {
        externalOrderId: ord2,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompanyId },
        buyerDealer: { externalDealerId: extDealerId }
      }
    });
    const pur2Id = grn2Res.data?.data?.dealerPurchaseId;
    if (pur2Id) cleanup.purchaseIds.push(pur2Id);
    const dealerBatchAfterGrn2 = await InventoryBatch.findById(dealerBatch1._id).lean();
    assert(
      grn2Res.status === 200 &&
        dealerBatchAfterGrn2.availableQuantity === 17 &&
        dealerBatchAfterGrn2.damagedQuantity === 2,
      'Webhook GOODS_RECEIVED posted Dealer Purchase & increased Dealer sellable stock 7 -> 17 (damaged remains 2)'
    );

    // =========================================================================
    // SCENARIO 3: CANCELLED GUARD, OUT-OF-ORDER PERSISTENCE & ROLE ISOLATION
    // =========================================================================
    console.log('\n3. Cancelled Order Guard, Out-of-Order Persistence & Tenant Isolation');

    const ord3 = `MALL-P3-CANC-${tag}`;
    const acc3Evt = `evt-p3-acc3-${tag}`;
    const canc3Evt = `evt-p3-canc3-${tag}`;
    const oooDispEvt = `evt-p3-ooodisp-${tag}`;
    const oooGrnEvt = `evt-p3-ooogrn-${tag}`;
    cleanup.externalOrderIds.push(ord3);
    cleanup.eventIds.push(acc3Evt, canc3Evt, oooDispEvt, oooGrnEvt);

    const acc3Res = await sendSignedWebhook({
      schemaVersion: '1.0',
      eventId: acc3Evt,
      eventType: 'ORDER_ACCEPTED',
      order: {
        externalOrderId: ord3,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompanyId },
        buyerDealer: { externalDealerId: extDealerId },
        items: [
          {
            externalLineId: 'L1',
            externalProductId: extProdId,
            productName: compProd.name,
            packSize: '10L',
            shadeCode: 'NT-104',
            quantity: 1,
            unitPrice: 1000,
            gstRate: 18
          }
        ]
      }
    });
    if (acc3Res.data?.data?.salesOrderId) cleanup.salesOrderIds.push(acc3Res.data.data.salesOrderId);
    if (acc3Res.data?.data?.purchaseOrderId) cleanup.purchaseOrderIds.push(acc3Res.data.data.purchaseOrderId);

    // Out-of-order GOODS_RECEIVED before dispatch -> persisted as PENDING_PREREQUISITE (HTTP 202), NOT discarded!
    const oooGrnRes = await sendSignedWebhook({
      schemaVersion: '1.0',
      eventId: oooGrnEvt,
      eventType: 'GOODS_RECEIVED',
      order: {
        externalOrderId: ord3,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompanyId },
        buyerDealer: { externalDealerId: extDealerId }
      }
    });
    // Out-of-order ORDER_DISPATCHED for unknown order -> persisted as PENDING_PREREQUISITE (HTTP 202)
    const oooDispRes = await sendSignedWebhook({
      schemaVersion: '1.0',
      eventId: oooDispEvt,
      eventType: 'ORDER_DISPATCHED',
      order: {
        externalOrderId: `MALL-P3-UNKNOWN-${tag}`,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompanyId },
        buyerDealer: { externalDealerId: extDealerId }
      }
    });
    assert(
      oooGrnRes.status === 202 &&
        oooGrnRes.data?.data?.status === 'PENDING_PREREQUISITE' &&
        oooDispRes.status === 202 &&
        oooDispRes.data?.data?.status === 'PENDING_PREREQUISITE',
      'Out-of-order ORDER_DISPATCHED & GOODS_RECEIVED safely persisted as PENDING_PREREQUISITE (HTTP 202) for Phase 4 retry'
    );

    // Cancel ord3 -> verify neither dispatch nor GRN can execute on cancelled order
    await sendSignedWebhook({
      schemaVersion: '1.0',
      eventId: canc3Evt,
      eventType: 'ORDER_CANCELLED',
      order: {
        externalOrderId: ord3,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompanyId },
        buyerDealer: { externalDealerId: extDealerId }
      }
    });
    const dispCancRes = await api('POST', `/integrations/mall/company/orders/${ord3}/dispatch`, {
      token: adminToken,
      body: {}
    });
    const grnCancRes = await api('POST', `/integrations/mall/dealer/orders/${ord3}/receive-goods`, {
      token: dealerToken,
      body: {}
    });
    assert(
      dispCancRes.status === 409 && grnCancRes.status === 409,
      'Cancelled order cannot be dispatched (409) or received via GRN (409)'
    );

    // Cross-role tenant isolation on dispatch & GRN routes
    const distTryDisp = await api('POST', `/integrations/mall/company/orders/${ord1}/dispatch`, { token: distToken, body: {} });
    const distTryGrn = await api('POST', `/integrations/mall/dealer/orders/${ord1}/receive-goods`, { token: distToken, body: {} });
    const dlrTryDisp = await api('POST', `/integrations/mall/company/orders/${ord1}/dispatch`, { token: dealerToken, body: {} });
    const compTryGrn = await api('POST', `/integrations/mall/dealer/orders/${ord1}/receive-goods`, { token: adminToken, body: {} });
    assert(
      distTryDisp.status === 403 &&
        distTryGrn.status === 403 &&
        dlrTryDisp.status === 403 &&
        compTryGrn.status === 403,
      'Strict role isolation: Distributor blocked from dispatch/GRN (403); Dealer blocked from dispatch (403); Company blocked from Dealer GRN (403)'
    );

    // =========================================================================
    // SCENARIO 4: TRIAL BALANCE RECONCILIATION & DISTRIBUTOR ISOLATION
    // =========================================================================
    console.log('\n4. Company, Dealer & Distributor Trial Balance + Inventory Isolation');

    const [afterCompTb, afterDistTb, afterDealerTb, afterDistBatches, afterDistMovements, afterClearingBal] =
      await Promise.all([
        getTrialBalance(adminToken),
        getTrialBalance(distToken),
        getTrialBalance(dealerToken),
        InventoryBatch.countDocuments({ sellerId: distSellerId }),
        StockMovement.countDocuments({ sellerId: distSellerId }),
        getLedgerBal(companySellerId, { _id: clearingLedgerId })
      ]);

    assert(
      Math.abs(afterCompTb.diff - baseCompTb.diff) < 0.01 &&
        round2(afterClearingBal - baseClearingBal) === 16800,
      `Company Trial Balance strictly balanced (DR=₹${afterCompTb.dr}, CR=₹${afterCompTb.cr}, delta=₹0); Payment Gateway Clearing A/c holds exact ₹16,800 (₹11,800 + ₹5,000) awaiting Phase 4 settlement`
    );
    assert(
      Math.abs(afterDealerTb.diff - baseDealerTb.diff) < 0.01 && afterDealerTb.diff === 0,
      `Dealer Trial Balance strictly balanced (DR=₹${afterDealerTb.dr}, CR=₹${afterDealerTb.cr}, offset=₹0)`
    );
    assert(
      afterDistTb.dr === baseDistTb.dr &&
        afterDistTb.cr === baseDistTb.cr &&
        afterDistBatches === baseDistBatches + 1 && // only our 1 seeded distForeignBatch
        afterDistMovements === baseDistMovements,
      `Distributor Trial Balance (DR=₹${afterDistTb.dr}, CR=₹${afterDistTb.cr}, legacy offset=₹${afterDistTb.diff}) and StockMovements (${afterDistMovements}) 100% untouched`
    );
  } finally {
    console.log('\nCleaning up temporary Part 2.9.4 Phase 3 verification records...');
    const voucherIds = [...cleanup.voucherIds];
    if (cleanup.invoiceIds.length) {
      const ivs = await Voucher.find({
        'sourceEntity.entityType': { $in: ['Invoice', 'InvoiceCancellation'] },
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
    if (voucherIds.length) {
      await VoucherEntry.deleteMany({ voucherId: { $in: voucherIds } });
      await Voucher.deleteMany({ _id: { $in: voucherIds } });
    }
    if (cleanup.batchIds.length) {
      await StockMovement.deleteMany({ batchId: { $in: cleanup.batchIds } });
      await InventoryBatch.deleteMany({ _id: { $in: cleanup.batchIds } });
    }
    if (cleanup.salesOrderIds.length) {
      await SalesOrder.deleteMany({ _id: { $in: cleanup.salesOrderIds } });
    }
    if (cleanup.purchaseOrderIds.length) {
      await PurchaseOrder.deleteMany({ _id: { $in: cleanup.purchaseOrderIds } });
    }
    if (cleanup.externalOrderIds.length) {
      const eos = await ExternalOrder.find({ externalOrderId: { $in: cleanup.externalOrderIds } })
        .select('_id')
        .lean();
      await ExternalOrder.deleteMany({ externalOrderId: { $in: cleanup.externalOrderIds } });
      if (eos.length) {
        await AuditLog.deleteMany({ entityId: { $in: eos.map((e) => String(e._id)) } });
      }
    }
    if (cleanup.eventIds.length) {
      const logs = await IntegrationEventLog.find({ eventId: { $in: cleanup.eventIds } })
        .select('_id')
        .lean();
      await IntegrationEventLog.deleteMany({ eventId: { $in: cleanup.eventIds } });
      if (logs.length) {
        await AuditLog.deleteMany({ entityId: { $in: logs.map((l) => String(l._id)) } });
      }
    }
    if (cleanup.productMappingIds.length) {
      await ExternalProductMapping.deleteMany({ _id: { $in: cleanup.productMappingIds } });
    }
    if (cleanup.sellerMappingIds.length) {
      await ExternalSellerMapping.deleteMany({ _id: { $in: cleanup.sellerMappingIds } });
    }
    if (cleanup.productIds.length) {
      await Product.deleteMany({ _id: { $in: cleanup.productIds } });
    }
    if (cleanup.partyIds.length) {
      await PartyLedger.deleteMany({ partyId: { $in: cleanup.partyIds } });
      await AccountLedger.deleteMany({ partyId: { $in: cleanup.partyIds } });
      await Party.deleteMany({ _id: { $in: cleanup.partyIds } });
    } else {
      // Restore pre-existing linked party balances/ledgers created for test invoices/purchases
      const invRefs = [];
      if (cleanup.invoiceIds.length || cleanup.purchaseIds.length) {
        await PartyLedger.deleteMany({
          description: { $regex: `MALL-P3-|P294-3|NT-MALL/P3` }
        });
      }
    }
    await AuditLog.deleteMany({
      entityId: {
        $in: [
          ...cleanup.invoiceIds.map(String),
          ...cleanup.purchaseIds.map(String),
          ...cleanup.salesOrderIds.map(String),
          ...cleanup.purchaseOrderIds.map(String)
        ]
      }
    });
    await recomputeLedgers(Array.from(cleanup.sellerIds));
    await mongoose.disconnect();
  }

  console.log('\n===========================================================================');
  console.log(`  RESULT: ${passed} passed, ${failed} failed`);
  console.log('===========================================================================\n');
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Part 2.9.4 Phase 3 verification crashed:', err);
  process.exit(1);
});
