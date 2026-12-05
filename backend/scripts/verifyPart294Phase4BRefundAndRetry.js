import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ENV } from '../src/config/env.js';
import { Seller } from '../src/models/Seller.js';
import { Party } from '../src/models/Party.js';
import { Product } from '../src/models/Product.js';
import { BankAccount } from '../src/models/BankAccount.js';
import { Voucher } from '../src/models/Voucher.js';
import { VoucherEntry } from '../src/models/VoucherEntry.js';
import { AccountGroup } from '../src/models/AccountGroup.js';
import { AccountLedger } from '../src/models/AccountLedger.js';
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
  console.log('  PaintERP Part 2.9.4 Phase 4B — Payment Refund & Webhook Retry Audit');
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

  let existingCompMap = null;
  let prevSettlementBankId = null;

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
    const dealerSeller = await Seller.findById(dealerSellerId).lean();
    cleanup.sellerIds.add(companySellerId);
    cleanup.sellerIds.add(distSellerId);
    cleanup.sellerIds.add(dealerSellerId);

    const cfgRes = await api('POST', '/integrations/mall/config/clearing-ledgers', { token: adminToken });
    const clearingLedgerId = cfgRes.data?.data?.paymentClearingLedger?._id;
    const advancesLedgerId = cfgRes.data?.data?.customerAdvancesLedger?._id;
    assert(Boolean(clearingLedgerId) && Boolean(advancesLedgerId), 'Company Option B1 ledgers ready');

    const tag = String(Date.now()).slice(-6);

    const bankRes = await api('POST', '/banking/accounts', {
      token: adminToken,
      body: {
        accountName: `Mall Refund Bank ${tag}`,
        bankName: 'HDFC Bank',
        accountNumber: `887766${tag}`,
        ifscCode: 'HDFC0000456',
        openingBalance: 20000,
        openingBalanceType: 'DR'
      }
    });
    const bankAcc = bankRes.data?.data;
    if (bankAcc?._id) cleanup.bankAccountIds.push(bankAcc._id);
    if (bankAcc?.ledgerId) cleanup.bankLedgerIds.push(bankAcc.ledgerId);

    existingCompMap = await ExternalSellerMapping.findOne({
      sourceSystem: 'MALL_APP',
      externalEntityType: 'COMPANY',
      sellerId: companySellerId
    }).lean();
    const existingDlrMap = await ExternalSellerMapping.findOne({
      sourceSystem: 'MALL_APP',
      externalEntityType: 'DEALER',
      sellerId: dealerSellerId
    }).lean();

    const extCompId = existingCompMap?.externalId || `MALL-COMP-4B-${tag}`;
    const extDealerId = existingDlrMap?.externalId || `MALL-DLR-4B-${tag}`;

    if (!existingCompMap) {
      const m = await api('POST', '/integrations/mall/mappings/sellers', {
        token: adminToken,
        body: {
          externalEntityType: 'COMPANY',
          externalId: extCompId,
          sellerId: String(companySellerId),
          externalName: companySeller.businessName,
          settlementBankAccountId: String(bankAcc._id)
        }
      });
      if (m.data?.data?._id) cleanup.sellerMappingIds.push(m.data.data._id);
    } else {
      prevSettlementBankId = existingCompMap.settlementBankAccountId || null;
      await ExternalSellerMapping.updateOne(
        { _id: existingCompMap._id },
        { $set: { settlementBankAccountId: bankAcc._id } }
      );
    }
    if (!existingDlrMap) {
      const m = await api('POST', '/integrations/mall/mappings/sellers', {
        token: adminToken,
        body: {
          externalEntityType: 'DEALER',
          externalId: extDealerId,
          sellerId: String(dealerSellerId),
          externalName: dealerSeller.businessName
        }
      });
      if (m.data?.data?._id) cleanup.sellerMappingIds.push(m.data.data._id);
    }

    const compProd = await Product.create({
      sellerId: companySellerId,
      name: `Phase4B Emulsion ${tag}`,
      brand: 'Nature Tree Paints',
      category: 'INTERIOR_EMULSION',
      finish: 'SATIN',
      hsnCode: '3209',
      gstRate: 18,
      packSizes: [{ size: '20L', mrp: 2800, retailPrice: 2200, dealerPrice: 2000 }]
    });
    const dlrProd = await Product.create({
      sellerId: dealerSellerId,
      name: `Phase4B Emulsion ${tag}`,
      brand: 'Nature Tree Paints',
      category: 'INTERIOR_EMULSION',
      finish: 'SATIN',
      hsnCode: '3209',
      gstRate: 18,
      packSizes: [{ size: '20L', mrp: 2800, retailPrice: 2200, dealerPrice: 2000 }]
    });
    cleanup.productIds.push(compProd._id, dlrProd._id);

    const extProdId = `MALL-PROD-4B-${tag}`;
    const [cpm, dpm] = await Promise.all([
      api('POST', '/integrations/mall/mappings/products', {
        token: adminToken,
        body: {
          sellerId: companySellerId,
          externalProductId: extProdId,
          externalPackSize: '20L',
          productId: compProd._id,
          packSize: '20L'
        }
      }),
      api('POST', '/integrations/mall/mappings/products', {
        token: adminToken,
        body: {
          sellerId: dealerSellerId,
          externalProductId: extProdId,
          externalPackSize: '20L',
          productId: dlrProd._id,
          packSize: '20L'
        }
      })
    ]);
    if (cpm.data?.data?._id) cleanup.productMappingIds.push(cpm.data.data._id);
    if (dpm.data?.data?._id) cleanup.productMappingIds.push(dpm.data.data._id);

    const baseDistTb = await getTrialBalance(distToken);
    const baseDealerTb = await getTrialBalance(dealerToken);
    const baseClearingBal = round2((await AccountLedger.findById(clearingLedgerId).lean())?.currentBalance || 0);
    const baseAdvancesBal = round2((await AccountLedger.findById(advancesLedgerId).lean())?.currentBalance || 0);

    // -----------------------------------------------------------------------
    // 1. Out-of-Order & Non-Cancelled Refund Guards
    // -----------------------------------------------------------------------
    console.log('\n1. Refund Precondition & Out-of-Order Guards');
    const evtOooRef = `evt_ooo_ref_${tag}`;
    cleanup.eventIds.push(evtOooRef);
    const oooRefRes = await sendSignedWebhook({
      eventId: evtOooRef,
      eventType: 'PAYMENT_REFUNDED',
      order: {
        externalOrderId: `MALL-ORD-OOO-REF-${tag}`,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompId },
        buyerDealer: { externalDealerId: extDealerId }
      },
      refund: { gatewayRefundId: `rfnd_ooo_${tag}`, refundAmount: 11800 }
    });
    assert(
      oooRefRes.status === 202 && oooRefRes.data?.data?.status === 'PENDING_PREREQUISITE',
      'Out-of-order PAYMENT_REFUNDED safely staged as PENDING_PREREQUISITE (HTTP 202)'
    );

    // Order 1: Unsettled Cancel + Refund
    const extOrd1 = `MALL-ORD-4B-1-${tag}`;
    cleanup.externalOrderIds.push(extOrd1);
    const evtAcc1 = `evt_4b_acc1_${tag}`;
    const evtCap1 = `evt_4b_cap1_${tag}`;
    cleanup.eventIds.push(evtAcc1, evtCap1);

    await sendSignedWebhook({
      eventId: evtAcc1,
      eventType: 'ORDER_ACCEPTED',
      order: {
        externalOrderId: extOrd1,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompId },
        buyerDealer: { externalDealerId: extDealerId },
        items: [{ externalLineId: 'L1', externalProductId: extProdId, packSize: '20L', quantity: 5, unitPrice: 2000, gstRate: 18 }],
        totals: { currency: 'INR', grandTotal: 11800 }
      }
    });
    const capRes1 = await sendSignedWebhook({
      eventId: evtCap1,
      eventType: 'PAYMENT_CAPTURED',
      order: { externalOrderId: extOrd1, channel: 'COMPANY_TO_DEALER', sellerCompany: { externalCompanyId: extCompId }, buyerDealer: { externalDealerId: extDealerId } },
      payment: { paymentStatus: 'CAPTURED', gatewayProvider: 'RAZORPAY', gatewayPaymentId: `pay_4b_1_${tag}`, capturedAmount: 11800, currency: 'INR', paymentMode: 'UPI' }
    });
    if (capRes1.data?.data?.clearingVoucherId) cleanup.voucherIds.push(capRes1.data.data.clearingVoucherId);
    const ord1Doc = await ExternalOrder.findOne({ externalOrderId: extOrd1 }).lean();
    if (ord1Doc?.salesOrderId) cleanup.salesOrderIds.push(ord1Doc.salesOrderId);
    if (ord1Doc?.purchaseOrderId) cleanup.purchaseOrderIds.push(ord1Doc.purchaseOrderId);
    if (ord1Doc?.companyPartyId) cleanup.partyIds.push(ord1Doc.companyPartyId);
    if (ord1Doc?.dealerSupplierPartyId) cleanup.partyIds.push(ord1Doc.dealerSupplierPartyId);

    const evtPrematureRef = `evt_4b_premature_${tag}`;
    cleanup.eventIds.push(evtPrematureRef);
    const prematureRefRes = await sendSignedWebhook({
      eventId: evtPrematureRef,
      eventType: 'PAYMENT_REFUNDED',
      order: { externalOrderId: extOrd1, channel: 'COMPANY_TO_DEALER', sellerCompany: { externalCompanyId: extCompId }, buyerDealer: { externalDealerId: extDealerId } },
      refund: { gatewayRefundId: `rfnd_pre_${tag}`, refundAmount: 11800 }
    });
    assert(prematureRefRes.status === 409, 'Refund on non-cancelled order rejected (HTTP 409)');

    // -----------------------------------------------------------------------
    // 2. Unsettled Order Cancellation -> PAYMENT_REFUNDED (Clears Gateway Clearing A/c)
    // -----------------------------------------------------------------------
    console.log('\n2. Unsettled Order Refund (DR Advance from Customers / CR Gateway Clearing A/c)');
    const evtCan1 = `evt_4b_can1_${tag}`;
    const evtRef1 = `evt_4b_ref1_${tag}`;
    cleanup.eventIds.push(evtCan1, evtRef1);

    await sendSignedWebhook({
      eventId: evtCan1,
      eventType: 'ORDER_CANCELLED',
      order: { externalOrderId: extOrd1, channel: 'COMPANY_TO_DEALER', sellerCompany: { externalCompanyId: extCompId }, buyerDealer: { externalDealerId: extDealerId } },
      cancellation: { reason: 'Customer cancelled before dispatch' }
    });

    const refPayload1 = {
      eventId: evtRef1,
      eventType: 'PAYMENT_REFUNDED',
      order: { externalOrderId: extOrd1, channel: 'COMPANY_TO_DEALER', sellerCompany: { externalCompanyId: extCompId }, buyerDealer: { externalDealerId: extDealerId } },
      refund: { gatewayRefundId: `rfnd_1_${tag}`, refundAmount: 11800 }
    };
    const refRes1 = await sendSignedWebhook(refPayload1);
    const refVchId1 = refRes1.data?.data?.refundVoucherId;
    if (refVchId1) cleanup.voucherIds.push(refVchId1);

    assert(
      refRes1.status === 200 &&
        refRes1.data?.data?.externalOrderStatus === 'REFUNDED' &&
        refRes1.data?.data?.paymentStatus === 'REFUNDED' &&
        refRes1.data?.data?.refundStatus === 'REFUNDED' &&
        Boolean(refVchId1),
      `Unsettled refund posted (${refRes1.data?.data?.refundVoucherNumber})`
    );

    const refEntries1 = await VoucherEntry.find({ voucherId: refVchId1 }).lean();
    const drAdv1 = refEntries1.find((e) => String(e.ledgerId) === String(advancesLedgerId) && e.entryType === 'DR');
    const crClr1 = refEntries1.find((e) => String(e.ledgerId) === String(clearingLedgerId) && e.entryType === 'CR');
    const afterClearingBal1 = round2((await AccountLedger.findById(clearingLedgerId).lean())?.currentBalance || 0);
    const afterAdvancesBal1 = round2((await AccountLedger.findById(advancesLedgerId).lean())?.currentBalance || 0);

    assert(
      drAdv1?.amount === 11800 &&
        crClr1?.amount === 11800 &&
        afterClearingBal1 === baseClearingBal &&
        afterAdvancesBal1 === baseAdvancesBal,
      'Unsettled refund reverses DR Advance ₹11,800 / CR Clearing A/c ₹11,800 (both net back to baseline)'
    );

    // Duplicate refund protection
    const replayRef1 = await sendSignedWebhook(refPayload1);
    const evtRefDup = `evt_4b_refdup_${tag}`;
    cleanup.eventIds.push(evtRefDup);
    const sameRefRes = await sendSignedWebhook({ ...refPayload1, eventId: evtRefDup });
    const evtRefConflict = `evt_4b_refconf_${tag}`;
    cleanup.eventIds.push(evtRefConflict);
    const conflictRefRes = await sendSignedWebhook({
      ...refPayload1,
      eventId: evtRefConflict,
      refund: { gatewayRefundId: `rfnd_other_${tag}`, refundAmount: 11800 }
    });
    assert(
      replayRef1.status === 200 &&
        replayRef1.data?.data?.duplicate === true &&
        sameRefRes.status === 200 &&
        sameRefRes.data?.data?.alreadyRefunded === true &&
        conflictRefRes.status === 409,
      'Duplicate refund replays idempotent; conflicting refundId blocked (HTTP 409)'
    );

    // -----------------------------------------------------------------------
    // 3. Settled Order Cancellation -> PAYMENT_REFUNDED (Credits Bank Account)
    // -----------------------------------------------------------------------
    console.log('\n3. Settled Order Refund (DR Advance from Customers / CR Company Bank Account)');
    const extOrd2 = `MALL-ORD-4B-2-${tag}`;
    cleanup.externalOrderIds.push(extOrd2);
    const evtAcc2 = `evt_4b_acc2_${tag}`;
    const evtCap2 = `evt_4b_cap2_${tag}`;
    const evtSet2 = `evt_4b_set2_${tag}`;
    const evtCan2 = `evt_4b_can2_${tag}`;
    const evtRef2 = `evt_4b_ref2_${tag}`;
    cleanup.eventIds.push(evtAcc2, evtCap2, evtSet2, evtCan2, evtRef2);

    await sendSignedWebhook({
      eventId: evtAcc2,
      eventType: 'ORDER_ACCEPTED',
      order: {
        externalOrderId: extOrd2,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompId },
        buyerDealer: { externalDealerId: extDealerId },
        items: [{ externalLineId: 'L1', externalProductId: extProdId, packSize: '20L', quantity: 5, unitPrice: 2000, gstRate: 18 }],
        totals: { currency: 'INR', grandTotal: 11800 }
      }
    });
    const capRes2 = await sendSignedWebhook({
      eventId: evtCap2,
      eventType: 'PAYMENT_CAPTURED',
      order: { externalOrderId: extOrd2, channel: 'COMPANY_TO_DEALER', sellerCompany: { externalCompanyId: extCompId }, buyerDealer: { externalDealerId: extDealerId } },
      payment: { paymentStatus: 'CAPTURED', gatewayProvider: 'RAZORPAY', gatewayPaymentId: `pay_4b_2_${tag}`, capturedAmount: 11800, currency: 'INR', paymentMode: 'UPI' }
    });
    if (capRes2.data?.data?.clearingVoucherId) cleanup.voucherIds.push(capRes2.data.data.clearingVoucherId);

    const setRes2 = await sendSignedWebhook({
      eventId: evtSet2,
      eventType: 'SETTLEMENT_COMPLETED',
      order: { externalOrderId: extOrd2, channel: 'COMPANY_TO_DEALER', sellerCompany: { externalCompanyId: extCompId }, buyerDealer: { externalDealerId: extDealerId } },
      settlement: { bankUtr: `UTR-4B-2-${tag}`, grossAmount: 11800, gatewayFee: 200, gatewayGst: 36, netSettledAmount: 11564 }
    });
    if (setRes2.data?.data?.settlementVoucherId) cleanup.voucherIds.push(setRes2.data.data.settlementVoucherId);

    const ord2Doc = await ExternalOrder.findOne({ externalOrderId: extOrd2 }).lean();
    if (ord2Doc?.salesOrderId) cleanup.salesOrderIds.push(ord2Doc.salesOrderId);
    if (ord2Doc?.purchaseOrderId) cleanup.purchaseOrderIds.push(ord2Doc.purchaseOrderId);
    if (ord2Doc?.companyPartyId) cleanup.partyIds.push(ord2Doc.companyPartyId);
    if (ord2Doc?.dealerSupplierPartyId) cleanup.partyIds.push(ord2Doc.dealerSupplierPartyId);

    const bankBalBeforeRefund = round2((await BankAccount.findById(bankAcc._id).lean())?.currentBalance || 0);

    await sendSignedWebhook({
      eventId: evtCan2,
      eventType: 'ORDER_CANCELLED',
      order: { externalOrderId: extOrd2, channel: 'COMPANY_TO_DEALER', sellerCompany: { externalCompanyId: extCompId }, buyerDealer: { externalDealerId: extDealerId } },
      cancellation: { reason: 'Cancelled after bank settlement' }
    });
    const refRes2 = await sendSignedWebhook({
      eventId: evtRef2,
      eventType: 'PAYMENT_REFUNDED',
      order: { externalOrderId: extOrd2, channel: 'COMPANY_TO_DEALER', sellerCompany: { externalCompanyId: extCompId }, buyerDealer: { externalDealerId: extDealerId } },
      refund: { gatewayRefundId: `rfnd_2_${tag}`, refundAmount: 11800 }
    });
    const refVchId2 = refRes2.data?.data?.refundVoucherId;
    if (refVchId2) cleanup.voucherIds.push(refVchId2);

    const refEntries2 = await VoucherEntry.find({ voucherId: refVchId2 }).lean();
    const crBank2 = refEntries2.find((e) => String(e.ledgerId) === String(bankAcc.ledgerId) && e.entryType === 'CR');
    const bankBalAfterRefund = round2((await BankAccount.findById(bankAcc._id).lean())?.currentBalance || 0);

    assert(
      refRes2.status === 200 &&
        crBank2?.amount === 11800 &&
        round2(bankBalBeforeRefund - bankBalAfterRefund) === 11800,
      'Settled order refund debits Advance ₹11,800 & credits Company BankAccount (-₹11,800)'
    );

    // -----------------------------------------------------------------------
    // 4. Event Retry Endpoint (NEEDS_MAPPING & PENDING_PREREQUISITE)
    // -----------------------------------------------------------------------
    console.log('\n4. Webhook Retry Mechanism (NEEDS_MAPPING & PENDING_PREREQUISITE)');
    const extOrd3 = `MALL-ORD-4B-RETRY-${tag}`;
    cleanup.externalOrderIds.push(extOrd3);
    const unmappedProdId = `MALL-UNMAPPED-${tag}`;
    const evtRetryAcc = `evt_4b_retry_acc_${tag}`;
    const evtRetryCap = `evt_4b_retry_cap_${tag}`;
    cleanup.eventIds.push(evtRetryAcc, evtRetryCap);

    // Send PAYMENT_CAPTURED out-of-order first -> PENDING_PREREQUISITE
    const stagedCapRes = await sendSignedWebhook({
      eventId: evtRetryCap,
      eventType: 'PAYMENT_CAPTURED',
      order: { externalOrderId: extOrd3, channel: 'COMPANY_TO_DEALER', sellerCompany: { externalCompanyId: extCompId }, buyerDealer: { externalDealerId: extDealerId } },
      payment: { paymentStatus: 'CAPTURED', gatewayProvider: 'RAZORPAY', gatewayPaymentId: `pay_4b_retry_${tag}`, capturedAmount: 11800, currency: 'INR', paymentMode: 'UPI' }
    });
    assert(stagedCapRes.status === 202 && stagedCapRes.data?.data?.status === 'PENDING_PREREQUISITE', 'Out-of-order PAYMENT_CAPTURED staged as PENDING_PREREQUISITE');

    // Send ORDER_ACCEPTED with unmapped product -> NEEDS_MAPPING
    const stagedAccRes = await sendSignedWebhook({
      eventId: evtRetryAcc,
      eventType: 'ORDER_ACCEPTED',
      order: {
        externalOrderId: extOrd3,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompId },
        buyerDealer: { externalDealerId: extDealerId },
        items: [{ externalLineId: 'L1', externalProductId: unmappedProdId, packSize: '20L', quantity: 5, unitPrice: 2000, gstRate: 18 }],
        totals: { currency: 'INR', grandTotal: 11800 }
      }
    });
    assert(stagedAccRes.status === 202 && stagedAccRes.data?.data?.status === 'NEEDS_MAPPING', 'Unmapped ORDER_ACCEPTED staged as NEEDS_MAPPING');

    // RBAC: Distributor & Dealer cannot call retry
    const distRetryRes = await api('POST', `/integrations/mall/events/${evtRetryAcc}/retry`, { token: distToken });
    const dlrRetryRes = await api('POST', `/integrations/mall/events/${evtRetryAcc}/retry`, { token: dealerToken });
    assert(distRetryRes.status === 403 && dlrRetryRes.status === 403, 'Distributor & Dealer blocked from event retry (HTTP 403)');

    // Create missing product mappings & retry ORDER_ACCEPTED
    const [cpm3, dpm3] = await Promise.all([
      api('POST', '/integrations/mall/mappings/products', {
        token: adminToken,
        body: { sellerId: companySellerId, externalProductId: unmappedProdId, externalPackSize: '20L', productId: compProd._id, packSize: '20L' }
      }),
      api('POST', '/integrations/mall/mappings/products', {
        token: adminToken,
        body: { sellerId: dealerSellerId, externalProductId: unmappedProdId, externalPackSize: '20L', productId: dlrProd._id, packSize: '20L' }
      })
    ]);
    if (cpm3.data?.data?._id) cleanup.productMappingIds.push(cpm3.data.data._id);
    if (dpm3.data?.data?._id) cleanup.productMappingIds.push(dpm3.data.data._id);

    const retryAccRes = await api('POST', `/integrations/mall/events/${evtRetryAcc}/retry`, { token: adminToken });
    assert(
      retryAccRes.status === 200 &&
        retryAccRes.data?.data?.status === 'PROCESSED' &&
        Boolean(retryAccRes.data?.data?.salesOrderId),
      'Retry NEEDS_MAPPING ORDER_ACCEPTED succeeded -> PROCESSED & staged orders'
    );
    const ord3Doc = await ExternalOrder.findOne({ externalOrderId: extOrd3 }).lean();
    if (ord3Doc?.salesOrderId) cleanup.salesOrderIds.push(ord3Doc.salesOrderId);
    if (ord3Doc?.purchaseOrderId) cleanup.purchaseOrderIds.push(ord3Doc.purchaseOrderId);

    // Retry PENDING_PREREQUISITE PAYMENT_CAPTURED
    const retryCapRes = await api('POST', `/integrations/mall/events/${evtRetryCap}/retry`, { token: adminToken });
    if (retryCapRes.data?.data?.clearingVoucherId) cleanup.voucherIds.push(retryCapRes.data.data.clearingVoucherId);
    assert(
      retryCapRes.status === 200 &&
        retryCapRes.data?.data?.status === 'PROCESSED' &&
        retryCapRes.data?.data?.paymentStatus === 'CAPTURED',
      'Retry PENDING_PREREQUISITE PAYMENT_CAPTURED succeeded -> PROCESSED & posted clearing voucher'
    );

    // Idempotent retry on PROCESSED event
    const retryDoneRes = await api('POST', `/integrations/mall/events/${evtRetryCap}/retry`, { token: adminToken });
    assert(
      retryDoneRes.status === 200 && retryDoneRes.data?.data?.alreadyProcessed === true,
      'Retry on already PROCESSED event returns idempotent no-op'
    );

    // -----------------------------------------------------------------------
    // 5. Trial Balance Verification
    // -----------------------------------------------------------------------
    console.log('\n5. Trial Balance & Multi-Tenant Isolation');
    const afterCompTb = await getTrialBalance(adminToken);
    const afterDistTb = await getTrialBalance(distToken);
    const afterDealerTb = await getTrialBalance(dealerToken);

    assert(afterCompTb.diff === 0 && afterCompTb.dr === afterCompTb.cr, `Company TB balanced (DR=₹${afterCompTb.dr}, CR=₹${afterCompTb.cr})`);
    assert(afterDistTb.dr === baseDistTb.dr && afterDistTb.cr === baseDistTb.cr && afterDistTb.diff === baseDistTb.diff, `Distributor TB untouched (offset=₹${afterDistTb.diff})`);
    assert(afterDealerTb.dr === baseDealerTb.dr && afterDealerTb.cr === baseDealerTb.cr && afterDealerTb.diff === 0, `Dealer TB untouched & balanced (DR=₹${afterDealerTb.dr})`);
  } finally {
    console.log('\nCleaning up temporary Part 2.9.4 Phase 4B verification records...');
    if (existingCompMap) {
      await ExternalSellerMapping.updateOne(
        { _id: existingCompMap._id },
        { $set: { settlementBankAccountId: prevSettlementBankId } }
      );
    }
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
  console.error('Part 2.9.4 Phase 4B verification crashed:', err);
  process.exit(1);
});
