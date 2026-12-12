import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Seller } from '../src/models/Seller.js';
import { Party } from '../src/models/Party.js';
import { User } from '../src/models/User.js';
import { AccountGroup } from '../src/models/AccountGroup.js';
import { AccountLedger } from '../src/models/AccountLedger.js';
import { ExternalSellerMapping } from '../src/models/ExternalSellerMapping.js';
import { ExternalOrder } from '../src/models/ExternalOrder.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { verifyFirebaseIdToken } from '../src/services/mallAppClient.js';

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

async function cleanupTestMockAccounts() {
  const mockEmails = ['mall.dealer@naturetreemall.test', 'mall.distributor@naturetreemall.test'];
  const mockExtIds = ['fb_mock_uid_dlr_101', 'fb_mock_uid_dst_201'];
  const mockOrderIds = ['MALL-HIST-DLR-9001', 'MALL-HIST-DST-9002'];

  const users = await User.find({
    $or: [{ email: { $in: mockEmails } }, { firebaseUid: { $in: mockExtIds } }]
  })
    .select('_id sellerId')
    .lean();
  const sellerIds = users.map((u) => u.sellerId).filter(Boolean);

  await ExternalOrder.deleteMany({ externalOrderId: { $in: mockOrderIds } });
  await ExternalSellerMapping.deleteMany({ externalId: { $in: mockExtIds } });
  if (users.length) {
    await AuditLog.deleteMany({ userId: { $in: users.map((u) => u._id) } });
  }
  if (sellerIds.length) {
    await Party.deleteMany({ linkedSellerId: { $in: sellerIds } });
    await AccountLedger.deleteMany({ sellerId: { $in: sellerIds } });
    await AccountGroup.deleteMany({ sellerId: { $in: sellerIds } });
    await Seller.deleteMany({ _id: { $in: sellerIds } });
  }
  await User.deleteMany({ $or: [{ email: { $in: mockEmails } }, { firebaseUid: { $in: mockExtIds } }] });
}

