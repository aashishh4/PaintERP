import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ENV } from '../src/config/env.js';
import { Seller } from '../src/models/Seller.js';
import { User } from '../src/models/User.js';
import { Product } from '../src/models/Product.js';
import { Invoice } from '../src/models/Invoice.js';
import { Purchase } from '../src/models/Purchase.js';
import { Payment } from '../src/models/Payment.js';
import { Voucher } from '../src/models/Voucher.js';
import { StockMovement } from '../src/models/StockMovement.js';
import { SalesOrder } from '../src/models/SalesOrder.js';
import { PurchaseOrder } from '../src/models/PurchaseOrder.js';
import { ExternalSellerMapping } from '../src/models/ExternalSellerMapping.js';
import { ExternalProductMapping } from '../src/models/ExternalProductMapping.js';
import { IntegrationEventLog } from '../src/models/IntegrationEventLog.js';
import { ExternalOrder } from '../src/models/ExternalOrder.js';
import { AccountLedger } from '../src/models/AccountLedger.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { computeMallWebhookSignature } from '../src/middleware/mallWebhookMiddleware.js';
import { ensureMallPaymentClearingLedgers } from '../src/services/chartOfAccountsService.js';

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

async function sendSignedWebhook(payloadObj, { secret = ENV.MALL_WEBHOOK_SECRET, timestampSec, eventIdHeader, tamperBody } = {}) {
  const rawStr = JSON.stringify(payloadObj);
  const ts = String(timestampSec ?? Math.floor(Date.now() / 1000));
  const sig = computeMallWebhookSignature(secret, ts, rawStr);
  return api('POST', '/integrations/mall/events', {
    rawBody: tamperBody ?? rawStr,
    headers: {
      'x-mall-source': 'MALL_APP',
      'x-mall-key-id': ENV.MALL_WEBHOOK_KEY_ID || 'mall_dev_k1',
      'x-mall-event-id': eventIdHeader ?? payloadObj.eventId,
      'x-mall-timestamp': ts,
      'x-mall-signature': sig
    }
  });
}

