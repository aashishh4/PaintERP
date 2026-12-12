import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { ENV } from '../config/env.js';
import { ApiError } from '../utils/apiError.js';
import {
  fetchReadOnlyMallOrdersForUser,
  getFirebaseAdminMockForTests,
  isMallProfileEligible,
  normalizeFirestoreProfile,
  verifyExistingGoogleLinkedFirebaseUser
} from './firebaseAdminService.js';

const UNIFORM_GOOGLE_DENIAL_MSG =
  'Google account is not linked to an approved Nature Tree Mall account.';

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const GOOGLE_OAUTH_CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';

let cachedCerts = null;
let cachedCertsExpiresAt = 0;
let cachedOAuthCerts = null;
let cachedOAuthCertsExpiresAt = 0;
let googleOAuthCertsOverrideForTests = null;

export function setGoogleOAuthCertsOverrideForTests(certsMap) {
  if (ENV.NODE_ENV === 'production' || ENV.MALL_CLIENT_MODE !== 'mock') {
    throw new Error('Test cert overrides are strictly forbidden outside non-production mock mode.');
  }
  googleOAuthCertsOverrideForTests = certsMap || null;
}

/**
 * Isolated offline mock directory (used ONLY when FIREBASE_WEB_API_KEY is unset and MALL_CLIENT_MODE === 'mock').
 */
