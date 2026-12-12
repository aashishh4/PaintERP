import http from 'node:http';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { Seller } from '../src/models/Seller.js';
import { User } from '../src/models/User.js';
import { ExternalSellerMapping } from '../src/models/ExternalSellerMapping.js';
import { NtpPartnerDirectory } from '../src/models/NtpPartnerDirectory.js';
import { setNtpDirectoryMockForTests } from '../src/services/firebaseAdminService.js';
import {
  syncNtpPartnerDirectory,
  linkDirectoryRecordOnSsoLogin
} from '../src/services/ntpPartnerDirectoryService.js';
import { attemptMallGoogleAutoLinkLogin } from '../src/services/mallSsoService.js';
import { USER_ROLES } from '../src/constants/roles.js';

let passed = 0;
let failed = 0;

function assert(cond, label, details = '') {
  if (cond) {
    console.log(`  [PASS] ${label}`);
    passed += 1;
  } else {
    console.error(`  [FAIL] ${label}${details ? ` — ${details}` : ''}`);
    failed += 1;
  }
}

const signToken = (user) =>
  jwt.sign(
    {
      userId: user._id.toString(),
      role: user.role,
      sellerId: user.sellerId ? user.sellerId.toString() : null
    },
    ENV.JWT_SECRET,
    { expiresIn: '1h' }
  );

async function httpRequest(baseUrl, method, path, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, data: json };
}

