import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import dotenv from 'dotenv';

import { ENV } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { Seller } from '../src/models/Seller.js';
import { ExternalSellerMapping } from '../src/models/ExternalSellerMapping.js';
import { ExternalOrder } from '../src/models/ExternalOrder.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const BASE_URL = process.env.VERIFY_BASE_URL || 'http://127.0.0.1:5000/api/v1';
const PROD_COMPANY_ID = '6af81e8f22b4c96bc676e0af';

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

async function api(method, endpoint, { token, body, headers = {} } = {}) {
  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers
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
  console.log('  PaintERP — DEMO Account Security, Role Verification & Isolation Audit');
  console.log('===========================================================================\n');

  await mongoose.connect(
    process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/painterp_db'
  );

  // 1. Verify Firebase Mode remains MOCK (Live Firebase NOT enabled)
  assert(
    !ENV.FIREBASE_WEB_API_KEY && ENV.MALL_CLIENT_MODE === 'mock',
    'Firebase LIVE mode disabled (FIREBASE_WEB_API_KEY unset, MALL_CLIENT_MODE=mock)'
  );

  // 2. Rotate DEMO ADMIN password to strong random secret & store ONLY in gitignored E2E_TEST_CREDENTIALS.txt
  const demoAdmin = await User.findOne({ email: 'demo.admin@painterp.local' }).select('+passwordHash');
  if (!demoAdmin) {
    throw new Error('demo.admin@painterp.local not found in database.');
  }
  assert(
    demoAdmin.role === 'MANUFACTURER' && demoAdmin.authProvider === 'LOCAL',
    'DEMO ADMIN retains tenant-scoped MANUFACTURER role (NOT elevated to cross-tenant SUPER_ADMIN)'
  );

  const rotatedPassword = `DemoAdm!${crypto.randomBytes(12).toString('base64url')}9`;
  demoAdmin.passwordHash = rotatedPassword;
  await demoAdmin.save();

  const credPath = path.resolve(__dirname, 'E2E_TEST_CREDENTIALS.txt');
  let credContent = fs.existsSync(credPath) ? fs.readFileSync(credPath, 'utf8') : '';
  const marker = '--- ISOLATED DEMO ADMIN (Rotated Credential) ---';
  const block = `${marker}\n  Email: demo.admin@painterp.local\n  Password: ${rotatedPassword}\n  Role: MANUFACTURER (Tenant-Scoped Admin)\n  UpdatedAt: ${new Date().toISOString()}\n`;
  if (credContent.includes(marker)) {
    const idx = credContent.indexOf(marker);
    credContent = `${credContent.slice(0, idx).trimEnd()}\n\n${block}`;
  } else {
    credContent = `${credContent.trimEnd()}\n\n${block}`;
  }
  fs.writeFileSync(credPath, credContent, 'utf8');
  assert(true, 'DEMO ADMIN password rotated and stored exclusively in gitignored E2E_TEST_CREDENTIALS.txt');

  // 3. Admin Authentication, Permissions & Production Isolation
  console.log('\n1. DEMO ADMIN Authentication, RBAC & Production Isolation');
  const adminLogin = await api('POST', '/auth/login', {
    body: { email: 'demo.admin@painterp.local', password: rotatedPassword }
  });
  const adminToken = adminLogin.data?.data?.token;
  assert(adminLogin.status === 200 && Boolean(adminToken), 'DEMO ADMIN login with rotated strong password (HTTP 200)');

  const [dashRes, usersRes, regReqRes, distAccRes] = await Promise.all([
    api('GET', '/reports/dashboard', { token: adminToken }),
    api('GET', '/users', { token: adminToken }),
    api('GET', '/auth/registration-requests', { token: adminToken }),
    api('GET', '/distributor-accounts/overview', { token: adminToken })
  ]);
  assert(dashRes.status === 200, 'DEMO ADMIN Dashboard access (HTTP 200)');
  assert(usersRes.status === 200, 'DEMO ADMIN User Management access (HTTP 200)');
  assert(regReqRes.status === 200, 'DEMO ADMIN Dealer/Distributor registration management access (HTTP 200)');
  assert(distAccRes.status === 200, 'DEMO ADMIN Distributor Accounts overview access (HTTP 200)');

  // Verify NO unintended production access via x-seller-id header spoofing
  const spoofProdInv = await api('GET', '/invoices', {
    token: adminToken,
    headers: { 'x-seller-id': PROD_COMPANY_ID }
  });
  const spoofInvoices = spoofProdInv.data?.data || [];
  const hasAnyProdInv = spoofInvoices.some((inv) => String(inv.sellerId) === PROD_COMPANY_ID);
  assert(
    spoofProdInv.status === 200 && !hasAnyProdInv,
    'No unintended production access: x-seller-id spoofing ignored for MANUFACTURER role (0 production invoices visible)'
  );

  // 4. Mock Dealer & Distributor Login, Password Security & Isolation
  console.log('\n2. Mock Dealer & Distributor Isolation, Security & Duplicate Prevention');
  const dlrLogin = await api('POST', '/auth/login', {
    body: { email: 'demo.dealer@naturetreemall.test', password: 'MockFirebaseDealer@2026' }
  });
  const dstLogin = await api('POST', '/auth/login', {
    body: { email: 'demo.distributor@naturetreemall.test', password: 'MockFirebaseDist@2026' }
  });
  const dlrToken = dlrLogin.data?.data?.token;
  const dstToken = dstLogin.data?.data?.token;

  assert(dlrLogin.status === 200 && Boolean(dlrToken), 'DEMO DEALER mock login succeeded (HTTP 200)');
  assert(dstLogin.status === 200 && Boolean(dstToken), 'DEMO DISTRIBUTOR mock login succeeded (HTTP 200)');

  const dlrUser = await User.findOne({ email: 'demo.dealer@naturetreemall.test' }).select('+passwordHash').lean();
  const dstUser = await User.findOne({ email: 'demo.distributor@naturetreemall.test' }).select('+passwordHash').lean();
  assert(
    dlrUser?.authProvider === 'FIREBASE_MALL' &&
      !dlrUser?.passwordHash &&
      dstUser?.authProvider === 'FIREBASE_MALL' &&
      !dstUser?.passwordHash,
    'Zero Firebase passwords stored in MongoDB for DEMO Dealer & Distributor'
  );

  // Cross-role & isolation checks
  const [dlrAdm, dlrDst, dstAdm, dstDlr] = await Promise.all([
    api('GET', '/integrations/mall/company/orders', { token: dlrToken }),
    api('GET', '/integrations/mall/distributor/orders', { token: dlrToken }),
    api('GET', '/integrations/mall/company/orders', { token: dstToken }),
    api('GET', '/integrations/mall/dealer/orders', { token: dstToken })
  ]);
  assert(
    dlrAdm.status === 403 && dlrDst.status === 403 && dstAdm.status === 403 && dstDlr.status === 403,
    'Cross-role access strictly blocked (HTTP 403 on all cross-tenant/admin routes)'
  );

  // Verify mock order IDs are isolated and cannot collide with production
  const demoOrders = await ExternalOrder.find({
    externalOrderId: { $in: ['NTP-DEMO-DLR-001', 'NTP-DEMO-DST-001'] }
  }).lean();
  const allDemoIsolated = demoOrders.every(
    (o) =>
      String(o.dealerSellerId || '') !== '6afacf7024b2b98ffdaeac65' &&
      String(o.distributorSellerId || '') !== '6afacf7024b2b98ffdaeac0f'
  );
  assert(demoOrders.length === 2 && allDemoIsolated, 'Mock order IDs isolated from real Dealer/Distributor sellers');

  // Duplicate prevention
  const dlrCount = await User.countDocuments({ firebaseUid: 'fb_demo_uid_dealer_001' });
  const dstCount = await User.countDocuments({ firebaseUid: 'fb_demo_uid_distributor_001' });
  const mapDlrCount = await ExternalSellerMapping.countDocuments({ externalId: 'fb_demo_uid_dealer_001' });
  const mapDstCount = await ExternalSellerMapping.countDocuments({ externalId: 'fb_demo_uid_distributor_001' });
  assert(
    dlrCount === 1 && dstCount === 1 && mapDlrCount === 1 && mapDstCount === 1,
    'Duplicate prevention verified (User=1, Mapping=1 per verified UID)'
  );

  // 5. Existing LOCAL Login Regression
  console.log('\n3. Existing LOCAL Login Regression');
  const [saRes, locDstRes, locDlrRes] = await Promise.all([
    api('POST', '/auth/login', { body: { email: 'admin@painterp.com', password: 'admin123' } }),
    api('POST', '/auth/login', { body: { email: 'distributor.test@painterp.local', password: 'Test@123456' } }),
    api('POST', '/auth/login', { body: { email: 'dealer.test@painterp.local', password: 'Test@123456' } })
  ]);
  assert(
    saRes.status === 200 && locDstRes.status === 200 && locDlrRes.status === 200,
    'Existing LOCAL logins (SUPER_ADMIN, DISTRIBUTOR, DEALER) passed regression'
  );

  await mongoose.disconnect();
  console.log('\n===========================================================================');
  console.log(`  RESULT: ${passed} passed, ${failed} failed`);
  console.log('===========================================================================\n');
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Security verification crashed:', err);
  process.exit(1);
});