const MOCK_MALL_USERS = [
  {
    firebaseUid: 'fb_mock_uid_dlr_101',
    googleSub: 'google-sub-dlr-101',
    role: 'DEALER',
    isApproved: true,
    googleLinked: true,
    name: 'Ramesh Verma',
    email: 'mall.dealer@naturetreemall.test',
    phone: '9826990001',
    password: 'MallUser@123',
    businessName: 'Verma Colour World (Mall)',
    tradeName: 'Verma Colour World',
    gstin: '23AAACV1001A1Z5',
    stateCode: '23',
    stateName: 'Madhya Pradesh',
    address: {
      street: '14, New Market Road',
      city: 'Bhopal',
      district: 'Bhopal',
      state: 'Madhya Pradesh',
      pincode: '462003'
    },
    orders: [
      {
        externalOrderId: 'MALL-HIST-DLR-9001',
        externalOrderNumber: 'NT-MALL-26-9001',
        orderDate: '2026-11-10T10:30:00.000Z',
        status: 'DELIVERED',
        paymentStatus: 'CAPTURED',
        paymentMode: 'UPI',
        gatewayProvider: 'RAZORPAY',
        gatewayPaymentId: 'pay_mock_dlr_9001',
        items: [
          {
            externalLineId: 'L1',
            externalProductId: 'MALL-SKU-APEX-20L',
            skuCode: 'NT-APEX-20L',
            productName: 'Royal Apex Weatherproof Exterior Emulsion',
            packSize: '20L',
            shadeCode: 'NT-101',
            shadeName: 'Pure Ivory',
            hsnCode: '3209',
            quantity: 5,
            unitPrice: 2000,
            discountPercent: 0,
            gstRate: 18
          }
        ],
        totals: {
          currency: 'INR',
          taxableTotal: 10000,
          cgstTotal: 900,
          sgstTotal: 900,
          igstTotal: 0,
          grandTotal: 11800
        }
      }
    ]
  },
  {
    firebaseUid: 'fb_mock_uid_dst_201',
    googleSub: 'google-sub-dst-201',
    role: 'DISTRIBUTOR',
    isApproved: true,
    googleLinked: true,
    name: 'Sandeep Tiwari',
    email: 'mall.distributor@naturetreemall.test',
    phone: '9826990002',
    password: 'MallUser@123',
    businessName: 'Tiwari Paint Agency (Mall)',
    tradeName: 'Tiwari Paint Agency',
    gstin: '23AAACT2002B1Z8',
    stateCode: '23',
    stateName: 'Madhya Pradesh',
    address: {
      street: '88, Loha Mandi',
      city: 'Indore',
      district: 'Indore',
      state: 'Madhya Pradesh',
      pincode: '452001'
    },
    orders: [
      {
        externalOrderId: 'MALL-HIST-DST-9002',
        externalOrderNumber: 'NT-MALL-26-9002',
        orderDate: '2026-11-12T14:15:00.000Z',
        status: 'DISPATCHED',
        paymentStatus: 'CAPTURED',
        paymentMode: 'NEFT',
        gatewayProvider: 'RAZORPAY',
        gatewayPaymentId: 'pay_mock_dst_9002',
        items: [
          {
            externalLineId: 'L1',
            externalProductId: 'MALL-SKU-PRIMER-20L',
            skuCode: 'NT-PRM-20L',
            productName: 'Nature Tree Exterior Wall Primer',
            packSize: '20L',
            shadeCode: 'WHITE',
            shadeName: 'Base White',
            hsnCode: '3209',
            quantity: 10,
            unitPrice: 1500,
            discountPercent: 0,
            gstRate: 18
          }
        ],
        totals: {
          currency: 'INR',
          taxableTotal: 15000,
          cgstTotal: 1350,
          sgstTotal: 1350,
          igstTotal: 0,
          grandTotal: 17700
        }
      }
    ]
  },
  {
    firebaseUid: 'fb_demo_uid_dealer_001',
    role: 'DEALER',
    isApproved: true,
    googleLinked: true,
    name: 'Demo Mall Dealer',
    email: 'demo.dealer@naturetreemall.test',
    phone: '9826991001',
    password: 'MockFirebaseDealer@2026',
    businessName: 'Demo Mall Dealer Enterprise',
    tradeName: 'Demo Mall Dealer',
    gstin: '27AAACD9001A1Z5',
    stateCode: '27',
    stateName: 'Maharashtra',
    address: {
      street: '101, Demo Market',
      city: 'Pune',
      district: 'Pune',
      state: 'Maharashtra',
      pincode: '411001'
    },
    orders: [
      {
        externalOrderId: 'NTP-DEMO-DLR-001',
        externalOrderNumber: 'NT-26-DEMO-001',
        orderDate: '2026-12-01T09:00:00.000Z',
        status: 'DELIVERED',
        paymentStatus: 'CAPTURED',
        paymentMode: 'UPI',
        gatewayProvider: 'RAZORPAY',
        gatewayPaymentId: 'pay_demo_dlr_001',
        items: [
          {
            externalLineId: 'L1',
            externalProductId: 'NTP-SKU-001',
            skuCode: 'NT-APEX-20L',
            productName: 'Nature Tree Apex Exterior 20L',
            packSize: '20L',
            shadeCode: 'NT-101',
            shadeName: 'Ivory',
            hsnCode: '3209',
            quantity: 4,
            unitPrice: 2000,
            discountPercent: 0,
            gstRate: 18
          }
        ],
        totals: {
          currency: 'INR',
          taxableTotal: 8000,
          cgstTotal: 720,
          sgstTotal: 720,
          igstTotal: 0,
          grandTotal: 9440
        }
      }
    ]
  },
  {
    firebaseUid: 'fb_demo_uid_distributor_001',
    role: 'DISTRIBUTOR',
    isApproved: true,
    name: 'Demo Mall Distributor',
    email: 'demo.distributor@naturetreemall.test',
    phone: '9826991002',
    password: 'MockFirebaseDist@2026',
    businessName: 'Demo Mall Distributor Agency',
    tradeName: 'Demo Mall Distributor',
    gstin: '27AAACD9002B1Z5',
    stateCode: '27',
    stateName: 'Maharashtra',
    address: {
      street: '202, Demo Hub',
      city: 'Nagpur',
      district: 'Nagpur',
      state: 'Maharashtra',
      pincode: '440001'
    },
    orders: [
      {
        externalOrderId: 'NTP-DEMO-DST-001',
        externalOrderNumber: 'NT-26-DEMO-002',
        orderDate: '2026-12-02T11:30:00.000Z',
        status: 'DISPATCHED',
        paymentStatus: 'CAPTURED',
        paymentMode: 'NEFT',
        gatewayProvider: 'RAZORPAY',
        gatewayPaymentId: 'pay_demo_dst_001',
        items: [
          {
            externalLineId: 'L1',
            externalProductId: 'NTP-SKU-002',
            skuCode: 'NT-PRM-20L',
            productName: 'Nature Tree Wall Primer 20L',
            packSize: '20L',
            shadeCode: 'WHITE',
            shadeName: 'White',
            hsnCode: '3209',
            quantity: 8,
            unitPrice: 1500,
            discountPercent: 0,
            gstRate: 18
          }
        ],
        totals: {
          currency: 'INR',
          taxableTotal: 12000,
          cgstTotal: 1080,
          sgstTotal: 1080,
          igstTotal: 0,
          grandTotal: 14160
        }
      }
    ]
  },
  {
    firebaseUid: 'fb_mock_uid_cust_301',
    role: 'CUSTOMER',
    isApproved: true,
    googleLinked: true,
    name: 'Retail Customer',
    email: 'mall.customer@naturetreemall.test',
    phone: '9826990003',
    password: 'MallUser@123',
    businessName: 'Retail Customer',
    gstin: '',
    stateCode: '23',
    stateName: 'Madhya Pradesh',
    address: {},
    orders: []
  },
  {
    firebaseUid: 'fb_mock_uid_unlinked_401',
    role: 'DEALER',
    isApproved: true,
    googleLinked: false,
    name: 'Unlinked Mall Dealer',
    email: 'unlinked.dealer@naturetreemall.test',
    phone: '9826990004',
    password: 'MallUser@123',
    businessName: 'Unlinked Paints',
    gstin: '',
    stateCode: '23',
    stateName: 'Madhya Pradesh',
    address: {},
    orders: []
  },
  {
    firebaseUid: 'fb_mock_uid_unapproved_501',
    role: 'DEALER',
    isApproved: false,
    approvalStatus: 'PENDING',
    googleLinked: true,
    name: 'Pending Mall Dealer',
    email: 'unapproved.dealer@naturetreemall.test',
    phone: '9826990005',
    password: 'MallUser@123',
    businessName: 'Pending Paints',
    gstin: '',
    stateCode: '23',
    stateName: 'Madhya Pradesh',
    address: {},
    orders: []
  }
];

