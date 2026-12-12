import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Seller } from '../src/models/Seller.js';
import { Invoice } from '../src/models/Invoice.js';
import { Purchase } from '../src/models/Purchase.js';
import { Payment } from '../src/models/Payment.js';
import { Voucher } from '../src/models/Voucher.js';
import { StockMovement } from '../src/models/StockMovement.js';
import { ExternalOrder } from '../src/models/ExternalOrder.js';
import { verifyFirebaseIdToken } from '../src/services/mallAppClient.js';
import { syncMallOrderHistoryForSeller } from '../src/services/mallSsoService.js';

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

async function api(method, endpoint, { token, body } = {}) {
  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

async function main() {
  console.log('\n===========================================================================');
  console.log('  PaintERP — Historical Order Sync Pre-Implementation Unit/Mock Verification');
  console.log('===========================================================================\n');

  await mongoose.connect(
    process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/painterp_db'
  );
  await ExternalOrder.syncIndexes();

  const companySeller = await Seller.findOne({ sellerType: 'MANUFACTURER', status: 'ACTIVE' }).lean();
  const [baseInv, basePur, basePay, baseVch, baseMov] = await Promise.all([
    Invoice.countDocuments({}),
    Purchase.countDocuments({}),
    Payment.countDocuments({}),
    Voucher.countDocuments({}),
    StockMovement.countDocuments({})
  ]);

  const tempOrderIds = [];

  try {
    // 1. Authorized Dealer & Distributor Order Access (via Mock Mode)
    console.log('1. Authorized Order Access & Cross-User Isolation');
    const dlrLogin = await api('POST', '/auth/login', {
      body: { email: 'demo.dealer@naturetreemall.test', password: 'MockFirebaseDealer@2026' }
    });
    const dstLogin = await api('POST', '/auth/login', {
      body: { email: 'demo.distributor@naturetreemall.test', password: 'MockFirebaseDist@2026' }
    });
    const dlrToken = dlrLogin.data?.data?.token;
    const dstToken = dstLogin.data?.data?.token;

    const dlrOrders = await api('GET', '/integrations/mall/dealer/orders', { token: dlrToken });
    const dstOrders = await api('GET', '/integrations/mall/distributor/orders', { token: dstToken });
    assert(
      dlrOrders.status === 200 &&
        (dlrOrders.data?.data || []).some((o) => o.externalOrderId === 'NTP-DEMO-DLR-001') &&
        !(dlrOrders.data?.data || []).some((o) => o.externalOrderId === 'NTP-DEMO-DST-001'),
      'Authorized Dealer sees only Dealer orders (cross-user isolation verified)'
    );
    assert(
      dstOrders.status === 200 &&
        (dstOrders.data?.data || []).some((o) => o.externalOrderId === 'NTP-DEMO-DST-001') &&
        !(dstOrders.data?.data || []).some((o) => o.externalOrderId === 'NTP-DEMO-DLR-001'),
      'Authorized Distributor sees only Distributor orders (cross-user isolation verified)'
    );

    // 2. Unauthorized Access & Cross-Role Isolation
    console.log('\n2. Unauthorized Access & Invalid Firebase Token Checks');
    const unauthRes = await api('GET', '/integrations/mall/dealer/orders');
    const custReject = await api('POST', '/auth/login', {
      body: { email: 'mall.customer@naturetreemall.test', password: 'MallUser@123' }
    });
    const crossDlr = await api('GET', '/integrations/mall/distributor/orders', { token: dlrToken });
    const crossDst = await api('GET', '/integrations/mall/dealer/orders', { token: dstToken });
    assert(
      unauthRes.status === 401 && custReject.status === 403 && crossDlr.status === 403 && crossDst.status === 403,
      'Unauthenticated (401), ineligible CUSTOMER (403), and cross-role access (403) strictly blocked'
    );

    let invalidTokenRejected = false;
    try {
      await verifyFirebaseIdToken('invalid.firebase.token');
    } catch {
      invalidTokenRejected = true;
    }
    assert(invalidTokenRejected, 'Invalid Firebase ID token rejected by verifier');

    // 3. Empty Order History, Missing Optional Fields, Duplicate & Repeat Sync
    console.log('\n3. Empty History, Duplicate Prevention & Repeat Sync');
    const emptySyncCount = await syncMallOrderHistoryForSeller({
      firebaseUid: 'fb_nonexistent_empty_uid',
      idToken: '',
      companySellerId: companySeller._id,
      partnerSellerId: dlrLogin.data.data.seller._id,
      role: 'DEALER'
    });
    assert(emptySyncCount === 0, 'Empty order history returns 0 without error');

    const repeatSyncCount = await syncMallOrderHistoryForSeller({
      firebaseUid: 'fb_demo_uid_dealer_001',
      idToken: '',
      companySellerId: companySeller._id,
      partnerSellerId: dlrLogin.data.data.seller._id,
      role: 'DEALER'
    });
    const dlrDupCount = await ExternalOrder.countDocuments({ externalOrderId: 'NTP-DEMO-DLR-001' });
    assert(repeatSyncCount === 0 && dlrDupCount === 1, 'Duplicate & repeat sync create ZERO duplicate ExternalOrder rows');

    // Missing optional fields staging check (read-only ExternalOrder only)
    const minimalOrderId = `UNIT-MIN-${Date.now()}`;
    tempOrderIds.push(minimalOrderId);
    await ExternalOrder.create({
      sourceSystem: 'MALL_APP',
      channel: 'COMPANY_TO_DEALER',
      externalOrderId: minimalOrderId,
      companySellerId: companySeller._id,
      dealerSellerId: dlrLogin.data.data.seller._id,
      items: [{ externalProductId: 'SKU-1', productName: 'Paint', packSize: '1L', quantity: 1, unitPrice: 100 }],
      totals: { currency: 'INR', grandTotal: 118 },
      status: 'ACCEPTED'
    });
    const minDoc = await ExternalOrder.findOne({ externalOrderId: minimalOrderId }).lean();
    assert(Boolean(minDoc?._id) && minDoc.totals.currency === 'INR', 'ExternalOrder handles missing optional fields safely');

    // 4. Strict Read-Only Accounting Boundary
    console.log('\n4. Strict Read-Only Accounting Boundary');
    const [afterInv, afterPur, afterPay, afterVch, afterMov] = await Promise.all([
      Invoice.countDocuments({}),
      Purchase.countDocuments({}),
      Payment.countDocuments({}),
      Voucher.countDocuments({}),
      StockMovement.countDocuments({})
    ]);
    assert(
      baseInv === afterInv && basePur === afterPur && basePay === afterPay && baseVch === afterVch && baseMov === afterMov,
      'Accounting Boundary: ZERO mutations to Invoice, Purchase, Payment, Voucher, or StockMovement'
    );

    // 5. LOCAL PaintERP Login Regression
    console.log('\n5. LOCAL PaintERP Login Regression');
    const [saRes, locDstRes, locDlrRes] = await Promise.all([
      api('POST', '/auth/login', { body: { email: 'admin@painterp.com', password: 'admin123' } }),
      api('POST', '/auth/login', { body: { email: 'distributor.test@painterp.local', password: 'Test@123456' } }),
      api('POST', '/auth/login', { body: { email: 'dealer.test@painterp.local', password: 'Test@123456' } })
    ]);
    assert(
      saRes.status === 200 && locDstRes.status === 200 && locDlrRes.status === 200,
      'LOCAL PaintERP login regression passed (SUPER_ADMIN, DISTRIBUTOR, DEALER)'
    );
  } finally {
    if (tempOrderIds.length) {
      await ExternalOrder.deleteMany({ externalOrderId: { $in: tempOrderIds } });
    }
    await mongoose.disconnect();
  }

  console.log('\n===========================================================================');
  console.log(`  RESULT: ${passed} passed, ${failed} failed`);
  console.log('===========================================================================\n');
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Historical Order Sync Verification crashed:', err);
  process.exit(1);
});
