import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { NtpPartnerDirectory } from '../src/models/NtpPartnerDirectory.js';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { ENV } from '../src/config/env.js';
import { ApiError } from '../src/utils/apiError.js';
import { User } from '../src/models/User.js';
import { Seller } from '../src/models/Seller.js';
import { Party } from '../src/models/Party.js';
import { ExternalSellerMapping } from '../src/models/ExternalSellerMapping.js';
import { ExternalOrder } from '../src/models/ExternalOrder.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { AccountGroup } from '../src/models/AccountGroup.js';
import { AccountLedger } from '../src/models/AccountLedger.js';
import { setGoogleOAuthCertsOverrideForTests } from '../src/services/mallAppClient.js';
import { setFirebaseAdminMockForTests } from '../src/services/firebaseAdminService.js';

let passed = 0;
let failed = 0;

function assert(cond, label) {
  if (cond) {
    console.log(`  [PASS] ${label}`);
    passed += 1;
  } else {
    console.error(`  [FAIL] ${label}`);
    failed += 1;
  }
}

async function cleanupTestRecords(emails, uids) {
  const users = await User.find({
    $or: [{ email: { $in: emails } }, { firebaseUid: { $in: uids } }],
  })
    .select('_id sellerId')
    .lean();
  const sellerIds = users.map((u) => u.sellerId).filter(Boolean);

  await ExternalOrder.deleteMany({
    $or: [{ dealerSellerId: { $in: sellerIds } }, { distributorSellerId: { $in: sellerIds } }],
  });
  await ExternalSellerMapping.deleteMany({ externalId: { $in: uids } });
  await NtpPartnerDirectory.deleteMany({ firebaseUid: { $in: uids } });
  if (users.length) {
    await AuditLog.deleteMany({ userId: { $in: users.map((u) => u._id) } });
  }
  if (sellerIds.length) {
    await Party.deleteMany({ linkedSellerId: { $in: sellerIds } });
    await AccountLedger.deleteMany({ sellerId: { $in: sellerIds } });
    await AccountGroup.deleteMany({ sellerId: { $in: sellerIds } });
    await Seller.deleteMany({ _id: { $in: sellerIds } });
  }
  await User.deleteMany({
    $or: [{ email: { $in: emails } }, { firebaseUid: { $in: uids } }],
  });
}