async function getGooglePublicCerts() {
  const now = Date.now();
  if (cachedCerts && now < cachedCertsExpiresAt) {
    return cachedCerts;
  }

  const res = await fetch(GOOGLE_CERTS_URL, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) {
    throw new Error(`Failed to fetch Google Firebase public keys (${res.status}).`);
  }
  const certs = await res.json();
  const cacheControl = res.headers.get('cache-control') || '';
  const match = cacheControl.match(/max-age=(\d+)/i);
  const ttlSec = match ? Math.max(60, Number(match[1])) : 3600;

  cachedCerts = certs;
  cachedCertsExpiresAt = now + ttlSec * 1000;
  return certs;
}

/**
 * Cryptographically verifies a Firebase ID token (RS256) against Google's official x509 certificates,
 * enforcing project audience & issuer (`nature-tree`).
 */
export async function verifyFirebaseIdToken(idToken) {
  const decodedComplete = jwt.decode(idToken, { complete: true });
  if (!decodedComplete || !decodedComplete.header || decodedComplete.header.alg !== 'RS256') {
    throw new Error('Invalid Firebase ID token algorithm.');
  }

  const kid = decodedComplete.header.kid;
  if (!kid) {
    throw new Error('Firebase ID token missing key ID (kid).');
  }

  const certs = await getGooglePublicCerts();
  const cert = certs[kid];
  if (!cert) {
    throw new Error(`Unknown Firebase ID token signing key (${kid}).`);
  }

  const projectId = ENV.FIREBASE_PROJECT_ID;
  const decoded = jwt.verify(idToken, cert, {
    algorithms: ['RS256'],
    audience: projectId,
    issuer: `https://securetoken.google.com/${projectId}`
  });

  const verifiedUid = String(decoded.sub || decoded.user_id || '').trim();
  const verifiedEmail = String(decoded.email || '').trim().toLowerCase();
  if (!verifiedUid || !verifiedEmail) {
    throw new Error('Verified Firebase ID token missing sub or email.');
  }

  return {
    verifiedUid,
    verifiedEmail,
    emailVerified: Boolean(decoded.email_verified),
    decoded
  };
}

