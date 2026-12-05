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
  console.log('  PaintERP Part 2.9.4 Phase 4A — Bank Settlement & Gateway Charges Audit');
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
    const dealerSeller = await Seller.findById(dealerSellerId).lean();
    cleanup.sellerIds.add(companySellerId);
    cleanup.sellerIds.add(distSellerId);
    cleanup.sellerIds.add(dealerSellerId);

    const cfgRes = await api('POST', '/integrations/mall/config/clearing-ledgers', { token: adminToken });
    const clearingLedgerId = cfgRes.data?.data?.paymentClearingLedger?._id;
    const chargesLedgerId = cfgRes.data?.data?.gatewayChargesLedger?._id;
    assert(
      cfgRes.status === 200 && Boolean(clearingLedgerId) && Boolean(chargesLedgerId),
      'Company Option B1 ledgers configured (Clearing A/c & Payment Gateway Charges)'
    );

    const tag = String(Date.now()).slice(-6);

    // Create a Company BankAccount for settlement testing
    const bankRes = await api('POST', '/banking/accounts', {
      token: adminToken,
      body: {
        accountName: `Mall Settlement Bank ${tag}`,
        bankName: 'HDFC Bank',
        accountNumber: `998877${tag}`,
        ifscCode: 'HDFC0000123',
        openingBalance: 10000,
        openingBalanceType: 'DR'
      }
    });
    const bankAcc = bankRes.data?.data;
    assert(bankRes.status === 201 && Boolean(bankAcc?._id) && Boolean(bankAcc?.ledgerId), 'Created Company settlement BankAccount');
    if (bankAcc?._id) cleanup.bankAccountIds.push(bankAcc._id);
    if (bankAcc?.ledgerId) cleanup.bankLedgerIds.push(bankAcc.ledgerId);

    // Create Seller & Product Mappings (reuse existing if already present)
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

    const extCompId = existingCompMap?.externalId || `MALL-COMP-4A-${tag}`;
    const extDealerId = existingDlrMap?.externalId || `MALL-DLR-4A-${tag}`;

    let prevSettlementBankId = null;
    if (!existingCompMap) {
      const compMapRes = await api('POST', '/integrations/mall/mappings/sellers', {
        token: adminToken,
        body: {
          externalEntityType: 'COMPANY',
          externalId: extCompId,
          sellerId: String(companySellerId),
          externalName: companySeller.businessName,
          settlementBankAccountId: String(bankAcc._id)
        }
      });
      if (compMapRes.data?.data?._id) cleanup.sellerMappingIds.push(compMapRes.data.data._id);
    } else {
      prevSettlementBankId = existingCompMap.settlementBankAccountId || null;
      await ExternalSellerMapping.updateOne(
        { _id: existingCompMap._id },
        { $set: { settlementBankAccountId: bankAcc._id } }
      );
    }

    if (!existingDlrMap) {
      const dlrMapRes = await api('POST', '/integrations/mall/mappings/sellers', {
        token: adminToken,
        body: {
          externalEntityType: 'DEALER',
          externalId: extDealerId,
          sellerId: String(dealerSellerId),
          externalName: dealerSeller.businessName
        }
      });
      if (dlrMapRes.data?.data?._id) cleanup.sellerMappingIds.push(dlrMapRes.data.data._id);
    }

    const compProd = await Product.create({
      sellerId: companySellerId,
      name: `Phase4A Emulsion ${tag}`,
      brand: 'Nature Tree Paints',
      category: 'INTERIOR_EMULSION',
      finish: 'SATIN',
      hsnCode: '3209',
      gstRate: 18,
      packSizes: [{ size: '20L', mrp: 2800, retailPrice: 2200, dealerPrice: 2000 }]
    });
    const dlrProd = await Product.create({
      sellerId: dealerSellerId,
      name: `Phase4A Emulsion ${tag}`,
      brand: 'Nature Tree Paints',
      category: 'INTERIOR_EMULSION',
      finish: 'SATIN',
      hsnCode: '3209',
      gstRate: 18,
      packSizes: [{ size: '20L', mrp: 2800, retailPrice: 2200, dealerPrice: 2000 }]
    });
    cleanup.productIds.push(compProd._id, dlrProd._id);

    const extProdId = `MALL-PROD-4A-${tag}`;
    const [compProdMapRes, dlrProdMapRes] = await Promise.all([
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
    if (compProdMapRes.data?.data?._id) cleanup.productMappingIds.push(compProdMapRes.data.data._id);
    if (dlrProdMapRes.data?.data?._id) cleanup.productMappingIds.push(dlrProdMapRes.data.data._id);

    const baseCompTb = await getTrialBalance(adminToken);
    const baseDistTb = await getTrialBalance(distToken);
    const baseDealerTb = await getTrialBalance(dealerToken);
    const baseClearingBal = round2((await AccountLedger.findById(clearingLedgerId).lean())?.currentBalance || 0);
    const baseChargesBal = round2((await AccountLedger.findById(chargesLedgerId).lean())?.currentBalance || 0);
    const baseBankBal = round2((await BankAccount.findById(bankAcc._id).lean())?.currentBalance || 0);

    // -----------------------------------------------------------------------
    // 1. Out-of-order SETTLEMENT_COMPLETED -> 202 PENDING_PREREQUISITE
    // -----------------------------------------------------------------------
    console.log('\n1. Out-of-Order & Precondition Guards');
    const oooEventId = `evt_ooo_settle_${tag}`;
    cleanup.eventIds.push(oooEventId);
    const oooRes = await sendSignedWebhook({
      eventId: oooEventId,
      eventType: 'SETTLEMENT_COMPLETED',
      order: {
        externalOrderId: `MALL-ORD-OOO-${tag}`,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompId },
        buyerDealer: { externalDealerId: extDealerId }
      },
      settlement: {
        bankUtr: `UTR-OOO-${tag}`,
        grossAmount: 11800,
        gatewayFee: 200,
        gatewayGst: 36,
        netSettledAmount: 11564
      }
    });
    assert(
      oooRes.status === 202 && oooRes.data?.data?.status === 'PENDING_PREREQUISITE',
      'Out-of-order SETTLEMENT_COMPLETED safely staged as PENDING_PREREQUISITE (HTTP 202)'
    );

    // Stage Order 1 (₹11,800)
    const extOrd1 = `MALL-ORD-4A-1-${tag}`;
    cleanup.externalOrderIds.push(extOrd1);
    const evtAccept1 = `evt_acc_1_${tag}`;
    cleanup.eventIds.push(evtAccept1);
    const accRes1 = await sendSignedWebhook({
      eventId: evtAccept1,
      eventType: 'ORDER_ACCEPTED',
      order: {
        externalOrderId: extOrd1,
        externalOrderNumber: `MO-${tag}-1`,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompId },
        buyerDealer: { externalDealerId: extDealerId },
        items: [
          {
            externalLineId: 'L1',
            externalProductId: extProdId,
            packSize: '20L',
            quantity: 5,
            unitPrice: 2000,
            gstRate: 18
          }
        ],
        totals: { currency: 'INR', grandTotal: 11800 }
      }
    });
    assert(accRes1.status === 200, 'Staged ExternalOrder 1 (₹11,800) via ORDER_ACCEPTED');
    const staged1 = await ExternalOrder.findOne({ externalOrderId: extOrd1 }).lean();
    if (staged1?.salesOrderId) cleanup.salesOrderIds.push(staged1.salesOrderId);
    if (staged1?.purchaseOrderId) cleanup.purchaseOrderIds.push(staged1.purchaseOrderId);
    if (staged1?.companyPartyId) cleanup.partyIds.push(staged1.companyPartyId);
    if (staged1?.dealerSupplierPartyId) cleanup.partyIds.push(staged1.dealerSupplierPartyId);

    // Try settling before payment capture -> 409
    const evtPrePay = `evt_prepay_${tag}`;
    cleanup.eventIds.push(evtPrePay);
    const prePayRes = await sendSignedWebhook({
      eventId: evtPrePay,
      eventType: 'SETTLEMENT_COMPLETED',
      order: {
        externalOrderId: extOrd1,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompId },
        buyerDealer: { externalDealerId: extDealerId }
      },
      settlement: {
        bankUtr: `UTR-PREPAY-${tag}`,
        grossAmount: 11800,
        gatewayFee: 200,
        gatewayGst: 36,
        netSettledAmount: 11564
      }
    });
    assert(prePayRes.status === 409, 'Settlement before PAYMENT_CAPTURED strictly rejected (HTTP 409)');

    // Capture Payment on Order 1
    const evtCap1 = `evt_cap_1_${tag}`;
    cleanup.eventIds.push(evtCap1);
    const capRes1 = await sendSignedWebhook({
      eventId: evtCap1,
      eventType: 'PAYMENT_CAPTURED',
      order: {
        externalOrderId: extOrd1,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompId },
        buyerDealer: { externalDealerId: extDealerId }
      },
      payment: {
        paymentStatus: 'CAPTURED',
        gatewayProvider: 'RAZORPAY',
        gatewayPaymentId: `pay_4a_${tag}`,
        capturedAmount: 11800,
        currency: 'INR',
        paymentMode: 'UPI'
      }
    });
    assert(capRes1.status === 200 && Boolean(capRes1.data?.data?.clearingVoucherId), 'Captured ₹11,800 on Order 1');
    if (capRes1.data?.data?.clearingVoucherId) cleanup.voucherIds.push(capRes1.data.data.clearingVoucherId);

    // -----------------------------------------------------------------------
    // 2. Settlement Validation Guards (missing UTR, equation mismatch, amount mismatch)
    // -----------------------------------------------------------------------
    console.log('\n2. Settlement Validation Guards');
    const evtBadEq = `evt_badeq_${tag}`;
    cleanup.eventIds.push(evtBadEq);
    const badEqRes = await sendSignedWebhook({
      eventId: evtBadEq,
      eventType: 'SETTLEMENT_COMPLETED',
      order: {
        externalOrderId: extOrd1,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompId },
        buyerDealer: { externalDealerId: extDealerId }
      },
      settlement: {
        bankUtr: `UTR-BAD-${tag}`,
        grossAmount: 11800,
        gatewayFee: 200,
        gatewayGst: 36,
        netSettledAmount: 11500 // mismatch!
      }
    });
    assert(badEqRes.status === 400, 'Settlement equation mismatch (net + fee + gst != gross) rejected (HTTP 400)');

    const evtNoUtr = `evt_noutr_${tag}`;
    cleanup.eventIds.push(evtNoUtr);
    const noUtrRes = await sendSignedWebhook({
      eventId: evtNoUtr,
      eventType: 'SETTLEMENT_COMPLETED',
      order: {
        externalOrderId: extOrd1,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompId },
        buyerDealer: { externalDealerId: extDealerId }
      },
      settlement: {
        bankUtr: '',
        grossAmount: 11800,
        gatewayFee: 200,
        gatewayGst: 36,
        netSettledAmount: 11564
      }
    });
    assert(noUtrRes.status === 400, 'Missing bankUtr rejected (HTTP 400)');

    // -----------------------------------------------------------------------
    // 3. Successful SETTLEMENT_COMPLETED & Double-Entry Accounting
    // -----------------------------------------------------------------------
    console.log('\n3. Successful Settlement Posting & Ledger Verification');
    const utr1 = `UTR-HDFC-${tag}-01`;
    const settlePayload1 = {
      eventId: `evt_settle_1_${tag}`,
      eventType: 'SETTLEMENT_COMPLETED',
      order: {
        externalOrderId: extOrd1,
        channel: 'COMPANY_TO_DEALER',
        sellerCompany: { externalCompanyId: extCompId },
        buyerDealer: { externalDealerId: extDealerId }
      },
      settlement: {
        gatewaySettlementId: `stl_${tag}`,
        bankUtr: utr1,
        grossAmount: 11800,
        gatewayFee: 200,
        gatewayGst: 36,
        netSettledAmount: 11564
      }
    };
    cleanup.eventIds.push(settlePayload1.eventId);

    const settleRes1 = await sendSignedWebhook(settlePayload1);
    const settleVoucherId = settleRes1.data?.data?.settlementVoucherId;
    if (settleVoucherId) cleanup.voucherIds.push(settleVoucherId);

    assert(
      settleRes1.status === 200 &&
        settleRes1.data?.data?.settlementStatus === 'SETTLED' &&
        settleRes1.data?.data?.bankUtr === utr1 &&
        Boolean(settleVoucherId),
      `SETTLEMENT_COMPLETED posted balanced voucher (${settleRes1.data?.data?.settlementVoucherNumber})`
    );

    const settleVoucher = await Voucher.findById(settleVoucherId).lean();
    const settleEntries = await VoucherEntry.find({ voucherId: settleVoucherId }).lean();
    const drBank = settleEntries.find((e) => String(e.ledgerId) === String(bankAcc.ledgerId) && e.entryType === 'DR');
    const drCharges = settleEntries.find((e) => String(e.ledgerId) === String(chargesLedgerId) && e.entryType === 'DR');
    const crClearing = settleEntries.find((e) => String(e.ledgerId) === String(clearingLedgerId) && e.entryType === 'CR');

    assert(
      settleVoucher?.voucherType === 'JOURNAL' &&
        settleVoucher?.totalDebit === 11800 &&
        settleVoucher?.totalCredit === 11800 &&
        drBank?.amount === 11564 &&
        drCharges?.amount === 236 &&
        crClearing?.amount === 11800,
      'Journal Voucher exact entries: DR Bank ₹11,564 + DR Gateway Charges ₹236 = CR Clearing A/c ₹11,800'
    );

    const afterBankBal = round2((await BankAccount.findById(bankAcc._id).lean())?.currentBalance || 0);
    const afterClearingBal = round2((await AccountLedger.findById(clearingLedgerId).lean())?.currentBalance || 0);
    const afterChargesBal = round2((await AccountLedger.findById(chargesLedgerId).lean())?.currentBalance || 0);

    assert(
      round2(afterBankBal - baseBankBal) === 11564 &&
        round2(afterClearingBal - baseClearingBal) === 0 &&
        round2(afterChargesBal - baseChargesBal) === 236,
      'BankAccount (+₹11,564), Payment Gateway Charges (+₹236), and Clearing A/c (nets to ₹0 delta) balances accurate'
    );

    // -----------------------------------------------------------------------
    // 4. Duplicate Prevention (Idempotent Replay & UTR Conflict)
    // -----------------------------------------------------------------------
    console.log('\n4. Duplicate Settlement & UTR Collision Protection');
    const replayRes = await sendSignedWebhook(settlePayload1);
    const evtNewSameUtr = `evt_settle_dup_${tag}`;
    cleanup.eventIds.push(evtNewSameUtr);
    const sameUtrRes = await sendSignedWebhook({ ...settlePayload1, eventId: evtNewSameUtr });
    const evtDiffUtr = `evt_settle_diff_${tag}`;
    cleanup.eventIds.push(evtDiffUtr);
    const diffUtrRes = await sendSignedWebhook({
      ...settlePayload1,
      eventId: evtDiffUtr,
      settlement: { ...settlePayload1.settlement, bankUtr: `UTR-OTHER-${tag}` }
    });
    const vchCount = await Voucher.countDocuments({
      sellerId: companySellerId,
      'sourceEntity.entityType': 'MallSettlement',
      'sourceEntity.entityId': staged1._id
    });

    assert(
      replayRes.status === 200 &&
        replayRes.data?.data?.duplicate === true &&
        sameUtrRes.status === 200 &&
        sameUtrRes.data?.data?.alreadySettled === true &&
        diffUtrRes.status === 409 &&
        vchCount === 1,
      'Replay & same-UTR events are idempotent; conflicting UTR blocked (HTTP 409); exactly 1 settlement voucher'
    );

    // -----------------------------------------------------------------------
    // 5. Trial Balance & Multi-Tenant Isolation
    // -----------------------------------------------------------------------
    console.log('\n5. Trial Balance & Tenant Isolation Verification');
    const afterCompTb = await getTrialBalance(adminToken);
    const afterDistTb = await getTrialBalance(distToken);
    const afterDealerTb = await getTrialBalance(dealerToken);

    assert(
      afterCompTb.diff === 0 && afterCompTb.dr === afterCompTb.cr,
      `Company Trial Balance strictly balanced (DR=₹${afterCompTb.dr}, CR=₹${afterCompTb.cr})`
    );
    assert(
      afterDistTb.dr === baseDistTb.dr && afterDistTb.cr === baseDistTb.cr && afterDistTb.diff === baseDistTb.diff,
      `Distributor Trial Balance 100% untouched (legacy offset=₹${afterDistTb.diff})`
    );
    assert(
      afterDealerTb.dr === baseDealerTb.dr && afterDealerTb.cr === baseDealerTb.cr && afterDealerTb.diff === 0,
      `Dealer Trial Balance 100% untouched & balanced (DR=₹${afterDealerTb.dr}, CR=₹${afterDealerTb.cr})`
    );
  } finally {
    console.log('\nCleaning up temporary Part 2.9.4 Phase 4A verification records...');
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
  console.error('Part 2.9.4 Phase 4A verification crashed:', err);
  process.exit(1);
});