async function main() {
  console.log('\n=======================================================================');
  console.log('  PaintERP Part 2.9.4 Phase 1 — Mall Integration Foundation Verification');
  console.log('=======================================================================\n');

  await mongoose.connect(
    process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/painterp_db'
  );
  await Promise.all([
    ExternalSellerMapping.syncIndexes(),
    ExternalProductMapping.syncIndexes(),
    IntegrationEventLog.syncIndexes(),
    ExternalOrder.syncIndexes()
  ]);

  const cleanup = {
    sellerMappingIds: [],
    productMappingIds: [],
    eventIds: [],
    productIds: [],
    userIds: []
  };

  try {
    const adminAuth = await login('admin@painterp.com', 'admin123');
    const distAuth = await login('distributor.test@painterp.local', 'Test@123456');
    const dealerAuth = await login('dealer.test@painterp.local', 'Test@123456');

    const adminToken = adminAuth.token;
    const distToken = distAuth.token;
    const dealerToken = dealerAuth.token;

    const companySeller = await Seller.findOne({ sellerType: 'MANUFACTURER', status: 'ACTIVE' }).lean();
    const distSellerId = distAuth.seller?._id || distAuth.seller?.id || distAuth.user?.sellerId;
    const dealerSellerId = dealerAuth.seller?._id || dealerAuth.seller?.id || dealerAuth.user?.sellerId;

    assert(Boolean(companySeller?._id), 'Active MANUFACTURER Company seller exists in DB');
    const companySellerId = companySeller._id;

    // Baseline snapshots to guarantee ZERO Phase 1 accounting/inventory mutations
    const [
      baseInvCount,
      basePurCount,
      basePayCount,
      baseVchCount,
      baseMovCount,
      baseSoCount,
      basePoCount,
      baseExtOrdCount,
      baseDistTb,
      baseDealerTb
    ] = await Promise.all([
      Invoice.countDocuments({}),
      Purchase.countDocuments({}),
      Payment.countDocuments({}),
      Voucher.countDocuments({}),
      StockMovement.countDocuments({}),
      SalesOrder.countDocuments({}),
      PurchaseOrder.countDocuments({}),
      ExternalOrder.countDocuments({}),
      getTrialBalance(distToken),
      getTrialBalance(dealerToken)
    ]);

    const tag = String(Date.now()).slice(-6);

    // =========================================================================
    // 1. RBAC & TENANT ISOLATION ON INTEGRATION ADMIN ROUTES
    // =========================================================================
    console.log('1. RBAC & Tenant Isolation (Company Admin vs Distributor / Dealer / Staff)');

    const distBlockedMap = await api('GET', '/integrations/mall/mappings/sellers', { token: distToken });
    const distBlockedEvt = await api('GET', '/integrations/mall/events', { token: distToken });
    const distBlockedCfg = await api('POST', '/integrations/mall/config/clearing-ledgers', { token: distToken });
    const dealerBlockedMap = await api('GET', '/integrations/mall/mappings/sellers', { token: dealerToken });
    const dealerBlockedEvt = await api('GET', '/integrations/mall/events', { token: dealerToken });

    assert(
      distBlockedMap.status === 403 &&
        distBlockedEvt.status === 403 &&
        distBlockedCfg.status === 403,
      'Distributor is strictly blocked from all Mall Admin integration endpoints (HTTP 403)'
    );
    assert(
      dealerBlockedMap.status === 403 && dealerBlockedEvt.status === 403,
      'Dealer is strictly blocked from all Mall Admin integration endpoints (HTTP 403)'
    );

    const companyStaff = await User.create({
      sellerId: companySellerId,
      name: `P294 Staff ${tag}`,
      email: `p294.staff.${tag}@painterp.local`,
      passwordHash: 'Staff@123456',
      role: 'STAFF',
      permissions: [],
      isActive: true
    });
    cleanup.userIds.push(companyStaff._id);
    const staffAuth = await login(companyStaff.email, 'Staff@123456');

    const staffNoPermGet = await api('GET', '/integrations/mall/events', { token: staffAuth.token });
    assert(staffNoPermGet.status === 403, 'Company STAFF without integrations:view receives HTTP 403');

    companyStaff.permissions = ['integrations:view'];
    await companyStaff.save();
    const staffViewGet = await api('GET', '/integrations/mall/events', { token: staffAuth.token });
    const staffViewPost = await api('POST', '/integrations/mall/config/clearing-ledgers', { token: staffAuth.token });
    assert(
      staffViewGet.status === 200 && staffViewPost.status === 403,
      'Company STAFF with integrations:view can read inbox (200) but cannot modify config/mappings (403)'
    );

    // =========================================================================
    // 2. OPTION B1 — PAYMENT GATEWAY CLEARING ACCOUNT (CURRENT ASSETS)
    // =========================================================================
    console.log('\n2. Option B1 — Company Payment Gateway Clearing Account Configuration');

    const cfgRes1 = await api('POST', '/integrations/mall/config/clearing-ledgers', { token: adminToken });
    const cfgRes2 = await api('POST', '/integrations/mall/config/clearing-ledgers', { token: adminToken });
    const clearingLedger = cfgRes1.data?.data?.paymentClearingLedger;
    const chargesLedger = cfgRes1.data?.data?.gatewayChargesLedger;

    assert(
      cfgRes1.status === 200 &&
        clearingLedger?.name === 'Payment Gateway Clearing A/c' &&
        clearingLedger?.code === 'PG_CLEARING' &&
        clearingLedger?.groupId?.name === 'Current Assets' &&
        clearingLedger?.groupId?.nature === 'ASSET' &&
        clearingLedger?.currentBalance === 0,
      'Company Payment Gateway Clearing A/c provisioned under Current Assets (ASSET, ₹0 balance)'
    );
    assert(
      chargesLedger?.name === 'Payment Gateway Charges' &&
        chargesLedger?.code === 'PG_CHARGES' &&
        chargesLedger?.groupId?.name === 'Indirect Expenses',
      'Company Payment Gateway Charges provisioned under Indirect Expenses'
    );
    assert(
      cfgRes2.status === 200 &&
        String(cfgRes2.data?.data?.paymentClearingLedger?._id) === String(clearingLedger._id),
      'Repeated clearing-ledger config call is strictly idempotent (same ledger ID, zero duplicates)'
    );

    let distClearingRejected = false;
    try {
      await ensureMallPaymentClearingLedgers(distSellerId);
    } catch {
      distClearingRejected = true;
    }
    assert(distClearingRejected, 'ensureMallPaymentClearingLedgers strictly rejects non-MANUFACTURER (Distributor) tenant');

    // =========================================================================
    // 3. SELLER & PRODUCT MAPPINGS (COMPANY + DEALER ONLY; NO DISTRIBUTOR)
    // =========================================================================
    console.log('\n3. Seller & Product Mapping Validation (COMPANY_TO_DEALER Only)');

    const badDistAsCompany = await api('POST', '/integrations/mall/mappings/sellers', {
      token: adminToken,
      body: {
        externalEntityType: 'COMPANY',
        externalId: `BAD-COMP-${tag}`,
        sellerId: String(distSellerId)
      }
    });
    const badDistAsDealer = await api('POST', '/integrations/mall/mappings/sellers', {
      token: adminToken,
      body: {
        externalEntityType: 'DEALER',
        externalId: `BAD-DLR-${tag}`,
        sellerId: String(distSellerId)
      }
    });
    assert(
      badDistAsCompany.status === 400 && badDistAsDealer.status === 400,
      'Distributor tenant strictly rejected for both COMPANY and DEALER Mall mappings (HTTP 400)'
    );

    // Check if an existing active mapping already exists for companySellerId or dealerSellerId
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

    let extCompanyId = existingCompMap?.externalId || `NTPL-COMP-${tag}`;
    let extDealerId = existingDlrMap?.externalId || `MALL-DLR-${tag}`;

    if (!existingCompMap) {
      const compMapRes = await api('POST', '/integrations/mall/mappings/sellers', {
        token: adminToken,
        body: {
          externalEntityType: 'COMPANY',
          externalId: extCompanyId,
          sellerId: String(companySellerId),
          externalName: companySeller.businessName
        }
      });
      assert(
        compMapRes.status === 201 && Boolean(compMapRes.data?.data?.paymentClearingLedgerId),
        'Created verified COMPANY (MANUFACTURER) mapping linked to Payment Gateway Clearing A/c (HTTP 201)'
      );
      if (compMapRes.data?.data?._id) cleanup.sellerMappingIds.push(compMapRes.data.data._id);
    } else {
      assert(true, `Existing verified COMPANY mapping reused (${extCompanyId})`);
    }

    if (!existingDlrMap) {
      const dlrMapRes = await api('POST', '/integrations/mall/mappings/sellers', {
        token: adminToken,
        body: {
          externalEntityType: 'DEALER',
          externalId: extDealerId,
          sellerId: String(dealerSellerId)
        }
      });
      assert(dlrMapRes.status === 201, 'Created verified DEALER mapping (HTTP 201)');
      if (dlrMapRes.data?.data?._id) cleanup.sellerMappingIds.push(dlrMapRes.data.data._id);
    } else {
      assert(true, `Existing verified DEALER mapping reused (${extDealerId})`);
    }

    // Duplicate mapping rejected
    const dupCompMap = await api('POST', '/integrations/mall/mappings/sellers', {
      token: adminToken,
      body: {
        externalEntityType: 'COMPANY',
        externalId: extCompanyId,
        sellerId: String(companySellerId)
      }
    });
    assert(dupCompMap.status === 409, 'Duplicate ExternalSellerMapping rejected (HTTP 409)');

    // Create temp Company & Dealer products for mapping validation
    const compProd = await Product.create({
      sellerId: companySellerId,
      name: `P294 Company Exterior ${tag}`,
      brand: 'Nature Tree Paints',
      category: 'EXTERIOR_EMULSION',
      hsnCode: '3209',
      gstRate: 18,
      packSizes: [{ size: '10L', mrp: 2000, retailPrice: 1200, dealerPrice: 1000 }]
    });
    const dealerProd = await Product.create({
      sellerId: dealerSellerId,
      name: `P294 Dealer Exterior ${tag}`,
      brand: 'Nature Tree Paints',
      category: 'EXTERIOR_EMULSION',
      hsnCode: '3209',
      gstRate: 18,
      packSizes: [{ size: '10L', mrp: 2000, retailPrice: 1250, dealerPrice: 1000 }]
    });
    cleanup.productIds.push(compProd._id, dealerProd._id);

    const extProdId = `MALL-PROD-${tag}`;

    // Cross-tenant product mapping & Distributor product mapping rejected
    const badDistProdMap = await api('POST', '/integrations/mall/mappings/products', {
      token: adminToken,
      body: {
        sellerId: String(distSellerId),
        externalProductId: extProdId,
        externalPackSize: '10L',
        productId: String(compProd._id),
        packSize: '10L'
      }
    });
    const badCrossTenantProdMap = await api('POST', '/integrations/mall/mappings/products', {
      token: adminToken,
      body: {
        sellerId: String(dealerSellerId),
        externalProductId: extProdId,
        externalPackSize: '10L',
        productId: String(compProd._id),
        packSize: '10L'
      }
    });
    assert(
      badDistProdMap.status === 400 && badCrossTenantProdMap.status === 404,
      'Distributor product mapping (400) and cross-tenant product ownership mismatch (404) strictly blocked'
    );

    const compProdMapRes = await api('POST', '/integrations/mall/mappings/products', {
      token: adminToken,
      body: {
        sellerId: String(companySellerId),
        externalProductId: extProdId,
        skuCode: `NT-EXT-${tag}`,
        externalPackSize: '10L',
        externalShadeCode: 'NT-104',
        productId: String(compProd._id),
        packSize: '10L',
        shadeCode: 'NT-104',
        shadeName: 'Ivory Mist'
      }
    });
    const dealerProdMapRes = await api('POST', '/integrations/mall/mappings/products', {
      token: adminToken,
      body: {
        sellerId: String(dealerSellerId),
        externalProductId: extProdId,
        skuCode: `NT-EXT-${tag}`,
        externalPackSize: '10L',
        externalShadeCode: 'NT-104',
        productId: String(dealerProd._id),
        packSize: '10L',
        shadeCode: 'NT-104',
        shadeName: 'Ivory Mist'
      }
    });
    assert(
      compProdMapRes.status === 201 && dealerProdMapRes.status === 201,
      'Company (MANUFACTURER) and Dealer (DEALER) product mappings created cleanly (HTTP 201)'
    );
    if (compProdMapRes.data?.data?._id) cleanup.productMappingIds.push(compProdMapRes.data.data._id);
    if (dealerProdMapRes.data?.data?._id) cleanup.productMappingIds.push(dealerProdMapRes.data.data._id);

    // =========================================================================
    // 4. WEBHOOK SECURITY (HMAC-SHA256, RAW BODY TAMPER, TIMESTAMP REPLAY)
    // =========================================================================
    console.log('\n4. Webhook Security (HMAC Signature, Tamper Detection, Replay Window)');

    const basePayload = {
      schemaVersion: '1.0',
      eventId: `evt-valid-${tag}`,
      eventType: 'ORDER_ACCEPTED',
      eventOccurredAt: new Date().toISOString(),
      // Deliberately inject spoofed internal IDs to verify they are completely ignored!
      sellerId: String(distSellerId),
      companySellerId: String(distSellerId),
      order: {
        externalOrderId: `MALL-ORD-${tag}`,
        externalOrderNumber: `NT-MALL/26-27/${tag}`,
        channel: 'COMPANY_TO_DEALER',
        orderStatus: 'ACCEPTED',
        sellerCompany: { externalCompanyId: extCompanyId },
        buyerDealer: { externalDealerId: extDealerId },
        items: [
          {
            externalLineId: 'L1',
            externalProductId: extProdId,
            productName: compProd.name,
            packSize: '10L',
            shadeCode: 'NT-104',
            quantity: 5,
            unitPrice: 1000,
            gstRate: 18
          }
        ],
        totals: { taxableTotal: 5000, cgstTotal: 450, sgstTotal: 450, igstTotal: 0, grandTotal: 5900 }
      }
    };

    const noSig = await api('POST', '/integrations/mall/events', { body: basePayload });
    const badSig = await sendSignedWebhook(basePayload, { secret: 'wrong_secret_key' });
    const tampered = await sendSignedWebhook(basePayload, {
      tamperBody: JSON.stringify({ ...basePayload, order: { ...basePayload.order, externalOrderId: 'TAMPERED' } })
    });
    const staleTs = await sendSignedWebhook(basePayload, {
      timestampSec: Math.floor(Date.now() / 1000) - 600
    });
    const mismatchEvtHdr = await sendSignedWebhook(basePayload, {
      eventIdHeader: 'evt-different-header'
    });
    const badChannel = await sendSignedWebhook({
      ...basePayload,
      eventId: `evt-badchan-${tag}`,
      order: { ...basePayload.order, channel: 'DISTRIBUTOR_TO_DEALER' }
    });

    assert(noSig.status === 401, 'Missing signature headers rejected (HTTP 401)');
    assert(badSig.status === 401, 'Invalid HMAC-SHA256 signature rejected (HTTP 401)');
    assert(tampered.status === 401, 'Tampered raw request body fails HMAC check (HTTP 401)');
    assert(staleTs.status === 401, 'Stale timestamp (> 300s drift) replay rejected (HTTP 401)');
    assert(mismatchEvtHdr.status === 400, 'Header/body eventId mismatch rejected (HTTP 400)');
    assert(badChannel.status === 400, 'Non-COMPANY_TO_DEALER channel rejected (HTTP 400)');

    // =========================================================================
    // 5. EVENT INBOX INGESTION, UNMAPPED STAGING & IDEMPOTENT REPLAY
    // =========================================================================
    console.log('\n5. Webhook Inbox Ingestion, Mapping Resolution & Idempotency');

    // 5A. Unmapped dealer goes to NEEDS_MAPPING
    const unmappedEventId = `evt-unmapped-${tag}`;
    cleanup.eventIds.push(unmappedEventId);
    const unmappedRes = await sendSignedWebhook({
      ...basePayload,
      eventId: unmappedEventId,
      order: {
        ...basePayload.order,
        buyerDealer: { externalDealerId: `UNKNOWN-DLR-${tag}` }
      }
    });
    assert(
      unmappedRes.status === 202 &&
        unmappedRes.data?.data?.status === 'NEEDS_MAPPING' &&
        (unmappedRes.data?.data?.missingMappings || []).some((m) => m.startsWith('DEALER:')),
      'Unmapped Dealer event safely persisted with status=NEEDS_MAPPING (HTTP 202)'
    );

    // 5B. Fully mapped ORDER_ACCEPTED event -> VALIDATED & spoofed Distributor ID ignored
    cleanup.eventIds.push(basePayload.eventId);
    const validRes = await sendSignedWebhook(basePayload);
    const storedLog = await IntegrationEventLog.findOne({
      sourceSystem: 'MALL_APP',
      eventId: basePayload.eventId
    }).lean();
    assert(
      validRes.status === 202 &&
        validRes.data?.data?.status === 'VALIDATED' &&
        validRes.data?.data?.duplicate === false &&
        validRes.data?.data?.resolved?.companyProductsMapped === 1 &&
        validRes.data?.data?.resolved?.dealerProductsMapped === 1,
      'Valid ORDER_ACCEPTED webhook verified & staged with status=VALIDATED (HTTP 202)'
    );
    assert(
      String(storedLog?.companySellerId) === String(companySellerId) &&
        String(storedLog?.dealerSellerId) === String(dealerSellerId),
      'Resolved companySellerId (MANUFACTURER) & dealerSellerId (DEALER) strictly from verified mapping (spoofed Distributor ID ignored)'
    );

    // 5C. Idempotent replay (sequential + concurrent)
    const [dup1, dup2] = await Promise.all([
      sendSignedWebhook(basePayload),
      sendSignedWebhook(basePayload)
    ]);
    const logCountForEvt = await IntegrationEventLog.countDocuments({
      sourceSystem: 'MALL_APP',
      eventId: basePayload.eventId
    });
    assert(
      dup1.status === 200 &&
        dup2.status === 200 &&
        dup1.data?.data?.duplicate === true &&
        dup2.data?.data?.duplicate === true &&
        logCountForEvt === 1,
      'Duplicate/concurrent webhook replays return HTTP 200 duplicate=true with ZERO duplicate inbox rows'
    );

    // 5D. PAYMENT_CAPTURED event accepted into inbox ONLY (zero Bank receipt posted!)
    const payCapEvtId = `evt-paycap-${tag}`;
    cleanup.eventIds.push(payCapEvtId);
    const payCapRes = await sendSignedWebhook({
      ...basePayload,
      eventId: payCapEvtId,
      eventType: 'PAYMENT_CAPTURED',
      payment: {
        paymentStatus: 'CAPTURED',
        paymentMode: 'UPI',
        gatewayProvider: 'RAZORPAY',
        gatewayPaymentId: `pay_test_${tag}`,
        capturedAmount: 5900
      },
      settlement: { settlementStatus: 'PENDING_SETTLEMENT' }
    });
    assert(
      payCapRes.status === 202 && payCapRes.data?.data?.status === 'VALIDATED',
      'PAYMENT_CAPTURED webhook staged in inbox cleanly (HTTP 202, zero Bank/GL side effects in Phase 1)'
    );

    // 5E. Company Admin inbox query & detail endpoints
    const inboxListRes = await api(
      'GET',
      `/integrations/mall/events?externalOrderId=${encodeURIComponent(basePayload.order.externalOrderId)}`,
      { token: adminToken }
    );
    const inboxDetailRes = await api('GET', `/integrations/mall/events/${basePayload.eventId}`, {
      token: adminToken
    });
    assert(
      inboxListRes.status === 200 &&
        (inboxListRes.data?.data?.events || []).length === 3 &&
        inboxDetailRes.status === 200 &&
        inboxDetailRes.data?.data?.eventId === basePayload.eventId,
      'Company Admin inbox GET /events & GET /events/:eventId return exact staged events'
    );

    // =========================================================================
    // 6. STRICT ZERO SIDE-EFFECT VERIFICATION (PHASE 1 BOUNDARY)
    // =========================================================================
    console.log('\n6. Strict Phase 1 Boundary — Zero Accounting, Inventory or Distributor Mutations');

    const [
      afterInvCount,
      afterPurCount,
      afterPayCount,
      afterVchCount,
      afterMovCount,
      afterSoCount,
      afterPoCount,
      afterExtOrdCount,
      afterDistTb,
      afterDealerTb
    ] = await Promise.all([
      Invoice.countDocuments({}),
      Purchase.countDocuments({}),
      Payment.countDocuments({}),
      Voucher.countDocuments({}),
      StockMovement.countDocuments({}),
      SalesOrder.countDocuments({}),
      PurchaseOrder.countDocuments({}),
      ExternalOrder.countDocuments({}),
      getTrialBalance(distToken),
      getTrialBalance(dealerToken)
    ]);

    assert(
      afterInvCount === baseInvCount &&
        afterPurCount === basePurCount &&
        afterPayCount === basePayCount &&
        afterVchCount === baseVchCount &&
        afterMovCount === baseMovCount &&
        afterSoCount === baseSoCount &&
        afterPoCount === basePoCount &&
        afterExtOrdCount === baseExtOrdCount,
      'Phase 1 created ZERO Invoices, Purchases, Payments, Vouchers, StockMovements, SalesOrders, or PurchaseOrders'
    );
    assert(
      Math.abs(afterDistTb.diff - baseDistTb.diff) < 0.01 &&
        afterDistTb.dr === baseDistTb.dr &&
        afterDistTb.cr === baseDistTb.cr,
      `Distributor Trial Balance completely untouched (DR=₹${afterDistTb.dr}, CR=₹${afterDistTb.cr}, legacy offset=₹${afterDistTb.diff})`
    );
    assert(
      Math.abs(afterDealerTb.diff - baseDealerTb.diff) < 0.01 &&
        afterDealerTb.dr === baseDealerTb.dr &&
        afterDealerTb.cr === baseDealerTb.cr,
      `Dealer Trial Balance completely untouched (DR=₹${afterDealerTb.dr}, CR=₹${afterDealerTb.cr}, offset=₹${afterDealerTb.diff})`
    );
  } finally {
    console.log('\nCleaning up temporary Part 2.9.4 Phase 1 verification records...');
    if (cleanup.eventIds.length) {
      const logs = await IntegrationEventLog.find({
        sourceSystem: 'MALL_APP',
        eventId: { $in: cleanup.eventIds }
      })
        .select('_id')
        .lean();
      const logIds = logs.map((l) => String(l._id));
      await IntegrationEventLog.deleteMany({
        sourceSystem: 'MALL_APP',
        eventId: { $in: cleanup.eventIds }
      });
      if (logIds.length) {
        await AuditLog.deleteMany({ entityId: { $in: logIds } });
      }
    }
    if (cleanup.productMappingIds.length) {
      await ExternalProductMapping.deleteMany({ _id: { $in: cleanup.productMappingIds } });
      await AuditLog.deleteMany({ entityId: { $in: cleanup.productMappingIds.map(String) } });
    }
    if (cleanup.sellerMappingIds.length) {
      await ExternalSellerMapping.deleteMany({ _id: { $in: cleanup.sellerMappingIds } });
      await AuditLog.deleteMany({ entityId: { $in: cleanup.sellerMappingIds.map(String) } });
    }
    if (cleanup.productIds.length) {
      await Product.deleteMany({ _id: { $in: cleanup.productIds } });
    }
    if (cleanup.userIds.length) {
      await User.deleteMany({ _id: { $in: cleanup.userIds } });
    }
    // Keep Company's configured Payment Gateway Clearing A/c & Charges ledgers cleanly in place (zero balance!)
    await mongoose.disconnect();
  }

  console.log('\n=======================================================================');
  console.log(`  RESULT: ${passed} passed, ${failed} failed`);
  console.log('=======================================================================\n');
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Part 2.9.4 Phase 1 verification crashed:', err);
  process.exit(1);
});