async function getGoogleOAuthCerts() {
  const now = Date.now();
  if (cachedOAuthCerts && now < cachedOAuthCertsExpiresAt) {
    return cachedOAuthCerts;
  }

  const res = await fetch(GOOGLE_OAUTH_CERTS_URL, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) {
    throw new Error(`Failed to fetch Google OAuth2 public keys (${res.status}).`);
  }
  const certs = await res.json();
  const cacheControl = res.headers.get('cache-control') || '';
  const match = cacheControl.match(/max-age=(\d+)/i);
  const ttlSec = match ? Math.max(60, Number(match[1])) : 3600;

  cachedOAuthCerts = certs;
  cachedOAuthCertsExpiresAt = now + ttlSec * 1000;
  return certs;
}

/**
 * Cryptographically verifies a Google OAuth ID token (RS256) against Google's OAuth2 certs,
 * enforcing issuer, OAuth audience, expiry, and verified email.
 */
export async function verifyGoogleIdToken(googleIdToken, options = {}) {
  const token = String(googleIdToken || '').trim();
  if (!token) {
    throw ApiError.badRequest('Google ID token is required.');
  }

  const decodedComplete = jwt.decode(token, { complete: true });
  if (!decodedComplete || !decodedComplete.header || decodedComplete.header.alg !== 'RS256') {
    throw ApiError.unauthorized('Invalid Google ID token format or algorithm.');
  }

  const kid = decodedComplete.header.kid;
  if (!kid) {
    throw ApiError.unauthorized('Google ID token missing key ID (kid).');
  }

  const certs =
    options.certsOverride ||
    (ENV.NODE_ENV !== 'production' && ENV.MALL_CLIENT_MODE === 'mock'
      ? googleOAuthCertsOverrideForTests
      : null) ||
    (await getGoogleOAuthCerts());
  const certOrKey = certs?.[kid] || (Array.isArray(certs?.keys) ? certs.keys.find((k) => k.kid === kid) : null);
  if (!certOrKey) {
    throw ApiError.unauthorized(`Unknown Google ID token signing key (${kid}).`);
  }

  const expectedAudience = String(options.expectedAudience || ENV.GOOGLE_WEB_CLIENT_ID || '').trim();
  if (!expectedAudience) {
    throw new ApiError(503, 'GOOGLE_WEB_CLIENT_ID is not configured on the server.');
  }

  const verifyKey =
    certOrKey && typeof certOrKey === 'object' && certOrKey.kty
      ? crypto.createPublicKey({ key: certOrKey, format: 'jwk' })
      : certOrKey;

  let decoded;
  try {
    decoded = jwt.verify(token, verifyKey, {
      algorithms: ['RS256'],
      audience: expectedAudience,
      issuer: ['accounts.google.com', 'https://accounts.google.com']
    });
  } catch (err) {
    throw ApiError.unauthorized(`Invalid or expired Google ID token: ${err.message}`);
  }

  if (decoded.email_verified !== true) {
    throw ApiError.unauthorized('Google account email is not verified.');
  }

  const googleSub = String(decoded.sub || '').trim();
  const verifiedEmail = String(decoded.email || '').trim().toLowerCase();
  if (!googleSub || !verifiedEmail) {
    throw ApiError.unauthorized('Verified Google ID token missing subject or email.');
  }

  return {
    googleSub,
    verifiedEmail,
    name: String(decoded.name || verifiedEmail.split('@')[0]).trim(),
    decoded
  };
}

function parseFirestoreValue(v) {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) {
    const vals = v.arrayValue?.values || [];
    return vals.map(parseFirestoreValue);
  }
  if ('mapValue' in v) {
    const fields = v.mapValue?.fields || {};
    const obj = {};
    for (const [k, val] of Object.entries(fields)) {
      obj[k] = parseFirestoreValue(val);
    }
    return obj;
  }
  return null;
}

function parseFirestoreDoc(docJson) {
  const fields = docJson?.fields || {};
  const result = {};
  for (const [k, val] of Object.entries(fields)) {
    result[k] = parseFirestoreValue(val);
  }
  return result;
}

/**
 * Fetches the authenticated user's profile from Cloud Firestore using their verified Firebase ID token
 * (strictly obeying Firestore Security Rules `ownsUserDocument(email)`).
 */