async function run() {
  console.log('\n===========================================================================');
  console.log('  PaintERP — HTTP End-to-End Google Mall SSO Security & Integration Suite');
  console.log('===========================================================================\n');

  assert(
    ENV.MALL_CLIENT_MODE === 'mock',
    `MALL_CLIENT_MODE is mock (actual: ${ENV.MALL_CLIENT_MODE})`
  );

  await mongoose.connect(ENV.MONGODB_URI);
  await Promise.all([
    User.syncIndexes(),
    ExternalSellerMapping.syncIndexes(),
    ExternalOrder.syncIndexes(),
  ]);

  const testEmails = [
    'http.dealer@naturetreemall.test',
    'http.dist@naturetreemall.test',
    'http.concurrent@naturetreemall.test',
    'http.unlinked@naturetreemall.test',
    'http.unapproved@naturetreemall.test',
    'http.missing@naturetreemall.test',
    'http.local.dealer@painterp.test',
    'http.local.dist@painterp.test',
  ];
  const testUids = [
    'fb_http_uid_dlr_1',
    'fb_http_uid_dst_1',
    'fb_http_uid_conc_1',
    'fb_http_uid_unapproved_1',
    'fb_http_uid_mismatch_2',
    'fb_http_uid_local_collision',
  ];
  await cleanupTestRecords(testEmails, testUids);

  // Seed isolated temporary LOCAL Dealer & Distributor fixtures (restores self-contained test isolation)
  const localDistSeller = await Seller.create({
    businessName: 'HTTP Test Local Distributor',
    sellerType: 'DISTRIBUTOR',
    stateCode: '23',
    stateName: 'Madhya Pradesh',
    status: 'ACTIVE',
  });
  await User.create({
    name: 'HTTP Local Distributor',
    email: 'http.local.dist@painterp.test',
    passwordHash: 'Distributor@2026#Secure',
    role: 'DISTRIBUTOR',
    sellerId: localDistSeller._id,
    status: 'ACTIVE',
    authProvider: 'LOCAL',
  });

  const localDealerSeller = await Seller.create({
    businessName: 'HTTP Test Local Dealer',
    sellerType: 'DEALER',
    stateCode: '23',
    stateName: 'Madhya Pradesh',
    status: 'ACTIVE',
  });
  await User.create({
    name: 'HTTP Local Dealer',
    email: 'http.local.dealer@painterp.test',
    passwordHash: 'Dealer@2026#Secure',
    role: 'DEALER',
    sellerId: localDealerSeller._id,
    status: 'ACTIVE',
    authProvider: 'LOCAL',
  });

  // Ephemeral RSA-2048 keys for real RS256 Google ID token signing & verification
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const { privateKey: wrongPrivateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const kid = 'test-google-http-kid-1';
  const publicJwk = crypto.createPublicKey(publicKey).export({ format: 'jwk' });
  setGoogleOAuthCertsOverrideForTests({
    keys: [{ ...publicJwk, kid, alg: 'RS256', use: 'sig' }],
  });

  // Simulated read-only Firebase Admin user directory (never creates/modifies users)
  const firebaseDirectory = {
    'http.dealer@naturetreemall.test': {
      uid: 'fb_http_uid_dlr_1',
      disabled: false,
      providerData: [{ providerId: 'google.com', uid: 'gsub-http-dlr-1' }],
      profile: {
        firebaseUid: 'fb_http_uid_dlr_1',
        role: 'DEALER',
        isApproved: true,
        approvalStatus: 'APPROVED',
        name: 'HTTP Test Dealer',
        email: 'http.dealer@naturetreemall.test',
        phone: '9826880001',
        businessName: 'HTTP Test Dealer Paints',
        tradeName: 'HTTP Test Dealer Paints',
        gstin: '',
        stateCode: '23',
        stateName: 'Madhya Pradesh',
        address: {},
      },
    },
    'http.dist@naturetreemall.test': {
      uid: 'fb_http_uid_dst_1',
      disabled: false,
      providerData: [{ providerId: 'google.com', uid: 'gsub-http-dst-1' }],
      profile: {
        firebaseUid: 'fb_http_uid_dst_1',
        role: 'DISTRIBUTOR',
        isApproved: true,
        approvalStatus: 'APPROVED',
        name: 'HTTP Test Distributor',
        email: 'http.dist@naturetreemall.test',
        phone: '9826880002',
        businessName: 'HTTP Test Distributor Agency',
        tradeName: 'HTTP Test Distributor Agency',
        gstin: '',
        stateCode: '23',
        stateName: 'Madhya Pradesh',
        address: {},
      },
    },
    'http.concurrent@naturetreemall.test': {
      uid: 'fb_http_uid_conc_1',
      disabled: false,
      providerData: [{ providerId: 'google.com', uid: 'gsub-http-conc-1' }],
      profile: {
        firebaseUid: 'fb_http_uid_conc_1',
        role: 'DEALER',
        isApproved: true,
        approvalStatus: 'APPROVED',
        name: 'Concurrent Dealer',
        email: 'http.concurrent@naturetreemall.test',
        phone: '9826880003',
        businessName: 'Concurrent Paint Store',
        tradeName: 'Concurrent Paint Store',
        gstin: '',
        stateCode: '23',
        stateName: 'Madhya Pradesh',
        address: {},
      },
    },
    'http.unlinked@naturetreemall.test': {
      uid: 'fb_http_uid_unlinked_1',
      disabled: false,
      providerData: [{ providerId: 'password', uid: 'http.unlinked@naturetreemall.test' }],
      profile: null,
    },
    'http.unapproved@naturetreemall.test': {
      uid: 'fb_http_uid_unapproved_1',
      disabled: false,
      providerData: [{ providerId: 'google.com', uid: 'gsub-http-unapproved-1' }],
      profile: {
        firebaseUid: 'fb_http_uid_unapproved_1',
        role: 'DEALER',
        isApproved: false,
        approvalStatus: 'PENDING',
        name: 'Pending Dealer',
        email: 'http.unapproved@naturetreemall.test',
        phone: '9826880004',
        businessName: 'Pending Paint Store',
        stateCode: '23',
        stateName: 'Madhya Pradesh',
        address: {},
      },
    },
    'http.local.dealer@painterp.test': {
      uid: 'fb_http_uid_local_collision',
      disabled: false,
      providerData: [{ providerId: 'google.com', uid: 'gsub-local-collision' }],
      profile: {
        firebaseUid: 'fb_http_uid_local_collision',
        role: 'DEALER',
        isApproved: true,
        approvalStatus: 'APPROVED',
        name: 'Collision Attempt',
        email: 'http.local.dealer@painterp.test',
        phone: '9827100001',
        businessName: 'Collision Paints',
        stateCode: '23',
        stateName: 'Madhya Pradesh',
        address: {},
      },
    },
  };

  setFirebaseAdminMockForTests(async ({ verifiedEmail, googleSub }) => {
    const rec = firebaseDirectory[verifiedEmail];
    if (!rec || rec.disabled) {
      throw ApiError.forbidden('Google account is not linked to an approved Nature Tree Mall account.');
    }
    const gp = rec.providerData.find((p) => p.providerId === 'google.com');
    if (!gp || gp.uid !== googleSub || !rec.profile) {
      throw ApiError.forbidden('Google account is not linked to an approved Nature Tree Mall account.');
    }
    return {
      verifiedUid: rec.uid,
      verifiedEmail,
      profile: rec.profile,
    };
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  const apiJson = async (path, opts = {}) => {
    const res = await fetch(`${baseUrl}${path}`, {
      ...opts,
      headers: {
        'Content-Type': 'application/json',
        ...(opts.headers || {}),
      },
    });
    const body = await res.json().catch(() => ({}));
    return { status: res.status, body };
  };

  const signGoogleJwt = (claims, opts = {}) =>
    jwt.sign(claims, opts.key || privateKey, {
      algorithm: 'RS256',
      keyid: kid,
      audience: opts.audience || ENV.GOOGLE_WEB_CLIENT_ID,
      issuer: opts.issuer || 'https://accounts.google.com',
      expiresIn: opts.expiresIn || '10m',
    });

  try {
    // 1. Valid RS256 Google JWT -> Dealer HTTP login + /auth/me
    const dealerJwt = signGoogleJwt({
      sub: 'gsub-http-dlr-1',
      email: 'http.dealer@naturetreemall.test',
      email_verified: true,
      name: 'HTTP Test Dealer',
    });
    const dealerRes = await apiJson('/auth/google-mall', {
      method: 'POST',
      body: JSON.stringify({ googleIdToken: dealerJwt, clientType: 'mobile' }),
    });
    const dealerMe = await apiJson('/auth/me', {
      headers: { Authorization: `Bearer ${dealerRes.body?.data?.token}` },
    });
    assert(
      dealerRes.status === 200 &&
        dealerRes.body?.data?.user?.role === 'DEALER' &&
        dealerMe.status === 200,
      `1. HTTP RS256 Dealer login & /auth/me succeeded (HTTP ${dealerRes.status} / ${dealerMe.status})`
    );

    // 2. Valid RS256 Google JWT -> Distributor HTTP login
    const distJwt = signGoogleJwt({
      sub: 'gsub-http-dst-1',
      email: 'http.dist@naturetreemall.test',
      email_verified: true,
      name: 'HTTP Test Distributor',
    });
    const distRes = await apiJson('/auth/google-mall', {
      method: 'POST',
      body: JSON.stringify({ googleIdToken: distJwt, clientType: 'mobile' }),
    });
    assert(
      distRes.status === 200 && distRes.body?.data?.user?.role === 'DISTRIBUTOR',
      `2. HTTP RS256 Distributor login succeeded (HTTP ${distRes.status})`
    );

    // 3. Wrong OAuth audience (HTTP 401)
    const wrongAudJwt = signGoogleJwt(
      { sub: 'gsub-http-dlr-1', email: 'http.dealer@naturetreemall.test', email_verified: true },
      { audience: 'wrong-client.apps.googleusercontent.com' }
    );
    const wrongAudRes = await apiJson('/auth/google-mall', {
      method: 'POST',
      body: JSON.stringify({ googleIdToken: wrongAudJwt, clientType: 'mobile' }),
    });
    assert(wrongAudRes.status === 401, `3. Wrong OAuth audience rejected over HTTP (HTTP ${wrongAudRes.status})`);

    // 4. Invalid signature (HTTP 401)
    const badSigJwt = signGoogleJwt(
      { sub: 'gsub-http-dlr-1', email: 'http.dealer@naturetreemall.test', email_verified: true },
      { key: wrongPrivateKey }
    );
    const badSigRes = await apiJson('/auth/google-mall', {
      method: 'POST',
      body: JSON.stringify({ googleIdToken: badSigJwt, clientType: 'mobile' }),
    });
    assert(badSigRes.status === 401, `4. Invalid RS256 signature rejected over HTTP (HTTP ${badSigRes.status})`);

    // 5. Expired token (HTTP 401)
    const expJwt = signGoogleJwt(
      { sub: 'gsub-http-dlr-1', email: 'http.dealer@naturetreemall.test', email_verified: true },
      { expiresIn: '-10s' }
    );
    const expRes = await apiJson('/auth/google-mall', {
      method: 'POST',
      body: JSON.stringify({ googleIdToken: expJwt, clientType: 'mobile' }),
    });
    assert(expRes.status === 401, `5. Expired RS256 token rejected over HTTP (HTTP ${expRes.status})`);

    // 6. Unverified email (HTTP 401)
    const unverifiedJwt = signGoogleJwt({
      sub: 'gsub-http-dlr-1',
      email: 'http.dealer@naturetreemall.test',
      email_verified: false,
    });
    const unverifiedRes = await apiJson('/auth/google-mall', {
      method: 'POST',
      body: JSON.stringify({ googleIdToken: unverifiedJwt, clientType: 'mobile' }),
    });
    assert(unverifiedRes.status === 401, `6. Unverified email rejected over HTTP (HTTP ${unverifiedRes.status})`);

    // 7. Wrong Google sub (HTTP 403)
    const wrongSubJwt = signGoogleJwt({
      sub: 'gsub-attacker-mismatch',
      email: 'http.dealer@naturetreemall.test',
      email_verified: true,
    });
    const wrongSubRes = await apiJson('/auth/google-mall', {
      method: 'POST',
      body: JSON.stringify({ googleIdToken: wrongSubJwt, clientType: 'mobile' }),
    });
    assert(wrongSubRes.status === 403, `7. Mismatched Google sub rejected over HTTP (HTTP ${wrongSubRes.status})`);

    // 8. Missing Firebase user (HTTP 403, zero User created)
    const missingJwt = signGoogleJwt({
      sub: 'gsub-missing',
      email: 'http.missing@naturetreemall.test',
      email_verified: true,
    });
    const missingRes = await apiJson('/auth/google-mall', {
      method: 'POST',
      body: JSON.stringify({ googleIdToken: missingJwt, clientType: 'mobile' }),
    });
    const missingUser = await User.findOne({ email: 'http.missing@naturetreemall.test' }).lean();
    assert(
      missingRes.status === 403 && !missingUser,
      `8. Missing Firebase user rejected (HTTP ${missingRes.status}, zero User created)`
    );

    // 9. Missing google.com provider (HTTP 403, zero User created)
    const noGoogleJwt = signGoogleJwt({
      sub: 'gsub-unlinked',
      email: 'http.unlinked@naturetreemall.test',
      email_verified: true,
    });
    const noGoogleRes = await apiJson('/auth/google-mall', {
      method: 'POST',
      body: JSON.stringify({ googleIdToken: noGoogleJwt, clientType: 'mobile' }),
    });
    const noGoogleUser = await User.findOne({ email: 'http.unlinked@naturetreemall.test' }).lean();
    assert(
      noGoogleRes.status === 403 && !noGoogleUser,
      `9. Missing google.com provider rejected (HTTP ${noGoogleRes.status}, zero User created)`
    );

    // 10. UID mismatch with existing PaintERP mapping (HTTP 409)
    firebaseDirectory['http.dealer@naturetreemall.test'].uid = 'fb_http_uid_mismatch_2';
    const uidMismatchRes = await apiJson('/auth/google-mall', {
      method: 'POST',
      body: JSON.stringify({ googleIdToken: dealerJwt, clientType: 'mobile' }),
    });
    firebaseDirectory['http.dealer@naturetreemall.test'].uid = 'fb_http_uid_dlr_1';
    assert(
      uidMismatchRes.status === 409,
      `10. Firebase UID mismatch against PaintERP mapping rejected (HTTP ${uidMismatchRes.status})`
    );

    // 11. LOCAL email collision over HTTP (409) & zero passwordHash stored on FIREBASE_MALL user
    const localColJwt = signGoogleJwt({
      sub: 'gsub-local-collision',
      email: 'http.local.dealer@painterp.test',
      email_verified: true,
    });
    const localColRes = await apiJson('/auth/google-mall', {
      method: 'POST',
      body: JSON.stringify({ googleIdToken: localColJwt, clientType: 'mobile' }),
    });
    const untouchedLocalDealer = await User.findOne({ email: 'http.local.dealer@painterp.test' })
      .select('+passwordHash')
      .lean();
    const fbDealerDoc = await User.findOne({ firebaseUid: 'fb_http_uid_dlr_1' })
      .select('+passwordHash')
      .lean();
    assert(
      localColRes.status === 409 &&
        untouchedLocalDealer?.authProvider === 'LOCAL' &&
        !untouchedLocalDealer?.firebaseUid &&
        !fbDealerDoc?.passwordHash &&
        fbDealerDoc?.authProvider === 'FIREBASE_MALL',
      `11. LOCAL email collision blocked over HTTP (HTTP ${localColRes.status}) & zero passwordHash stored`
    );

    // 12. Unapproved & Disabled Firestore status variants (all rejected 403)
    const statusVariants = [
      { label: 'approvalStatus=pending', patch: { isApproved: true, approvalStatus: 'pending' } },
      { label: 'approvalStatus=PENDING_APPROVAL', patch: { isApproved: true, approvalStatus: 'PENDING_APPROVAL' } },
      { label: 'approvalStatus=rejected', patch: { isApproved: true, approvalStatus: 'rejected' } },
      { label: 'approvalStatus=BLOCKED', patch: { isApproved: true, approvalStatus: 'BLOCKED' } },
      { label: 'approvalStatus=deactivated', patch: { isApproved: true, approvalStatus: 'deactivated' } },
      { label: 'isApproved=false', patch: { isApproved: false, approvalStatus: 'Approved' } },
      { label: 'isActive=false', patch: { isApproved: true, approvalStatus: 'Approved', isActive: false } },
      { label: 'disabled=true', patch: { isApproved: true, approvalStatus: 'Approved', disabled: true } },
    ];
    for (const variant of statusVariants) {
      firebaseDirectory['http.unapproved@naturetreemall.test'].profile = {
        ...firebaseDirectory['http.unapproved@naturetreemall.test'].profile,
        isActive: true,
        disabled: false,
        ...variant.patch,
      };
      const vJwt = signGoogleJwt({
        sub: 'gsub-http-unapproved-1',
        email: 'http.unapproved@naturetreemall.test',
        email_verified: true,
      });
      const vRes = await apiJson('/auth/google-mall', {
        method: 'POST',
        body: JSON.stringify({ googleIdToken: vJwt, clientType: 'mobile' }),
      });
      assert(vRes.status === 403, `12. Rejected ${variant.label} over HTTP (HTTP ${vRes.status})`);
    }

    // 13. Concurrent first-time login & E11000 duplicate-key recovery
    const concJwt = signGoogleJwt({
      sub: 'gsub-http-conc-1',
      email: 'http.concurrent@naturetreemall.test',
      email_verified: true,
    });
    const concResponses = await Promise.all([
      apiJson('/auth/google-mall', {
        method: 'POST',
        body: JSON.stringify({ googleIdToken: concJwt, clientType: 'mobile' }),
      }),
      apiJson('/auth/google-mall', {
        method: 'POST',
        body: JSON.stringify({ googleIdToken: concJwt, clientType: 'mobile' }),
      }),
      apiJson('/auth/google-mall', {
        method: 'POST',
        body: JSON.stringify({ googleIdToken: concJwt, clientType: 'mobile' }),
      }),
    ]);
    const concUsers = await User.countDocuments({ firebaseUid: 'fb_http_uid_conc_1' });
    const concMaps = await ExternalSellerMapping.countDocuments({
      sourceSystem: 'MALL_APP',
      externalId: 'fb_http_uid_conc_1',
    });
    assert(
      concResponses.every((r) => r.status === 200) && concUsers === 1 && concMaps === 1,
      `13. Concurrent logins recovered cleanly (statuses: ${concResponses.map((r) => r.status).join(',')}, User=${concUsers}, Mapping=${concMaps})`
    );

    // 14. Existing LOCAL login regression
    const localAdmin = await apiJson('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@painterp.com', password: 'admin123' }),
    });
    const localDist = await apiJson('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'http.local.dist@painterp.test',
        password: 'Distributor@2026#Secure',
        clientType: 'mobile',
      }),
    });
    const localDealer = await apiJson('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: 'http.local.dealer@painterp.test',
        password: 'Dealer@2026#Secure',
        clientType: 'mobile',
      }),
    });
    assert(
      localAdmin.status === 200 && localDist.status === 200 && localDealer.status === 200,
      '14. Existing LOCAL login regression passed (SUPER_ADMIN, DISTRIBUTOR, DEALER)'
    );

    // 15. Rate-limit HTTP integration test on POST /api/v1/auth/google-mall (LOCAL login remains unthrottled)
    let rateLimitRes = null;
    for (let i = 0; i < 35; i += 1) {
      const r = await apiJson('/auth/google-mall', {
        method: 'POST',
        body: JSON.stringify({ googleIdToken: wrongAudJwt, clientType: 'mobile' }),
      });
      if (r.status === 429) {
        rateLimitRes = r;
        break;
      }
    }
    const localAfterRateLimit = await apiJson('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@painterp.com', password: 'admin123' }),
    });
    assert(
      rateLimitRes?.status === 429 &&
        rateLimitRes?.body?.message === 'Too many authentication attempts. Please try again later.' &&
        localAfterRateLimit.status === 200,
      `15. Google SSO rate limit enforced (HTTP ${rateLimitRes?.status}) while LOCAL login remained unthrottled (HTTP ${localAfterRateLimit.status})`
    );
  } finally {
    setFirebaseAdminMockForTests(null);
    setGoogleOAuthCertsOverrideForTests(null);
    await cleanupTestRecords(testEmails, testUids);
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
  }

  console.log('\n===========================================================================');
  console.log(`  RESULT: ${passed} passed, ${failed} failed`);
  console.log('===========================================================================\n');
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