async function run() {
  const mongoUri = process.env.MONGODB_URI || ENV.MONGODB_URI;
  await mongoose.connect(mongoUri);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  const ts = Date.now();
  const dealerUid = `test_uid_dealer_${ts}`;
  const distUid = `test_uid_dist_${ts}`;
  const newDealerUid = `test_uid_new_dealer_${ts}`;
  const pendingUid = `test_uid_pending_${ts}`;

  const dealerEmail = `ntp.dir.dealer.${ts}@example.test`;
  const distEmail = `ntp.dir.dist.${ts}@example.test`;
  const newDealerEmail = `ntp.dir.newdealer.${ts}@example.test`;
  const pendingEmail = `ntp.dir.pending.${ts}@example.test`;
  const localCollisionEmail = `ntp.dir.local.${ts}@example.test`;

  const createdSellerIds = [];
  const createdUserIds = [];
  const createdUids = [dealerUid, distUid, newDealerUid, pendingUid];

  try {
    // Seed a Company Admin + Manufacturer Seller
    const companySeller = await Seller.create({
      businessName: `NTP Dir Test Company ${ts}`,
      sellerType: 'MANUFACTURER',
      stateCode: '23',
      stateName: 'Madhya Pradesh',
      status: 'ACTIVE'
    });
    createdSellerIds.push(companySeller._id);

    const adminUser = await User.create({
      name: 'Test Company Admin',
      email: `ntp.dir.admin.${ts}@example.test`,
      passwordHash: '$2a$10$dummyhashfortestingonlyxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
      role: USER_ROLES.SUPER_ADMIN,
      sellerId: companySeller._id,
      status: 'ACTIVE',
      authProvider: 'LOCAL'
    });
    createdUserIds.push(adminUser._id);
    const adminToken = signToken(adminUser);

    // Seed an independent LOCAL dealer user (must NOT be auto-merged or affected)
    const localSeller = await Seller.create({
      businessName: `Local Paint Store ${ts}`,
      sellerType: 'DEALER',
      stateCode: '23',
      stateName: 'Madhya Pradesh',
      status: 'ACTIVE'
    });
    createdSellerIds.push(localSeller._id);

    const localUser = await User.create({
      name: 'Local Existing Dealer',
      email: localCollisionEmail,
      passwordHash: '$2a$10$dummyhashfortestingonlyxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
      role: USER_ROLES.DEALER,
      sellerId: localSeller._id,
      status: 'ACTIVE',
      authProvider: 'LOCAL'
    });
    createdUserIds.push(localUser._id);
    const localToken = signToken(localUser);

    // ------------------------------------------------------------------
    // TEST 1 & 2: Existing NTP Dealer & Distributor appear WITHOUT PaintERP login
    // ------------------------------------------------------------------
    console.log('\n--- Test 1 & 2: NTP Dealer & Distributor appear without PaintERP login ---');
    setNtpDirectoryMockForTests([
      {
        firebaseUid: dealerUid,
        ntpEmail: dealerEmail,
        name: 'Maa Narmada NTP Dealer',
        companyName: 'Maa Narmada Paints',
        mobile: '9800001111',
        ntpRole: 'DEALER',
        district: 'Bhopal',
        state: 'Madhya Pradesh',
        ntpApprovalStatus: 'APPROVED',
        isApproved: true,
        disabled: false,
        providers: ['google.com', 'password']
      },
      {
        firebaseUid: distUid,
        ntpEmail: distEmail,
        name: 'Central MP Distributor',
        companyName: 'Central MP Distributors',
        mobile: '9800002222',
        ntpRole: 'DISTRIBUTOR',
        district: 'Indore',
        state: 'Madhya Pradesh',
        ntpApprovalStatus: 'APPROVED',
        isApproved: true,
        disabled: false,
        providers: ['google.com']
      },
      {
        firebaseUid: pendingUid,
        ntpEmail: pendingEmail,
        name: 'Pending NTP Applicant',
        mobile: '9800003333',
        ntpRole: 'DEALER',
        district: 'Ujjain',
        state: 'Madhya Pradesh',
        ntpApprovalStatus: 'PENDING',
        isApproved: false,
        disabled: false,
        providers: ['google.com']
      }
    ]);

    const syncRes = await httpRequest(baseUrl, 'POST', '/integrations/mall/company/ntp-partners/sync', {
      token: adminToken,
      body: { pageSize: 500 }
    });
    assert(syncRes.status === 200, 'POST /company/ntp-partners/sync returns 200', JSON.stringify(syncRes.data));
    assert(syncRes.data?.data?.totalFetched === 3, `Synced 3 NTP partner records (got ${syncRes.data?.data?.totalFetched})`);

    const listRes = await httpRequest(
      baseUrl,
      'GET',
      `/integrations/mall/company/ntp-partners?search=${ts}`,
      { token: adminToken }
    );
    assert(listRes.status === 200, 'GET /company/ntp-partners returns 200');
    const records = listRes.data?.data?.partners || [];
    const foundDealer = records.find((r) => r.firebaseUid === dealerUid);
    const foundDist = records.find((r) => r.firebaseUid === distUid);
    const foundPending = records.find((r) => r.firebaseUid === pendingUid);

    assert(
      foundDealer && foundDealer.ntpRole === 'DEALER' && foundDealer.loginStatus === 'NOT_LOGGED_IN',
      'Existing NTP Dealer appears without PaintERP login (NOT_LOGGED_IN)'
    );
    assert(
      foundDist && foundDist.ntpRole === 'DISTRIBUTOR' && foundDist.loginStatus === 'NOT_LOGGED_IN',
      'Existing NTP Distributor appears without PaintERP login (NOT_LOGGED_IN)'
    );
    assert(
      foundPending && foundPending.ntpApprovalStatus === 'PENDING',
      'Pending NTP account appears with PENDING approval status'
    );

    // ------------------------------------------------------------------
    // TEST 3 & 4: New NTP account appears on sync & Repeat sync creates NO duplicates
    // ------------------------------------------------------------------
    console.log('\n--- Test 3 & 4: Incremental sync & zero duplicates on repeat sync ---');
    setNtpDirectoryMockForTests([
      {
        firebaseUid: dealerUid,
        ntpEmail: dealerEmail,
        name: 'Maa Narmada NTP Dealer',
        mobile: '9800001111',
        ntpRole: 'DEALER',
        district: 'Bhopal',
        state: 'Madhya Pradesh',
        ntpApprovalStatus: 'APPROVED',
        isApproved: true,
        disabled: false,
        providers: ['google.com']
      },
      {
        firebaseUid: distUid,
        ntpEmail: distEmail,
        name: 'Central MP Distributor',
        mobile: '9800002222',
        ntpRole: 'DISTRIBUTOR',
        district: 'Indore',
        state: 'Madhya Pradesh',
        ntpApprovalStatus: 'APPROVED',
        isApproved: true,
        disabled: false,
        providers: ['google.com']
      },
      {
        firebaseUid: pendingUid,
        ntpEmail: pendingEmail,
        name: 'Pending NTP Applicant',
        mobile: '9800003333',
        ntpRole: 'DEALER',
        district: 'Ujjain',
        state: 'Madhya Pradesh',
        ntpApprovalStatus: 'PENDING',
        isApproved: false,
        disabled: false,
        providers: ['google.com']
      },
      {
        firebaseUid: newDealerUid,
        ntpEmail: newDealerEmail,
        name: 'New NTP Dealer',
        mobile: '9800004444',
        ntpRole: 'DEALER',
        district: 'Jabalpur',
        state: 'Madhya Pradesh',
        ntpApprovalStatus: 'APPROVED',
        isApproved: true,
        disabled: false,
        providers: ['google.com']
      }
    ]);

    const secondSync = await syncNtpPartnerDirectory();
    assert(secondSync.createdCount === 1, `New NTP account created (${secondSync.createdCount})`);
    assert(secondSync.updatedCount === 3, `Existing 3 NTP records updated without duplicates (${secondSync.updatedCount})`);

    // Repeat identical sync
    const thirdSync = await syncNtpPartnerDirectory();
    assert(thirdSync.createdCount === 0, 'Repeat sync creates 0 duplicates');
    const dbCount = await NtpPartnerDirectory.countDocuments({
      firebaseUid: { $in: createdUids }
    });
    assert(dbCount === 4, `Exactly 4 directory documents exist in MongoDB (got ${dbCount})`);

    // ------------------------------------------------------------------
    // TEST 5 & 7: Firebase UID mapping & Google SSO links directory record
    // ------------------------------------------------------------------
    console.log('\n--- Test 5 & 7: Firebase UID mapping & SSO directory linking ---');
    const ssoSeller = await Seller.create({
      businessName: 'Maa Narmada Paints',
      sellerType: 'DEALER',
      stateCode: '23',
      stateName: 'Madhya Pradesh',
      status: 'ACTIVE'
    });
    createdSellerIds.push(ssoSeller._id);

    const ssoUser = await User.create({
      name: 'Maa Narmada NTP Dealer',
      email: dealerEmail,
      role: USER_ROLES.DEALER,
      sellerId: ssoSeller._id,
      status: 'ACTIVE',
      authProvider: 'FIREBASE_MALL',
      firebaseUid: dealerUid
    });
    createdUserIds.push(ssoUser._id);

    await linkDirectoryRecordOnSsoLogin({
      firebaseUid: dealerUid,
      user: ssoUser,
      seller: ssoSeller,
      ntpProfile: {
        email: dealerEmail,
        name: 'Maa Narmada NTP Dealer',
        role: 'DEALER',
        district: 'Bhopal',
        stateName: 'Madhya Pradesh',
        approvalStatus: 'APPROVED'
      }
    });

    const linkedDoc = await NtpPartnerDirectory.findOne({ firebaseUid: dealerUid }).lean();
    assert(
      linkedDoc &&
        linkedDoc.loginStatus === 'LOGGED_IN' &&
        String(linkedDoc.paintErpUserId) === String(ssoUser._id) &&
        String(linkedDoc.paintErpSellerId) === String(ssoSeller._id),
      'SSO login links directory record by Firebase UID and marks LOGGED_IN'
    );

    // ------------------------------------------------------------------
    // TEST 6: LOCAL PaintERP users remain unaffected & never merged by email alone
    // ------------------------------------------------------------------
    console.log('\n--- Test 6: LOCAL PaintERP user isolation ---');
    const stillLocal = await User.findById(localUser._id).lean();
    assert(
      stillLocal && stillLocal.authProvider === 'LOCAL' && !stillLocal.firebaseUid,
      'Existing LOCAL PaintERP user remains unaffected with authProvider=LOCAL and no firebaseUid'
    );
    const localCollisionUid = `test_uid_collision_${ts}`;
    createdUids.push(localCollisionUid);
    setNtpDirectoryMockForTests([
      {
        firebaseUid: localCollisionUid,
        ntpEmail: localCollisionEmail,
        name: 'Collision Attempt User',
        ntpRole: 'DEALER',
        district: 'Bhopal',
        state: 'Madhya Pradesh',
        ntpApprovalStatus: 'APPROVED',
        isApproved: true,
        disabled: false,
        providers: ['google.com']
      }
    ]);
    await syncNtpPartnerDirectory();
    const collisionDir = await NtpPartnerDirectory.findOne({ firebaseUid: localCollisionUid }).lean();
    assert(
      collisionDir && collisionDir.loginStatus === 'NOT_LOGGED_IN' && !collisionDir.paintErpUserId,
      'Directory sync NEVER auto-links an existing LOCAL PaintERP user by email alone'
    );

    // ------------------------------------------------------------------
    // TEST 8: Unapproved accounts & RBAC security
    // ------------------------------------------------------------------
    console.log('\n--- Test 8: Unapproved account rejection & Company Admin RBAC ---');
    let unapprovedBlocked = false;
    try {
      await attemptMallGoogleAutoLinkLogin('mock_pending_google_token', '127.0.0.1', {
        googleVerifier: async () => ({
          email: pendingEmail,
          email_verified: true,
          sub: `sub_${pendingUid}`,
          name: 'Pending NTP Applicant'
        }),
        firebaseAdminVerifier: async () => ({
          uid: pendingUid,
          email: pendingEmail,
          disabled: false,
          providerData: [{ providerId: 'google.com', uid: `sub_${pendingUid}` }],
          firestoreProfile: {
            email: pendingEmail,
            role: 'DEALER',
            approvalStatus: 'PENDING',
            isApproved: false
          }
        })
      });
    } catch (err) {
      unapprovedBlocked = err?.statusCode === 403 || err?.statusCode === 401;
    }
    assert(unapprovedBlocked, 'Unapproved NTP account cannot authenticate into PaintERP');

    const dealerForbiddenGet = await httpRequest(
      baseUrl,
      'GET',
      '/integrations/mall/company/ntp-partners',
      { token: localToken }
    );
    assert(
      dealerForbiddenGet.status === 403,
      `Non-admin Dealer rejected on GET /company/ntp-partners with 403 (got ${dealerForbiddenGet.status})`
    );

    const dealerForbiddenPost = await httpRequest(
      baseUrl,
      'POST',
      '/integrations/mall/company/ntp-partners/sync',
      { token: localToken }
    );
    assert(
      dealerForbiddenPost.status === 403,
      `Non-admin Dealer rejected on POST /company/ntp-partners/sync with 403 (got ${dealerForbiddenPost.status})`
    );
  } finally {
    setNtpDirectoryMockForTests(null);
    await NtpPartnerDirectory.deleteMany({ firebaseUid: { $in: createdUids } });
    if (createdUserIds.length > 0) {
      await ExternalSellerMapping.deleteMany({ userId: { $in: createdUserIds } });
      await User.deleteMany({ _id: { $in: createdUserIds } });
    }
    if (createdSellerIds.length > 0) {
      await Seller.deleteMany({ _id: { $in: createdSellerIds } });
    }
    server.close();
    await mongoose.disconnect();
  }

  console.log(`\n=== Summary: ${passed} passed, ${failed} failed ===`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error('Fatal error in verifyNtpPartnerDirectorySync:', err);
  process.exit(1);
});