async function fetchFirestoreUserProfile({ idToken, verifiedUid, verifiedEmail }) {
  const projectId = ENV.FIREBASE_PROJECT_ID;
  const candidateDocIds = [verifiedEmail, verifiedUid];

  for (const docId of candidateDocIds) {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/users/${encodeURIComponent(docId)}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
      signal: AbortSignal.timeout(8000)
    });

    if (res.status === 404) continue;
    if (res.status === 403 || res.status === 401) {
      throw new Error(`Firestore permission denied (${res.status}) reading user profile.`);
    }
    if (!res.ok) {
      throw new Error(`Firestore profile lookup failed (${res.status}).`);
    }

    const rawDoc = await res.json();
    const data = parseFirestoreDoc(rawDoc);

    // Ensure document UID (when present) matches verified Firebase UID
    if (data.uid && String(data.uid).trim() !== verifiedUid) {
      throw new Error('Firestore profile UID mismatch with verified Firebase token.');
    }

    return normalizeFirestoreProfile(data, { verifiedUid, verifiedEmail });
  }

  return null;
}

function findMockUser(identifier, password) {
  const cleanId = String(identifier || '').trim().toLowerCase();
  const digits = cleanId.replace(/\D/g, '');
  return MOCK_MALL_USERS.find((u) => {
    const emailMatch = u.email.toLowerCase() === cleanId;
    const phoneMatch = digits.length >= 10 && u.phone.endsWith(digits.slice(-10));
    return (emailMatch || phoneMatch) && u.password === password;
  });
}

/**
 * Authenticates a Mall Dealer/Distributor against Firebase Authentication (or offline mock in test mode),
 * cryptographically verifies the Firebase ID token, and retrieves the Firestore profile by verified UID.
 */
export async function authenticateMallUser(identifier, password) {
  if (!ENV.MALL_SSO_ENABLED) {
    return null;
  }

  // 1. Live Firebase Authentication Mode (never falls back to mock)
  if (
    ENV.NODE_ENV === 'production' ||
    ENV.MALL_CLIENT_MODE === 'firebase' ||
    (ENV.FIREBASE_WEB_API_KEY && ENV.MALL_CLIENT_MODE !== 'mock')
  ) {
    if (!ENV.FIREBASE_WEB_API_KEY) {
      throw new ApiError(
        503,
        'Firebase Mall SSO is enabled but FIREBASE_WEB_API_KEY is not configured on the server.'
      );
    }
    const email = String(identifier || '').trim().toLowerCase();
    if (!email.includes('@')) {
      // Firebase signInWithPassword requires email
      return null;
    }

    const authUrl = `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(ENV.FIREBASE_WEB_API_KEY)}`;
    const authRes = await fetch(authUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
      signal: AbortSignal.timeout(8000)
    });

    if (!authRes.ok) {
      return null;
    }

    const authJson = await authRes.json();
    if (!authJson?.idToken) {
      return null;
    }

    const { verifiedUid, verifiedEmail } = await verifyFirebaseIdToken(authJson.idToken);
    let profile = null;
    try {
      profile = await fetchFirestoreUserProfile({
        idToken: authJson.idToken,
        verifiedUid,
        verifiedEmail
      });
    } catch (fsErr) {
      return {
        source: 'FIREBASE',
        verifiedUid,
        verifiedEmail,
        idToken: authJson.idToken,
        profile: null,
        ineligibleReason: fsErr.message || 'Unable to read Firestore user profile.'
      };
    }

    if (!profile) {
      return {
        source: 'FIREBASE',
        verifiedUid,
        verifiedEmail,
        idToken: authJson.idToken,
        profile: null,
        ineligibleReason: 'Firestore user profile not found.'
      };
    }

    if (!['DEALER', 'DISTRIBUTOR'].includes(profile.role)) {
      return {
        source: 'FIREBASE',
        verifiedUid,
        verifiedEmail,
        idToken: authJson.idToken,
        profile,
        ineligibleReason: `Role "${profile.role || 'UNKNOWN'}" is not eligible for PaintERP Mall SSO (only DEALER and DISTRIBUTOR allowed).`
      };
    }

    if (!profile.isApproved || ['REJECTED', 'BLOCKED', 'DEACTIVATED'].includes(profile.approvalStatus)) {
      return {
        source: 'FIREBASE',
        verifiedUid,
        verifiedEmail,
        idToken: authJson.idToken,
        profile,
        ineligibleReason: 'Your Nature Tree Mall account is not approved or is deactivated.'
      };
    }

    return {
      source: 'FIREBASE',
      verifiedUid,
      verifiedEmail,
      idToken: authJson.idToken,
      profile
    };
  }

  // 2. Offline Mock Mode (strictly blocked in production)
  if (ENV.MALL_CLIENT_MODE === 'mock' && ENV.NODE_ENV !== 'production') {
    const mock = findMockUser(identifier, password);
    if (!mock) return null;

    if (!['DEALER', 'DISTRIBUTOR'].includes(mock.role)) {
      return {
        source: 'MOCK',
        verifiedUid: mock.firebaseUid,
        verifiedEmail: mock.email,
        idToken: '',
        profile: { firebaseUid: mock.firebaseUid, role: mock.role, email: mock.email },
        ineligibleReason: `Role "${mock.role}" is not eligible for PaintERP Mall SSO (only DEALER and DISTRIBUTOR allowed).`
      };
    }

    return {
      source: 'MOCK',
      verifiedUid: mock.firebaseUid,
      verifiedEmail: mock.email,
      idToken: `mock_fb_idtok_${mock.firebaseUid}`,
      profile: {
        firebaseUid: mock.firebaseUid,
        role: mock.role,
        isApproved: mock.isApproved,
        name: mock.name,
        email: mock.email,
        phone: mock.phone,
        businessName: mock.businessName,
        tradeName: mock.tradeName,
        gstin: mock.gstin,
        stateCode: mock.stateCode,
        stateName: mock.stateName,
        address: mock.address
      }
    };
  }

  return null;
}

