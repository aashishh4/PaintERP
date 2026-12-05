import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ENV } from '../src/config/env.js';
import { Seller } from '../src/models/Seller.js';
import { Party } from '../src/models/Party.js';
import { Product } from '../src/models/Product.js';
import { BankAccount } from '../src/models/BankAccount.js';
import { Invoice } from '../src/models/Invoice.js';
import { Purchase } from '../src/models/Purchase.js';
import { Payment } from '../src/models/Payment.js';
import { Voucher } from '../src/models/Voucher.js';
import { VoucherEntry } from '../src/models/VoucherEntry.js';
import { AccountGroup } from '../src/models/AccountGroup.js';
import { AccountLedger } from '../src/models/AccountLedger.js';
import { StockMovement } from '../src/models/StockMovement.js';
import { SalesOrder } from '../src/models/SalesOrder.js';
import { PurchaseOrder } from '../src/models/PurchaseOrder.js';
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

async function sendSignedWebhook(payloadObj, { secret = ENV.MALL_WEBHOOK_SECRET, timestampSec, eventIdHeader } = {}) {
  const rawStr = JSON.stringify(payloadObj);
  const ts = String(timestampSec ?? Math.floor(Date.now() / 1000));
  const sig = computeMallWebhookSignature(secret, ts, rawStr);
  return api('POST', '/integrations/mall/events', {
    rawBody: rawStr,
    headers: {
      'x-mall-source': 'MALL_APP',
      'x-mall-key-id': ENV.MALL_WEBHOOK_KEY_ID || 'mall_dev_k1',
      'x-mall-event-id': eventIdHeader ?? payloadObj.eventId,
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
  console.log('  PaintERP Part 2.9.4 Phase 2 — COMPANY_TO_DEALER Staging & Payment Capture');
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
    PurchaseOrder.syncIndexes()
  ]);

  const cleanup = {
    sellerIds: new Set(),
    sellerMappingIds: [],
    productMappingIds: [],
    eventIds: [],
    externalOrderIds: [],
    salesOrderIds: [],
    purchaseOrderIds: [],
    voucherIds: [],
    productIds: [],
    partyIds: [],
    bankAccountIds: [],
    bankLedgerIds: []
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

    // Ensure Company clearing & customer advances ledgers exist before baseline TB snapshot
    const cfgRes = await api('POST', '/integrations/mall/config/clearing-ledgers', { token: adminToken });
    const clearingLedgerId = cfgRes.data?.data?.paymentClearingLedger?._id;
    const advancesLedgerId = cfgRes.data?.data?.customerAdvancesLedger?._id;
    assert(
      cfgRes.status === 200 &&
        Boolean(clearingLedgerId) &&
        cfgRes.data?.data?.customerAdvancesLedger?.code === 'CUST_ADVANCES' &&
        cfgRes.data?.data?.customerAdvancesLedger?.groupId?.name === 'Current Liabilities',
      'Company Option B1 ledgers configured: Payment Gateway Clearing A/c (Current Assets) & Advance from Customers (Current Liabilities)'
    );

    const tag = String(Date.now()).slice(-6);

    // Create a Company BankAccount to prove PAYMENT_CAPTURED NEVER updates Company Bank balance
    const bankRes = await api('POST', '/banking/accounts', {
      token: adminToken,
      body: {
        accountName: `P294 Company Bank ${tag}`,
        bankName: 'HDFC Bank',
        accountNumber: `502000${tag}`,
        ifscCode: 'HDFC0001234',
        openingBalance: 100000
      }
    });
    const companyBank = bankRes.data?.data;
    if (companyBank?._id) cleanup.bankAccountIds.push(companyBank._id);
    if (companyBank?.ledgerId) cleanup.bankLedgerIds.push(companyBank.ledgerId);
    const baseBankBalance = Number(companyBank?.currentBalance ?? 100000);

    // Baseline snapshots
    const [
      baseInvCount,
      basePurCount,
      basePayCount,
      baseMovCount,
      baseDistVchCount,
      baseDealerVchCount,
      baseCompTb,
      baseDistTb,
      baseDealerTb
    ] = await Promise.all([
      Invoice.countDocuments({}),
      Purchase.countDocuments({}),
      Payment.countDocuments({}),
      StockMovement.countDocuments({}),
      Voucher.countDocuments({ sellerId: distSellerId }),
      Voucher.countDocuments({ sellerId: dealerSellerId }),
      getTrialBalance(adminToken),
      getTrialBalance(distToken),
      getTrialBalance(dealerToken)
    ]);

    const getLedgerBal = async (sellerId, filter) => {
      const l = await AccountLedger.findOne({ sellerId, ...filter }).lean();
      return l ? round2(l.currentBalance || 0) : 0;
    };

    const baseClearingBal = await getLedgerBal(companySellerId, { _id: clearingLedgerId });
    const baseAdvancesBal = await getLedgerBal(companySellerId, { _id: advancesLedgerId });
    const baseSalesBal = await getLedgerBal(companySellerId, { name: 'Sales Account' });
    const baseOutCgstBal = await getLedgerBal(companySellerId, { name: 'Output CGST' });
    const baseOutSgstBal = await getLedgerBal(companySellerId, { name: 'Output SGST' });
    const baseOutIgstBal = await getLedgerBal(companySellerId, { name: 'Output IGST' });
    const baseCashBal = await getLedgerBal(companySellerId, { name: 'Cash' });
    const baseBankLedgerBal = companyBank?.ledgerId
      ? await getLedgerBal(companySellerId, { _id: companyBank.ledgerId })
      : 0;

    console.log(
      `Baseline TB -> Company DR=₹${baseCompTb.dr} CR=₹${baseCompTb.cr} Offset=₹${baseCompTb.diff} | Distributor DR=₹${baseDistTb.dr} CR=₹${baseDistTb.cr} Offset=₹${baseDistTb.diff} | Dealer DR=₹${baseDealerTb.dr} CR=₹${baseDealerTb.cr} Offset=₹${baseDealerTb.diff}\n`
    );

    // Setup verified Seller & Product mappings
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

    const extCompanyId = existingCompMap?.externalId || `NTPL-P2-${tag}`;
    const extDealerId = existingDlrMap?.externalId || `DLR-P2-${tag}`;

    if (!existingCompMap) {
      const m = await api('POST', '/integrations/mall/mappings/sellers', {
        token: adminToken,
        body: {
          externalEntityType: 'COMPANY',
          externalId: extCompanyId,
          sellerId: String(companySellerId),
          settlementBankAccountId: companyBank?._id ? String(companyBank._id) : null
        }
      });
      if (m.data?.data?._id) cleanup.sellerMappingIds.push(m.data.data._id);
    }
    if (!existingDlrMap) {
      const m = await api('POST', '/integrations/mall/mappings/sellers', {
        token: adminToken,
        body: {
          externalEntityType: 'DEALER',
          externalId: extDealerId,
          sellerId: String(dealerSellerId)
        }
      });
      if (m.data?.data?._id) cleanup.sellerMappingIds.push(m.data.data._id);
    }

    // Track pre-existing linked parties so we only clean up newly created ones
    const preCompDealerParty = await Party.findOne({ sellerId: companySellerId, linkedSellerId: dealerSellerId }).lean();
    const preDealerCompParty = await Party.findOne({ sellerId: dealerSellerId, linkedSellerId: companySellerId }).lean();

    const compProd = await Product.create({
      sellerId: companySellerId,
      name: `P294-2 Apex Emulsion ${tag}`,
      brand: 'Nature Tree Paints',
      category: 'EXTERIOR_EMULSION',
      hsnCode: '3209',
      gstRate: 18,
      packSizes: [{ size: '10L', mrp: 2000, retailPrice: 1200, dealerPrice: 1000 }]
    });
    const dealerProd = await Product.create({
      sellerId: dealerSellerId,
      name: `P294-2 Dealer Apex Emulsion ${tag}`,
      brand: 'Nature Tree Paints',
      category: 'EXTERIOR_EMULSION',
      hsnCode: '3209',
      gstRate: 18,
      packSizes: [{ size: '10L', mrp: 2000, retailPrice: 1250, dealerPrice: 1000 }]
    });
    cleanup.productIds.push(compProd._id, dealerProd._id);

    const extProdId = `MALL-PROD-P2-${tag}`;
    const cpm = await api('POST', '/integrations/mall/mappings/products', {
      token: adminToken,
      body: {
        sellerId: String(companySellerId),
        externalProductId: extProdId,
        skuCode: `NT-P2-${tag}`,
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
        skuCode: `NT-P2-${tag}`,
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
    // 1. ORDER_ACCEPTED — STAGING + IDEMPOTENCY + SPOOFING + UNMAPPED CHECKS
    // =========================================================================
    console.log('1. ORDER_ACCEPTED Staging, Duplicate Protection, Spoof Rejection & Unmapped Hold');

    // 1A. Unmapped product / dealer staged safely as NEEDS_MAPPING
    const unmappedEvtId = `evt-p2-unmapped-${tag}`;
    cleanup.eventIds.push(unmappedEvtId);
    const unmappedRes = await sendSignedWebhook({
      schemaVersion: '1.0',
      eventId: unmappedEvtId,
      eventType: 'ORDER_ACCEPTED',
      order: {
        externalOrderId: `MALL-UNMAP-${tag}`,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompanyId },
        buyerDealer: { externalDealerId: extDealerId },
        items: [
          {
            externalLineId: 'L1',
            externalProductId: 'UNMAPPED-SKU-999',
            productName: 'Unknown Product',
            packSize: '10L',
            quantity: 2,
            unitPrice: 1000,
            gstRate: 18
          }
        ]
      }
    });
    const unmappedExtOrd = await ExternalOrder.findOne({ externalOrderId: `MALL-UNMAP-${tag}` }).lean();
    assert(
      unmappedRes.status === 202 &&
        unmappedRes.data?.data?.status === 'NEEDS_MAPPING' &&
        !unmappedExtOrd,
      'Unmapped product event staged cleanly as NEEDS_MAPPING (HTTP 202) with zero partial orders created'
    );

    // 1B. Valid ORDER_ACCEPTED (with spoofed Distributor internal IDs injected!)
    const extOrderId1 = `MALL-ORD-P2A-${tag}`;
    const acceptEvtId1 = `evt-p2-acc1-${tag}`;
    cleanup.eventIds.push(acceptEvtId1);
    cleanup.externalOrderIds.push(extOrderId1);

    const order1Payload = {
      schemaVersion: '1.0',
      eventId: acceptEvtId1,
      eventType: 'ORDER_ACCEPTED',
      eventOccurredAt: new Date().toISOString(),
      // Spoofed internal IDs — MUST be completely ignored!
      sellerId: String(distSellerId),
      companySellerId: String(distSellerId),
      partyId: String(new mongoose.Types.ObjectId()),
      bankAccountId: String(new mongoose.Types.ObjectId()),
      order: {
        externalOrderId: extOrderId1,
        externalOrderNumber: `NT-MALL/26-27/${tag}`,
        channel: 'COMPANY_TO_DEALER',
        orderStatus: 'ACCEPTED',
        sellerCompany: { externalCompanyId: extCompanyId },
        buyerDealer: { externalDealerId: extDealerId },
        items: [
          {
            externalLineId: 'LINE-1',
            externalProductId: extProdId,
            productId: String(new mongoose.Types.ObjectId()), // Spoofed!
            productName: 'Spoofed Name',
            packSize: '10L',
            shadeCode: 'NT-104',
            quantity: 10,
            unitPrice: 1000,
            gstRate: 18
          }
        ],
        totals: { currency: 'INR', taxableTotal: 10000, cgstTotal: 900, sgstTotal: 900, igstTotal: 0, grandTotal: 11800 }
      }
    };

    const acc1Res = await sendSignedWebhook(order1Payload);
    const extOrd1 = await ExternalOrder.findOne({ sourceSystem: 'MALL_APP', externalOrderId: extOrderId1 }).lean();
    const compSo1 = extOrd1?.salesOrderId ? await SalesOrder.findById(extOrd1.salesOrderId).lean() : null;
    const dlrPo1 = extOrd1?.purchaseOrderId ? await PurchaseOrder.findById(extOrd1.purchaseOrderId).lean() : null;
    if (compSo1?._id) cleanup.salesOrderIds.push(compSo1._id);
    if (dlrPo1?._id) cleanup.purchaseOrderIds.push(dlrPo1._id);

    if (!preCompDealerParty && extOrd1?.companyPartyId) cleanup.partyIds.push(extOrd1.companyPartyId);
    if (!preDealerCompParty && extOrd1?.dealerSupplierPartyId) cleanup.partyIds.push(extOrd1.dealerSupplierPartyId);

    assert(
      acc1Res.status === 200 &&
        extOrd1?.status === 'ACCEPTED' &&
        String(extOrd1.companySellerId) === String(companySellerId) &&
        String(extOrd1.dealerSellerId) === String(dealerSellerId),
      'ORDER_ACCEPTED staged ExternalOrder strictly under Company (MANUFACTURER) & Dealer (spoofed IDs ignored)'
    );
    assert(
      compSo1 &&
        String(compSo1.sellerId) === String(companySellerId) &&
        compSo1.status === 'CONFIRMED' &&
        compSo1.externalOrderId === extOrderId1 &&
        String(compSo1.items?.[0]?.productId) === String(compProd._id) &&
        compSo1.grandTotal === 11800,
      `Created 1 Company SalesOrder (${compSo1?.orderNumber}) using verified Company Product ID & ₹11,800 total`
    );
    assert(
      dlrPo1 &&
        String(dlrPo1.sellerId) === String(dealerSellerId) &&
        dlrPo1.status === 'CONFIRMED' &&
        dlrPo1.externalOrderId === extOrderId1 &&
        String(dlrPo1.items?.[0]?.productId) === String(dealerProd._id) &&
        dlrPo1.grandTotal === 11800,
      `Created 1 Dealer PurchaseOrder (${dlrPo1?.poNumber}) using verified Dealer Product ID & ₹11,800 total`
    );

    // 1C. Duplicate ORDER_ACCEPTED (same eventId replay + new eventId for same externalOrderId)
    const acc1Replay = await sendSignedWebhook(order1Payload);
    const acc1NewEvtId = `evt-p2-acc1-dup-${tag}`;
    cleanup.eventIds.push(acc1NewEvtId);
    const acc1NewEvtDup = await sendSignedWebhook({ ...order1Payload, eventId: acc1NewEvtId });

    const [soCountForOrd1, poCountForOrd1, eoCountForOrd1] = await Promise.all([
      SalesOrder.countDocuments({ externalOrderId: extOrderId1 }),
      PurchaseOrder.countDocuments({ externalOrderId: extOrderId1 }),
      ExternalOrder.countDocuments({ externalOrderId: extOrderId1 })
    ]);
    assert(
      acc1Replay.status === 200 &&
        acc1Replay.data?.data?.duplicate === true &&
        acc1NewEvtDup.status === 200 &&
        acc1NewEvtDup.data?.data?.alreadyStaged === true &&
        soCountForOrd1 === 1 &&
        poCountForOrd1 === 1 &&
        eoCountForOrd1 === 1,
      'Duplicate ORDER_ACCEPTED (same eventId & new eventId) creates ZERO duplicate ExternalOrder, SalesOrder, or PurchaseOrder'
    );

    // =========================================================================
    // 2. PAYMENT_CAPTURED — GATEWAY CLEARING + CUSTOMER ADVANCES + BANK UNTOUCHED
    // =========================================================================
    console.log('\n2. PAYMENT_CAPTURED — Pre-Invoice Advance Accounting & Bank Isolation');

    const payEvtId1 = `evt-p2-pay1-${tag}`;
    const gwPayId1 = `pay_rzp_${tag}`;
    cleanup.eventIds.push(payEvtId1);

    const payPayload1 = {
      schemaVersion: '1.0',
      eventId: payEvtId1,
      eventType: 'PAYMENT_CAPTURED',
      eventOccurredAt: new Date().toISOString(),
      order: {
        externalOrderId: extOrderId1,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompanyId },
        buyerDealer: { externalDealerId: extDealerId }
      },
      payment: {
        paymentStatus: 'CAPTURED',
        currency: 'INR',
        paymentMode: 'UPI',
        gatewayProvider: 'RAZORPAY',
        gatewayOrderId: `order_rzp_${tag}`,
        gatewayPaymentId: gwPayId1,
        buyerPaymentRef: `UPI${tag}999`,
        capturedAmount: 11800,
        capturedAt: new Date().toISOString()
      },
      settlement: { settlementStatus: 'PENDING_SETTLEMENT' }
    };

    const pay1Res = await sendSignedWebhook(payPayload1);
    const extOrdAfterPay = await ExternalOrder.findOne({ externalOrderId: extOrderId1 }).lean();
    const clearingVoucherId = extOrdAfterPay?.payment?.clearingVoucherId;
    if (clearingVoucherId) cleanup.voucherIds.push(clearingVoucherId);

    assert(
      pay1Res.status === 200 &&
        extOrdAfterPay?.status === 'PAYMENT_CAPTURED' &&
        extOrdAfterPay?.payment?.paymentStatus === 'CAPTURED' &&
        extOrdAfterPay?.payment?.gatewayPaymentId === gwPayId1 &&
        extOrdAfterPay?.payment?.capturedAmount === 11800 &&
        extOrdAfterPay?.settlement?.settlementStatus === 'PENDING_SETTLEMENT' &&
        Boolean(clearingVoucherId),
      `PAYMENT_CAPTURED stored gateway evidence (${gwPayId1}) & posted Company JOURNAL voucher (${extOrdAfterPay?.payment?.clearingVoucherNumber})`
    );

    // Verify exact double-entry lines: DR Payment Gateway Clearing A/c, CR Advance from Customers
    const vEntries = await VoucherEntry.find({ voucherId: clearingVoucherId }).lean();
    const drEntry = vEntries.find((e) => e.entryType === 'DR');
    const crEntry = vEntries.find((e) => e.entryType === 'CR');
    assert(
      vEntries.length === 2 &&
        String(drEntry?.ledgerId) === String(clearingLedgerId) &&
        round2(drEntry?.amount) === 11800 &&
        String(crEntry?.ledgerId) === String(advancesLedgerId) &&
        round2(crEntry?.amount) === 11800,
      'Pre-invoice capture voucher posts exact DR Payment Gateway Clearing A/c ₹11,800 / CR Advance from Customers ₹11,800'
    );

    // Verify Company BankAccount, Cash, Sales, Output GST, and Dealer Receivable are 100% UNTOUCHED!
    const bankDocAfterPay = companyBank?._id ? await BankAccount.findById(companyBank._id).lean() : null;
    const afterClearingBal = await getLedgerBal(companySellerId, { _id: clearingLedgerId });
    const afterAdvancesBal = await getLedgerBal(companySellerId, { _id: advancesLedgerId });
    const afterSalesBal = await getLedgerBal(companySellerId, { name: 'Sales Account' });
    const afterOutCgstBal = await getLedgerBal(companySellerId, { name: 'Output CGST' });
    const afterOutSgstBal = await getLedgerBal(companySellerId, { name: 'Output SGST' });
    const afterOutIgstBal = await getLedgerBal(companySellerId, { name: 'Output IGST' });
    const afterCashBal = await getLedgerBal(companySellerId, { name: 'Cash' });
    const afterBankLedgerBal = companyBank?.ledgerId
      ? await getLedgerBal(companySellerId, { _id: companyBank.ledgerId })
      : 0;
    const compDealerPartyAfterPay = await Party.findById(extOrdAfterPay.companyPartyId).lean();

    assert(
      round2(afterClearingBal - baseClearingBal) === 11800 &&
        round2(afterAdvancesBal - baseAdvancesBal) === 11800,
      'Payment Gateway Clearing A/c (+₹11,800 DR) & Advance from Customers (+₹11,800 CR) balances updated cleanly'
    );
    assert(
      Number(bankDocAfterPay?.currentBalance ?? baseBankBalance) === baseBankBalance &&
        afterBankLedgerBal === baseBankLedgerBal &&
        afterCashBal === baseCashBal,
      'Company BankAccount.currentBalance, Bank ledger, and Cash ledger remain 100% UNTOUCHED at payment capture'
    );
    assert(
      afterSalesBal === baseSalesBal &&
        afterOutCgstBal === baseOutCgstBal &&
        afterOutSgstBal === baseOutSgstBal &&
        afterOutIgstBal === baseOutIgstBal &&
        round2(compDealerPartyAfterPay?.outstandingBalance || 0) === round2(preCompDealerParty?.outstandingBalance || 0),
      'Sales Revenue, Output CGST/SGST/IGST, and normal Dealer Receivable remain 100% UNTOUCHED before invoice'
    );

    // Duplicate PAYMENT_CAPTURED (same eventId, new eventId with same gatewayPaymentId, new eventId with different gatewayPaymentId)
    const payReplay = await sendSignedWebhook(payPayload1);
    const paySameGwEvt = `evt-p2-pay1-samegw-${tag}`;
    const payDiffGwEvt = `evt-p2-pay1-diffgw-${tag}`;
    cleanup.eventIds.push(paySameGwEvt, payDiffGwEvt);

    const paySameGwRes = await sendSignedWebhook({ ...payPayload1, eventId: paySameGwEvt });
    const payDiffGwRes = await sendSignedWebhook({
      ...payPayload1,
      eventId: payDiffGwEvt,
      payment: { ...payPayload1.payment, gatewayPaymentId: `pay_rzp_dup_${tag}` }
    });
    const capVoucherCount = await Voucher.countDocuments({
      sellerId: companySellerId,
      'sourceEntity.entityType': 'MallPaymentCapture',
      'sourceEntity.entityId': extOrdAfterPay._id
    });

    assert(
      payReplay.status === 200 &&
        payReplay.data?.data?.duplicate === true &&
        paySameGwRes.status === 200 &&
        paySameGwRes.data?.data?.alreadyCaptured === true &&
        payDiffGwRes.status === 409 &&
        capVoucherCount === 1,
      'Duplicate payment events (replay, same gateway ID, conflicting second gateway ID) create ZERO duplicate vouchers (409 on conflict)'
    );

    // =========================================================================
    // 3. CROSS-TENANT ORDER ACCESS ISOLATION
    // =========================================================================
    console.log('\n3. Tenant Isolation on Company & Dealer Mall Order Views');

    const compOrdersRes = await api('GET', `/integrations/mall/company/orders/${extOrderId1}`, { token: adminToken });
    const dealerOrdersRes = await api('GET', `/integrations/mall/dealer/orders/${extOrderId1}`, { token: dealerToken });
    const dealerBlockedComp = await api('GET', '/integrations/mall/company/orders', { token: dealerToken });
    const distBlockedComp = await api('GET', '/integrations/mall/company/orders', { token: distToken });
    const distBlockedDealer = await api('GET', '/integrations/mall/dealer/orders', { token: distToken });

    assert(
      compOrdersRes.status === 200 &&
        dealerOrdersRes.status === 200 &&
        dealerOrdersRes.data?.data?.payment?.clearingVoucherId === undefined,
      'Company & Dealer each see their own scoped Mall order; Dealer view strips Company-internal clearingVoucherId'
    );
    assert(
      dealerBlockedComp.status === 403 &&
        distBlockedComp.status === 403 &&
        distBlockedDealer.status === 403,
      'Dealer blocked from Company orders (403); Distributor blocked from BOTH Company & Dealer Mall orders (403)'
    );

    // =========================================================================
    // 4. ORDER_CANCELLED — PRESERVES EVIDENCE & MARKS PENDING_REFUND
    // =========================================================================
    console.log('\n4. ORDER_CANCELLED — Preserves Evidence & Marks Refund Pending (No Auto-Refund)');

    const cancelEvtId1 = `evt-p2-cancel1-${tag}`;
    cleanup.eventIds.push(cancelEvtId1);

    const cancel1Res = await sendSignedWebhook({
      schemaVersion: '1.0',
      eventId: cancelEvtId1,
      eventType: 'ORDER_CANCELLED',
      order: {
        externalOrderId: extOrderId1,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompanyId },
        buyerDealer: { externalDealerId: extDealerId }
      },
      cancellation: { reason: 'Dealer requested cancellation before dispatch' }
    });

    const [extOrdAfterCancel, compSoAfterCancel, dlrPoAfterCancel, voucherStillExists, evtCountAfterCancel] =
      await Promise.all([
        ExternalOrder.findOne({ externalOrderId: extOrderId1 }).lean(),
        SalesOrder.findById(compSo1._id).lean(),
        PurchaseOrder.findById(dlrPo1._id).lean(),
        Voucher.findById(clearingVoucherId).lean(),
        IntegrationEventLog.countDocuments({ sourceSystem: 'MALL_APP', externalOrderId: extOrderId1 })
      ]);

    assert(
      cancel1Res.status === 200 &&
        extOrdAfterCancel?.status === 'CANCELLED' &&
        compSoAfterCancel?.status === 'CANCELLED' &&
        dlrPoAfterCancel?.status === 'CANCELLED',
      'ORDER_CANCELLED marks ExternalOrder, Company SalesOrder & Dealer PurchaseOrder CANCELLED without deleting records'
    );
    assert(
      extOrdAfterCancel?.payment?.paymentStatus === 'CAPTURED' &&
        extOrdAfterCancel?.cancellation?.refundStatus === 'PENDING_REFUND' &&
        Boolean(voucherStillExists) &&
        evtCountAfterCancel >= 4,
      'Captured payment is NOT marked REFUNDED without verified refund; capture evidence, clearing voucher & event history preserved (refundStatus=PENDING_REFUND)'
    );

    // Also verify cancelling an unpaid order sets refundStatus=NONE & rejects later PAYMENT_CAPTURED
    const extOrderId2 = `MALL-ORD-P2B-${tag}`;
    const accEvtId2 = `evt-p2-acc2-${tag}`;
    const cancelEvtId2 = `evt-p2-cancel2-${tag}`;
    const latePayEvtId2 = `evt-p2-latepay2-${tag}`;
    cleanup.externalOrderIds.push(extOrderId2);
    cleanup.eventIds.push(accEvtId2, cancelEvtId2, latePayEvtId2);

    const acc2Res = await sendSignedWebhook({
      ...order1Payload,
      eventId: accEvtId2,
      order: { ...order1Payload.order, externalOrderId: extOrderId2, externalOrderNumber: `NT-MALL-B/${tag}` }
    });
    if (acc2Res.data?.data?.salesOrderId) cleanup.salesOrderIds.push(acc2Res.data.data.salesOrderId);
    if (acc2Res.data?.data?.purchaseOrderId) cleanup.purchaseOrderIds.push(acc2Res.data.data.purchaseOrderId);

    const cancel2Res = await sendSignedWebhook({
      schemaVersion: '1.0',
      eventId: cancelEvtId2,
      eventType: 'ORDER_CANCELLED',
      order: {
        externalOrderId: extOrderId2,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompanyId },
        buyerDealer: { externalDealerId: extDealerId }
      },
      cancellation: { reason: 'Unpaid order cancelled' }
    });
    const latePayRes = await sendSignedWebhook({
      ...payPayload1,
      eventId: latePayEvtId2,
      order: { ...payPayload1.order, externalOrderId: extOrderId2 },
      payment: { ...payPayload1.payment, gatewayPaymentId: `pay_late_${tag}` }
    });
    assert(
      cancel2Res.status === 200 &&
        cancel2Res.data?.data?.refundStatus === 'NONE' &&
        latePayRes.status === 409,
      'Unpaid cancelled order gets refundStatus=NONE; subsequent PAYMENT_CAPTURED on CANCELLED order blocked (HTTP 409)'
    );

    // =========================================================================
    // 5. STRICT PHASE 2 BOUNDARIES, DISTRIBUTOR ISOLATION & TRIAL BALANCE
    // =========================================================================
    console.log('\n5. Phase 2 Scope Boundaries, Distributor Isolation & Trial Balance');

    const [
      afterInvCount,
      afterPurCount,
      afterPayCount,
      afterMovCount,
      afterDistVchCount,
      afterDealerVchCount,
      afterCompTb,
      afterDistTb,
      afterDealerTb
    ] = await Promise.all([
      Invoice.countDocuments({}),
      Purchase.countDocuments({}),
      Payment.countDocuments({}),
      StockMovement.countDocuments({}),
      Voucher.countDocuments({ sellerId: distSellerId }),
      Voucher.countDocuments({ sellerId: dealerSellerId }),
      getTrialBalance(adminToken),
      getTrialBalance(distToken),
      getTrialBalance(dealerToken)
    ]);

    assert(
      afterInvCount === baseInvCount &&
        afterPurCount === basePurCount &&
        afterPayCount === basePayCount &&
        afterMovCount === baseMovCount,
      'Phase 2 created ZERO Invoices, Purchases, Payments, or StockMovements'
    );
    assert(
      afterDistVchCount === baseDistVchCount &&
        afterDealerVchCount === baseDealerVchCount,
      'ZERO vouchers created in Distributor or Dealer tenants (Dealer payment accounting never assumed from webhook)'
    );
    assert(
      Math.abs(afterCompTb.diff - baseCompTb.diff) < 0.01,
      `Company Trial Balance balanced (DR=₹${afterCompTb.dr}, CR=₹${afterCompTb.cr}, incremental delta=₹${round2(afterCompTb.diff - baseCompTb.diff)})`
    );
    assert(
      afterDistTb.dr === baseDistTb.dr &&
        afterDistTb.cr === baseDistTb.cr &&
        Math.abs(afterDistTb.diff - baseDistTb.diff) < 0.01,
      `Distributor Trial Balance 100% untouched (DR=₹${afterDistTb.dr}, CR=₹${afterDistTb.cr}, legacy offset=₹${afterDistTb.diff})`
    );
    assert(
      afterDealerTb.dr === baseDealerTb.dr &&
        afterDealerTb.cr === baseDealerTb.cr &&
        afterDealerTb.diff === 0,
      `Dealer Trial Balance 100% untouched & balanced (DR=₹${afterDealerTb.dr}, CR=₹${afterDealerTb.cr}, offset=₹${afterDealerTb.diff})`
    );
  } finally {
    console.log('\nCleaning up temporary Part 2.9.4 Phase 2 verification records...');
    if (cleanup.voucherIds.length) {
      await VoucherEntry.deleteMany({ voucherId: { $in: cleanup.voucherIds } });
      await Voucher.deleteMany({ _id: { $in: cleanup.voucherIds } });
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
      await AccountLedger.deleteMany({ partyId: { $in: cleanup.partyIds } });
      await Party.deleteMany({ _id: { $in: cleanup.partyIds } });
    }
    if (cleanup.bankAccountIds.length) {
      await BankAccount.deleteMany({ _id: { $in: cleanup.bankAccountIds } });
    }
    if (cleanup.bankLedgerIds.length) {
      await AccountLedger.deleteMany({ _id: { $in: cleanup.bankLedgerIds } });
    }
    await AuditLog.deleteMany({
      entityId: {
        $in: [
          ...cleanup.salesOrderIds.map(String),
          ...cleanup.purchaseOrderIds.map(String),
          ...cleanup.productMappingIds.map(String),
          ...cleanup.sellerMappingIds.map(String)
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
  console.error('Part 2.9.4 Phase 2 verification crashed:', err);
  process.exit(1);
});