async function main() {
  console.log('\n===========================================================================');
  console.log('  PaintERP — Shared Firebase Identity & UID-Anchored SSO Verification');
  console.log('===========================================================================\n');

  await mongoose.connect(
    process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/painterp_db'
  );
  await Promise.all([
    User.syncIndexes(),
    ExternalSellerMapping.syncIndexes(),
    ExternalOrder.syncIndexes()
  ]);

  await cleanupTestMockAccounts();

  try {
    // 1. Existing PaintERP LOCAL Logins Untouched
    console.log('1. Existing PaintERP LOCAL Auth & Token Verification Checks');
    const adminRes = await api('POST', '/auth/login', {
      body: { email: 'admin@painterp.com', password: 'admin123' }
    });
    const localDistRes = await api('POST', '/auth/login', {
      body: { email: 'distributor.test@painterp.local', password: 'Test@123456' }
    });
    const localDlrRes = await api('POST', '/auth/login', {
      body: { email: 'dealer.test@painterp.local', password: 'Test@123456' }
    });
    assert(
      adminRes.status === 200 && localDistRes.status === 200 && localDlrRes.status === 200,
      'Existing LOCAL SUPER_ADMIN, DISTRIBUTOR & DEALER logins 100% untouched (HTTP 200)'
    );

    const badRes = await api('POST', '/auth/login', {
      body: { email: 'unknown.user@painterp.test', password: 'WrongPassword' }
    });
    assert(badRes.status === 401, 'Invalid / unknown credentials strictly rejected (HTTP 401)');

    let tokenVerifyThrew = false;
    try {
      await verifyFirebaseIdToken('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmb3JnZWQifQ.invalid');
    } catch {
      tokenVerifyThrew = true;
    }
    assert(tokenVerifyThrew, 'Firebase RS256 ID token verifier rejects forged/non-RS256 tokens');

    // 2. Firebase Dealer Login (UID-Anchored + Zero Password Storage)
    console.log('\n2. Mall Dealer SSO Login (UID-Anchored & Zero Password Storage)');
    const dlrLogin = await api('POST', '/auth/login', {
      body: { email: 'mall.dealer@naturetreemall.test', password: 'MallUser@123' }
    });
    const dlrToken = dlrLogin.data?.data?.token;
    const dlrUserDoc = await User.findOne({ firebaseUid: 'fb_mock_uid_dlr_101' }).select('+passwordHash').lean();
    const dlrMapping = await ExternalSellerMapping.findOne({
      sourceSystem: 'MALL_APP',
      externalEntityType: 'DEALER',
      externalId: 'fb_mock_uid_dlr_101'
    }).lean();

    assert(
      dlrLogin.status === 200 &&
        Boolean(dlrToken) &&
        dlrLogin.data?.data?.user?.role === 'DEALER' &&
        Boolean(dlrMapping),
      'Dealer authenticated & linked via verified UID (fb_mock_uid_dlr_101) without duplicate registration'
    );
    assert(
      dlrUserDoc?.authProvider === 'FIREBASE_MALL' && !dlrUserDoc?.passwordHash,
      'Password Storage Security: Dealer User has authProvider=FIREBASE_MALL and ZERO passwordHash in MongoDB'
    );

    const dlrOrdersRes = await api('GET', '/integrations/mall/dealer/orders', { token: dlrToken });
    assert(
      dlrOrdersRes.status === 200 &&
        (dlrOrdersRes.data?.data || []).some((o) => o.externalOrderId === 'MALL-HIST-DLR-9001'),
      'Dealer accesses synced Mall Order History (MALL-HIST-DLR-9001)'
    );

    // 3. Firebase Distributor Login (UID-Anchored + Zero Password Storage)
    console.log('\n3. Mall Distributor SSO Login (UID-Anchored & Zero Password Storage)');
    const dstLogin = await api('POST', '/auth/login', {
      body: { email: 'mall.distributor@naturetreemall.test', password: 'MallUser@123' }
    });
    const dstToken = dstLogin.data?.data?.token;
    const dstUserDoc = await User.findOne({ firebaseUid: 'fb_mock_uid_dst_201' }).select('+passwordHash').lean();
    const dstMapping = await ExternalSellerMapping.findOne({
      sourceSystem: 'MALL_APP',
      externalEntityType: 'DISTRIBUTOR',
      externalId: 'fb_mock_uid_dst_201'
    }).lean();

    assert(
      dstLogin.status === 200 &&
        Boolean(dstToken) &&
        dstLogin.data?.data?.user?.role === 'DISTRIBUTOR' &&
        Boolean(dstMapping),
      'Distributor authenticated & linked via verified UID (fb_mock_uid_dst_201) without duplicate registration'
    );
    assert(
      dstUserDoc?.authProvider === 'FIREBASE_MALL' && !dstUserDoc?.passwordHash,
      'Password Storage Security: Distributor User has authProvider=FIREBASE_MALL and ZERO passwordHash in MongoDB'
    );

    const dstOrdersRes = await api('GET', '/integrations/mall/distributor/orders', { token: dstToken });
    assert(
      dstOrdersRes.status === 200 &&
        (dstOrdersRes.data?.data || []).some((o) => o.externalOrderId === 'MALL-HIST-DST-9002'),
      'Distributor accesses synced Mall Order History (MALL-HIST-DST-9002)'
    );

    // 4. Role Eligibility & Tenant Isolation
    console.log('\n4. Role Eligibility & Tenant Isolation');
    const custReject = await api('POST', '/auth/login', {
      body: { email: 'mall.customer@naturetreemall.test', password: 'MallUser@123' }
    });
    assert(custReject.status === 403, 'Ineligible Mall role (CUSTOMER) strictly rejected (HTTP 403)');

    const dlrBlockDist = await api('GET', '/integrations/mall/distributor/orders', { token: dlrToken });
    const dlrBlockComp = await api('GET', '/integrations/mall/company/orders', { token: dlrToken });
    const dstBlockDlr = await api('GET', '/integrations/mall/dealer/orders', { token: dstToken });
    const dstBlockComp = await api('GET', '/integrations/mall/company/orders', { token: dstToken });
    assert(
      dlrBlockDist.status === 403 &&
        dlrBlockComp.status === 403 &&
        dstBlockDlr.status === 403 &&
        dstBlockComp.status === 403,
      'Tenant Isolation: Dealer & Distributor strictly blocked from cross-role/Company routes (403)'
    );

    // 5. Repeat Login & Duplicate Account Prevention
    console.log('\n5. Repeat Login, Wrong Password & Duplicate Prevention');
    const wrongPassRes = await api('POST', '/auth/login', {
      body: { email: 'mall.dealer@naturetreemall.test', password: 'WrongPassword!' }
    });
    assert(wrongPassRes.status === 401, 'Linked FIREBASE_MALL user with wrong password rejected (401)');

    const dlrLogin2 = await api('POST', '/auth/login', {
      body: { email: 'mall.dealer@naturetreemall.test', password: 'MallUser@123' }
    });
    const dlrUserCount = await User.countDocuments({ firebaseUid: 'fb_mock_uid_dlr_101' });
    const dlrMapCount = await ExternalSellerMapping.countDocuments({ externalId: 'fb_mock_uid_dlr_101' });
    const dlrOrderCount = await ExternalOrder.countDocuments({ externalOrderId: 'MALL-HIST-DLR-9001' });

    assert(
      dlrLogin2.status === 200 && dlrUserCount === 1 && dlrMapCount === 1 && dlrOrderCount === 1,
      'Duplicate Prevention: Repeat login reuses exact UID mapping (User=1, Mapping=1, Order=1)'
    );
  } finally {
    console.log('\nCleaning up temporary Firebase SSO mock test records...');
    await cleanupTestMockAccounts();
    await mongoose.disconnect();
  }

  console.log('\n===========================================================================');
  console.log(`  RESULT: ${passed} passed, ${failed} failed`);
  console.log('===========================================================================\n');
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Firebase SSO verification crashed:', err);
  process.exit(1);
});