/**
 * Authenticates a Mall Dealer/Distributor using a verified Google ID token.
 * In LIVE mode:
 *  1. Cryptographically verifies Google ID token (RS256, iss, aud, exp, email_verified).
 *  2. Uses read-only Firebase Admin SDK (`getUserByEmail` + `providerData`) to confirm the
 *     existing Firebase user has `google.com` linked with matching `provider.uid === googleSub`.
 *  3. Never calls `accounts:createAuthUri` or `accounts:signInWithIdp` (zero Firebase user creation/mutation).
 */
export async function authenticateMallGoogleUser(googleIdToken, options = {}) {
  if (!ENV.MALL_SSO_ENABLED) {
    return null;
  }

  // 1. Live Firebase Read-Only Admin Mode (never falls back to mock)
  if (
    ENV.NODE_ENV === 'production' ||
    ENV.MALL_CLIENT_MODE === 'firebase' ||
    (ENV.FIREBASE_WEB_API_KEY && ENV.MALL_CLIENT_MODE !== 'mock')
  ) {
    if (!ENV.GOOGLE_WEB_CLIENT_ID) {
      throw new ApiError(
        503,
        'Google Mall SSO is enabled but GOOGLE_WEB_CLIENT_ID is not configured on the server.'
      );
    }

    const { googleSub, verifiedEmail } = await verifyGoogleIdToken(googleIdToken, options);
    const { verifiedUid, profile } = await verifyExistingGoogleLinkedFirebaseUser({
      verifiedEmail,
      googleSub
    });

    if (!isMallProfileEligible(profile)) {
      return {
        source: 'FIREBASE_GOOGLE',
        verifiedUid,
        verifiedEmail,
        idToken: '',
        profile: null,
        ineligibleReason: UNIFORM_GOOGLE_DENIAL_MSG
      };
    }

    return {
      source: 'FIREBASE_GOOGLE',
      verifiedUid,
      verifiedEmail,
      idToken: '',
      profile
    };
  }

  // 2. Offline Mock Mode (strictly blocked in production)
  if (ENV.MALL_CLIENT_MODE === 'mock' && ENV.NODE_ENV !== 'production') {
    const rawToken = String(googleIdToken || '').trim();
    let verifiedEmail = '';
    let googleSub = '';

    if (rawToken.startsWith('mock_google_idtok_')) {
      verifiedEmail = rawToken.replace('mock_google_idtok_', '').trim().toLowerCase();
      const matched = MOCK_MALL_USERS.find((u) => u.email.toLowerCase() === verifiedEmail);
      googleSub = matched?.googleSub || `mock-sub-${verifiedEmail}`;
    } else {
      const verified = await verifyGoogleIdToken(rawToken, options);
      verifiedEmail = verified.verifiedEmail;
      googleSub = verified.googleSub;
    }

    // If an integration test registered a mock Firebase Admin verifier, exercise it directly
    const mockAdminFn = getFirebaseAdminMockForTests();
    if (mockAdminFn) {
      const adminResult = await verifyExistingGoogleLinkedFirebaseUser({
        verifiedEmail,
        googleSub
      });
      const prof = adminResult?.profile
        ? normalizeFirestoreProfile(adminResult.profile, {
            verifiedUid: adminResult.verifiedUid,
            verifiedEmail: adminResult.verifiedEmail
          })
        : null;
      if (!isMallProfileEligible(prof)) {
        return {
          source: 'MOCK_GOOGLE',
          verifiedUid: adminResult?.verifiedUid || null,
          verifiedEmail,
          idToken: '',
          profile: null,
          ineligibleReason: UNIFORM_GOOGLE_DENIAL_MSG
        };
      }
      return {
        source: 'MOCK_GOOGLE',
        verifiedUid: adminResult.verifiedUid,
        verifiedEmail: adminResult.verifiedEmail,
        idToken: `mock_fb_idtok_${adminResult.verifiedUid}`,
        profile: prof
      };
    }

    const mock = MOCK_MALL_USERS.find((u) => u.email.toLowerCase() === verifiedEmail);
    const subMatches = !mock?.googleSub || mock.googleSub === googleSub;
    if (
      !mock ||
      !mock.googleLinked ||
      !subMatches ||
      !['DEALER', 'DISTRIBUTOR'].includes(mock.role) ||
      !mock.isApproved
    ) {
      return {
        source: 'MOCK_GOOGLE',
        verifiedUid: mock?.firebaseUid || null,
        verifiedEmail,
        idToken: '',
        profile: null,
        ineligibleReason: UNIFORM_GOOGLE_DENIAL_MSG
      };
    }

    return {
      source: 'MOCK_GOOGLE',
      verifiedUid: mock.firebaseUid,
      verifiedEmail: mock.email,
      idToken: `mock_fb_idtok_${mock.firebaseUid}`,
      profile: {
        firebaseUid: mock.firebaseUid,
        role: mock.role,
        isApproved: mock.isApproved,
        name: mock.name,
        email: mock.email,
        phone: mock.phone,
        businessName: mock.businessName,
        tradeName: mock.tradeName,
        gstin: mock.gstin,
        stateCode: mock.stateCode,
        stateName: mock.stateName,
        address: mock.address
      }
    };
  }

  return null;
}

