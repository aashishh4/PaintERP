import fs from 'node:fs';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { User } from '../src/models/User.js';
import { Seller } from '../src/models/Seller.js';
import { ExternalSellerMapping } from '../src/models/ExternalSellerMapping.js';
import { ExternalOrder } from '../src/models/ExternalOrder.js';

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
  console.log('  PaintERP — Isolated 3 DEMO Accounts Setup & Mock/LOCAL Verification');
  console.log('===========================================================================\n');

  await mongoose.connect(
    process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/painterp_db'
  );
  await Promise.all([
    User.syncIndexes(),
    ExternalSellerMapping.syncIndexes(),
    ExternalOrder.syncIndexes()
  ]);

  // 1. Create or Login DEMO ADMIN (LOCAL PaintERP Auth, using rotated credential from gitignored file)
  console.log('1. DEMO ADMIN (demo.admin@painterp.local — LOCAL Auth)');
  const credPath = path.resolve(__dirname, 'E2E_TEST_CREDENTIALS.txt');
  let demoAdminPassword = '';
  if (fs.existsSync(credPath)) {
    const credText = fs.readFileSync(credPath, 'utf8');
    const match = credText.match(
      /--- ISOLATED DEMO ADMIN \(Rotated Credential\) ---[\s\S]*?Password:\s*(\S+)/
    );
    if (match) demoAdminPassword = match[1];
  }
  if (!demoAdminPassword) {
    throw new Error('Rotated DEMO ADMIN password not found in E2E_TEST_CREDENTIALS.txt');
  }

  let adminUser = await User.findOne({ email: 'demo.admin@painterp.local' }).lean();
  if (!adminUser) {
    const regRes = await api('POST', '/auth/register-seller', {
      body: {
        businessName: 'Demo PaintERP Admin Org',
        tradeName: 'Demo PaintERP Admin',
        sellerType: 'MANUFACTURER',
        gstin: '27AAACD8001A1Z5',
        address: { street: 'Demo Admin Park', city: 'Pune', state: 'Maharashtra', pincode: '411001' },
        adminName: 'Demo Admin',
        adminEmail: 'demo.admin@painterp.local',
        adminPhone: '9826991000',
        password: demoAdminPassword
      }
    });
    assert(regRes.status === 201, 'Created isolated DEMO ADMIN Seller & User via /auth/register-seller');
  } else {
    assert(true, 'DEMO ADMIN already exists in PaintERP (reused without duplicate)');
  }

  const adminLogin = await api('POST', '/auth/login', {
    body: { email: 'demo.admin@painterp.local', password: demoAdminPassword }
  });
  adminUser = await User.findOne({ email: 'demo.admin@painterp.local' }).select('+passwordHash').lean();
  assert(
    adminLogin.status === 200 &&
      adminUser?.authProvider === 'LOCAL' &&
      Boolean(adminUser?.passwordHash) &&
      adminUser?.role === 'MANUFACTURER',
    'DEMO ADMIN uses LOCAL authProvider with bcrypt password & MANUFACTURER role (HTTP 200)'
  );

  // 2. Create/Link & Test DEMO DEALER (FIREBASE_MALL Auth, Mock Mode)
  console.log('\n2. DEMO DEALER (demo.dealer@naturetreemall.test — FIREBASE_MALL Mock)');
  const dlrLogin = await api('POST', '/auth/login', {
    body: { email: 'demo.dealer@naturetreemall.test', password: 'MockFirebaseDealer@2026' }
  });
  const dlrToken = dlrLogin.data?.data?.token;
  const dlrUser = await User.findOne({ email: 'demo.dealer@naturetreemall.test' }).select('+passwordHash').lean();
  const dlrMap = await ExternalSellerMapping.findOne({
    sourceSystem: 'MALL_APP',
    externalEntityType: 'DEALER',
    externalId: 'fb_demo_uid_dealer_001'
  }).lean();

  assert(
    dlrLogin.status === 200 &&
      Boolean(dlrToken) &&
      dlrUser?.authProvider === 'FIREBASE_MALL' &&
      dlrUser?.firebaseUid === 'fb_demo_uid_dealer_001' &&
      Boolean(dlrMap),
    'DEMO DEALER linked via Firebase UID (fb_demo_uid_dealer_001) & issued PaintERP JWT'
  );
  assert(!dlrUser?.passwordHash, 'DEMO DEALER stores ZERO passwordHash in MongoDB');

  const dlrOrders = await api('GET', '/integrations/mall/dealer/orders', { token: dlrToken });
  assert(
    dlrOrders.status === 200 &&
      (dlrOrders.data?.data || []).some((o) => o.externalOrderId === 'NTP-DEMO-DLR-001'),
    'DEMO DEALER sees historical Mall order NTP-DEMO-DLR-001 (₹9,440)'
  );

  // 3. Create/Link & Test DEMO DISTRIBUTOR (FIREBASE_MALL Auth, Mock Mode)
  console.log('\n3. DEMO DISTRIBUTOR (demo.distributor@naturetreemall.test — FIREBASE_MALL Mock)');
  const dstLogin = await api('POST', '/auth/login', {
    body: { email: 'demo.distributor@naturetreemall.test', password: 'MockFirebaseDist@2026' }
  });
  const dstToken = dstLogin.data?.data?.token;
  const dstUser = await User.findOne({ email: 'demo.distributor@naturetreemall.test' }).select('+passwordHash').lean();
  const dstMap = await ExternalSellerMapping.findOne({
    sourceSystem: 'MALL_APP',
    externalEntityType: 'DISTRIBUTOR',
    externalId: 'fb_demo_uid_distributor_001'
  }).lean();

  assert(
    dstLogin.status === 200 &&
      Boolean(dstToken) &&
      dstUser?.authProvider === 'FIREBASE_MALL' &&
      dstUser?.firebaseUid === 'fb_demo_uid_distributor_001' &&
      Boolean(dstMap),
    'DEMO DISTRIBUTOR linked via Firebase UID (fb_demo_uid_distributor_001) & issued PaintERP JWT'
  );
  assert(!dstUser?.passwordHash, 'DEMO DISTRIBUTOR stores ZERO passwordHash in MongoDB');

  const dstOrders = await api('GET', '/integrations/mall/distributor/orders', { token: dstToken });
  assert(
    dstOrders.status === 200 &&
      (dstOrders.data?.data || []).some((o) => o.externalOrderId === 'NTP-DEMO-DST-001'),
    'DEMO DISTRIBUTOR sees historical Mall order NTP-DEMO-DST-001 (₹14,160)'
  );

  // 4. Role Permissions, Repeat Login & Duplicate Prevention
  console.log('\n4. Role Permissions, Repeat Login & Duplicate Prevention');
  const dlrCrossDist = await api('GET', '/integrations/mall/distributor/orders', { token: dlrToken });
  const dstCrossDlr = await api('GET', '/integrations/mall/dealer/orders', { token: dstToken });
  assert(
    dlrCrossDist.status === 403 && dstCrossDlr.status === 403,
    'Role isolation enforced: Dealer blocked from Distributor orders (403) & vice versa (403)'
  );

  await api('POST', '/auth/login', {
    body: { email: 'demo.dealer@naturetreemall.test', password: 'MockFirebaseDealer@2026' }
  });
  await api('POST', '/auth/login', {
    body: { email: 'demo.distributor@naturetreemall.test', password: 'MockFirebaseDist@2026' }
  });
  const dlrCount = await User.countDocuments({ firebaseUid: 'fb_demo_uid_dealer_001' });
  const dstCount = await User.countDocuments({ firebaseUid: 'fb_demo_uid_distributor_001' });
  const dlrMapCount = await ExternalSellerMapping.countDocuments({ externalId: 'fb_demo_uid_dealer_001' });
  const dstMapCount = await ExternalSellerMapping.countDocuments({ externalId: 'fb_demo_uid_distributor_001' });
  assert(
    dlrCount === 1 && dstCount === 1 && dlrMapCount === 1 && dstMapCount === 1,
    'Duplicate prevention verified on repeat logins (User=1, Mapping=1 for each UID)'
  );

  // 5. Existing LOCAL Login Regression
  console.log('\n5. Existing LOCAL Login Regression');
  const [saRes, locDstRes, locDlrRes] = await Promise.all([
    api('POST', '/auth/login', { body: { email: 'admin@painterp.com', password: 'admin123' } }),
    api('POST', '/auth/login', { body: { email: 'distributor.test@painterp.local', password: 'Test@123456' } }),
    api('POST', '/auth/login', { body: { email: 'dealer.test@painterp.local', password: 'Test@123456' } })
  ]);
  assert(
    saRes.status === 200 && locDstRes.status === 200 && locDlrRes.status === 200,
    'Existing PaintERP LOCAL logins (SUPER_ADMIN, DISTRIBUTOR, DEALER) passed regression'
  );

  await mongoose.disconnect();
  console.log('\n===========================================================================');
  console.log(`  RESULT: ${passed} passed, ${failed} failed`);
  console.log('===========================================================================\n');
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('DEMO Setup & Verification crashed:', err);
  process.exit(1);
});