/**
 * Fetches existing Mall App order history for a linked Firebase UID (strictly read-only).
 */
export async function fetchMallOrderHistory(firebaseUid, idToken = '', context = {}) {
  if (ENV.MALL_API_BASE_URL) {
    try {
      const res = await fetch(
        `${ENV.MALL_API_BASE_URL}/api/erp-integration/orders?externalUserId=${encodeURIComponent(firebaseUid)}`,
        {
          method: 'GET',
          headers: {
            ...(ENV.MALL_API_KEY ? { 'X-API-Key': ENV.MALL_API_KEY } : {}),
            ...(idToken ? { Authorization: `Bearer ${idToken}` } : {})
          },
          signal: AbortSignal.timeout(10000)
        }
      );
      if (!res.ok) return [];
      const json = await res.json();
      const orders = json?.data?.orders || json?.orders || json?.data || [];
      return Array.isArray(orders) ? orders : [];
    } catch {
      return [];
    }
  }

  if (ENV.MALL_CLIENT_MODE === 'mock' && ENV.NODE_ENV !== 'production') {
    const mock = MOCK_MALL_USERS.find((u) => u.firebaseUid === String(firebaseUid).trim());
    return mock ? mock.orders : [];
  }

  if (
    ENV.NODE_ENV === 'production' ||
    ENV.MALL_CLIENT_MODE === 'firebase' ||
    ENV.FIREBASE_WEB_API_KEY
  ) {
    try {
      return await fetchReadOnlyMallOrdersForUser({
        verifiedUid: firebaseUid,
        verifiedEmail: context.email || '',
        role: context.role || ''
      });
    } catch (err) {
      console.warn('[MallAppClient] Historical order fetch skipped:', err?.message);
      return [];
    }
  }

  return [];
}
