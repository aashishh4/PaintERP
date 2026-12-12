import fs from 'node:fs';
import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { ENV } from '../config/env.js';
import { ApiError } from '../utils/apiError.js';
import { getStateNameFromCode, validateGSTIN } from '../utils/gstinValidator.js';

const UNIFORM_GOOGLE_DENIAL_MSG =
  'Google account is not linked to an approved Nature Tree Mall account.';

let adminApp = null;
let mockAdminVerifierForTests = null;

/**
 * Registers an in-memory read-only Firebase Admin verifier ONLY for non-production mock tests.
 */
export function setFirebaseAdminMockForTests(fn) {
  if (ENV.NODE_ENV === 'production' || ENV.MALL_CLIENT_MODE !== 'mock') {
    throw new Error('Test adapters are strictly forbidden outside non-production mock mode.');
  }
  mockAdminVerifierForTests = typeof fn === 'function' ? fn : null;
}

export function getFirebaseAdminMockForTests() {
  if (ENV.NODE_ENV === 'production' || ENV.MALL_CLIENT_MODE !== 'mock') {
    return null;
  }
  return mockAdminVerifierForTests;
}

const BLOCKED_APPROVAL_STATUSES = [
  'PENDING',
  'PENDING_APPROVAL',
  'REJECTED',
  'BLOCKED',
  'DEACTIVATED'
];

/**
 * Shared eligibility guard for NTP Dealer & Distributor Firestore profiles.
 */
export function isMallProfileEligible(profile) {
  if (!profile) return false;
  if (!['DEALER', 'DISTRIBUTOR'].includes(profile.role)) return false;
  if (profile.isApproved === false) return false;
  if (profile.isActive === false) return false;
  if (profile.disabled === true) return false;
  const status = String(profile.approvalStatus || '').trim().toUpperCase();
  if (BLOCKED_APPROVAL_STATUSES.includes(status)) return false;
  return true;
}

/**
 * Normalizes a Firestore user document into PaintERP's Mall profile shape.
 */
export function normalizeFirestoreProfile(data = {}, { verifiedUid, verifiedEmail }) {
  const role = String(data.role || '').trim().toUpperCase();
  const gstin = String(data.gstNumber || data.gstin || '').trim().toUpperCase();
  let stateCode = '27';
  let stateName = String(data.state || 'Maharashtra').trim();

  if (gstin) {
    const gstCheck = validateGSTIN(gstin);
    if (gstCheck.isValid) {
      stateCode = gstCheck.stateCode;
      stateName = gstCheck.stateName;
    } else if (/^\d{2}/.test(gstin)) {
      stateCode = gstin.slice(0, 2);
      stateName = getStateNameFromCode(stateCode);
    }
  }

  return {
    firebaseUid: verifiedUid,
    role,
    isApproved: data.isApproved !== false,
    isActive: data.isActive !== false,
    disabled: data.disabled === true,
    approvalStatus: String(data.approvalStatus || '').trim().toUpperCase(),
    name: String(data.fullName || data.name || verifiedEmail.split('@')[0]).trim(),
    email: verifiedEmail,
    phone: String(data.phone || data.mobile || '').trim(),
    businessName: String(
      data.companyName || data.businessName || data.fullName || verifiedEmail
    ).trim(),
    tradeName: String(data.tradeName || data.companyName || data.fullName || '').trim(),
    gstin,
    stateCode,
    stateName,
    address: {
      street: String(data.addressLine1 || data.street || '').trim(),
      city: String(data.city || '').trim(),
      district: String(data.district || '').trim(),
      state: String(data.state || stateName || '').trim(),
      pincode: String(data.pinCode || data.pincode || '').trim()
    }
  };
}

function getReadOnlyFirebaseAdmin() {
  if (adminApp) {
    return {
      auth: getAuth(adminApp),
      firestore: getFirestore(adminApp)
    };
  }

  const existing = getApps().find((a) => a.name === 'painterp-readonly');
  if (existing) {
    adminApp = existing;
    return {
      auth: getAuth(adminApp),
      firestore: getFirestore(adminApp)
    };
  }

  const saPath = ENV.FIREBASE_SERVICE_ACCOUNT_PATH;
  const saJsonRaw = String(process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  let credential;

  if (saPath) {
    if (!fs.existsSync(saPath)) {
      throw new ApiError(
        503,
        'Firebase Admin read-only verification is not configured on the server (FIREBASE_SERVICE_ACCOUNT_PATH not found).'
      );
    }
    const serviceAccount = JSON.parse(fs.readFileSync(saPath, 'utf8'));
    credential = cert(serviceAccount);
  } else if (saJsonRaw) {
    let parsedSa;
    try {
      parsedSa = JSON.parse(saJsonRaw);
    } catch {
      throw new ApiError(
        503,
        'Firebase Admin read-only verification is not configured properly (invalid FIREBASE_SERVICE_ACCOUNT_JSON).'
      );
    }
    credential = cert(parsedSa);
  } else {
    credential = applicationDefault();
  }

  adminApp = initializeApp(
    {
      credential,
      projectId: ENV.FIREBASE_PROJECT_ID || 'nature-tree'
    },
    'painterp-readonly'
  );

  return {
    auth: getAuth(adminApp),
    firestore: getFirestore(adminApp)
  };
}

/**
 * Strictly read-only verification of an existing Firebase user's Google linkage:
 *  - Looks up user by verified email (`getUserByEmail`) — never creates or modifies Firebase users.
 *  - Requires `providerData` entry with `providerId === 'google.com'` AND `uid === googleSub`.
 *  - Reads Firestore `users/{email}` (or `users/{uid}`) and verifies `data.uid === userRecord.uid`.
 */
export async function verifyExistingGoogleLinkedFirebaseUser({ verifiedEmail, googleSub }) {
  const cleanEmail = String(verifiedEmail || '').trim().toLowerCase();
  const cleanSub = String(googleSub || '').trim();
  if (!cleanEmail || !cleanSub) {
    throw ApiError.unauthorized('Verified Google email and subject are required.');
  }

  const mockFn = getFirebaseAdminMockForTests();
  if (mockFn) {
    return mockFn({ verifiedEmail: cleanEmail, googleSub: cleanSub });
  }

  const { auth, firestore } = getReadOnlyFirebaseAdmin();

  let userRecord;
  try {
    userRecord = await auth.getUserByEmail(cleanEmail);
  } catch (err) {
    if (err?.code === 'auth/user-not-found') {
      throw ApiError.forbidden(UNIFORM_GOOGLE_DENIAL_MSG);
    }
    throw new ApiError(503, 'Unable to verify Firebase user identity.');
  }

  if (!userRecord || userRecord.disabled) {
    throw ApiError.forbidden(UNIFORM_GOOGLE_DENIAL_MSG);
  }

  const googleProvider = Array.isArray(userRecord.providerData)
    ? userRecord.providerData.find((p) => p?.providerId === 'google.com')
    : null;

  if (!googleProvider || String(googleProvider.uid || '').trim() !== cleanSub) {
    throw ApiError.forbidden(UNIFORM_GOOGLE_DENIAL_MSG);
  }

  const verifiedUid = String(userRecord.uid || '').trim();
  const candidateDocIds = [cleanEmail, verifiedUid];
  let profileData = null;

  for (const docId of candidateDocIds) {
    const snap = await firestore.collection('users').doc(docId).get();
    if (snap.exists) {
      profileData = snap.data() || {};
      break;
    }
  }

  if (!profileData) {
    throw ApiError.forbidden(UNIFORM_GOOGLE_DENIAL_MSG);
  }

  if (profileData.uid && String(profileData.uid).trim() !== verifiedUid) {
    throw ApiError.forbidden(UNIFORM_GOOGLE_DENIAL_MSG);
  }

  return {
    verifiedUid,
    verifiedEmail: cleanEmail,
    profile: normalizeFirestoreProfile(profileData, {
      verifiedUid,
      verifiedEmail: cleanEmail
    })
  };
}

function toIsoDate(val) {
  if (!val) return new Date().toISOString();
  if (typeof val?.toDate === 'function') {
    return val.toDate().toISOString();
  }
  const parsed = new Date(val);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

function mapFirestoreOrderDocToStaging(docId, data = {}, sourceCollection = 'orders') {
  const rawItems = Array.isArray(data.products)
    ? data.products
    : Array.isArray(data.items)
      ? data.items
      : [];

  const items = rawItems.map((it, idx) => {
    const qty = Math.max(1, Number(it.quantity ?? it.baseQuantity ?? it.lots ?? 1) || 1);
    const unitPrice = Math.max(0, Number(it.unitPrice ?? it.price ?? it.rate ?? 0) || 0);
    return {
      externalLineId: String(it.externalLineId || idx + 1).trim(),
      externalProductId: String(it.productId || it.externalProductId || it.id || `SKU-${idx + 1}`).trim(),
      skuCode: String(it.skuCode || it.productId || '').trim().toUpperCase(),
      productName: String(it.productName || it.name || 'Nature Tree Paint Item').trim(),
      packSize: String(it.selectedSize || it.size || it.packSize || 'Standard').trim(),
      shadeCode: String(it.selectedShadeCode || it.shadeCode || '').trim(),
      shadeName: String(it.selectedShadeName || it.shadeName || '').trim(),
      hsnCode: String(it.hsnCode || '3209').trim(),
      quantity: qty,
      unitPrice,
      discountPercent: Number(it.discountPercent || 0),
      gstRate: Number(it.taxPercentage ?? it.gstRate ?? 18),
      lineTotal: Number(it.lineTotal ?? it.total ?? qty * unitPrice)
    };
  });

  const tb = data.taxBreakdown || data.taxSnapshot || {};
  let paiseCgst = 0;
  let paiseSgst = 0;
  let paiseIgst = 0;
  if (tb && typeof tb === 'object') {
    for (const bucket of Object.values(tb)) {
      if (bucket && typeof bucket === 'object') {
        paiseCgst += Number(bucket.cgstPaise || 0);
        paiseSgst += Number(bucket.sgstPaise || 0);
        paiseIgst += Number(bucket.igstPaise || 0);
      }
    }
  }

  const taxableTotal = Number(data.taxableAmount ?? data.subtotal ?? 0);
  const cgstTotal = Number(data.cgst ?? tb.cgst ?? tb.cgstAmount ?? (paiseCgst ? paiseCgst / 100 : 0));
  const sgstTotal = Number(data.sgst ?? tb.sgst ?? tb.sgstAmount ?? (paiseSgst ? paiseSgst / 100 : 0));
  const explicitIgst = Number(data.igst ?? tb.igst ?? tb.igstAmount ?? (paiseIgst ? paiseIgst / 100 : 0));
  const rawGst = Number(data.gst ?? data.tax ?? 0);
  const igstTotal = cgstTotal === 0 && sgstTotal === 0 && explicitIgst === 0 ? rawGst : explicitIgst;
  const grandTotal = Number(data.totalAmount ?? data.grandTotal ?? taxableTotal + cgstTotal + sgstTotal + igstTotal);
  const rawOrderStatus = String(data.orderStatus || data.status || 'Submitted').trim();
  const rawPaymentStatus = String(
    data.paymentStatus || (rawOrderStatus.toLowerCase().includes('payment') ? 'CAPTURED' : 'PENDING')
  )
    .trim()
    .toUpperCase();

  const rawId = String(data.orderId || docId).trim();
  const fallbackReceiptNo =
    rawId.length > 14 ? `#${rawId.replace(/-/g, '').slice(-9).toUpperCase()}` : rawId;

  const dealerEmail = String(data.customerEmail || data.placedByEmail || '').trim().toLowerCase();
  const assignedDistributorEmail = String(
    data.assignedDistributorEmail || data.assignedDistributorAtPlacement || data.distributorEmail || ''
  )
    .trim()
    .toLowerCase();
  const previousAssignedDistributorEmail = String(
    data.previousAssignedDistributorEmail || data.previousFulfilmentPartyId || ''
  )
    .trim()
    .toLowerCase();

  return {
    sourceCollection,
    externalOrderId: rawId,
    externalOrderNumber: String(data.orderNumber || data.receiptNumber || fallbackReceiptNo).trim(),
    orderDate: toIsoDate(data.orderDate || data.createdAt),
    status: rawOrderStatus,
    orderStatusCode: String(data.orderStatusCode || data.fulfilmentStatus || '').trim().toUpperCase(),
    userRole: String(data.userRole || '').trim().toUpperCase(),
    dealerUid: String(data.customerUid || data.userId || '').trim(),
    dealerName: String(data.customerName || data.dealerName || data.shopName || '').trim(),
    dealerEmail,
    dealerMobile: String(data.mobileNumber || data.customerPhone || data.phone || '').trim(),
    district: String(data.district || '').trim(),
    state: String(data.state || '').trim(),
    districtKey: String(data.districtKey || '').trim(),
    pincode: String(data.pincode || '').trim(),
    assignedDistributorEmail,
    previousAssignedDistributorEmail,
    fulfilmentOwner: String(
      data.activeFulfilmentOwner || data.fulfilmentOwner || data.fulfilmentResponsibility || ''
    )
      .trim()
      .toUpperCase(),
    previousFulfilmentOwner: String(data.previousFulfilmentOwner || '').trim().toUpperCase(),
    takenOverByAdmin: Boolean(data.takenOverByAdmin),
    takeoverByEmail: String(data.takeoverByEmail || '').trim().toLowerCase(),
    takeoverReason: String(data.takeoverReason || '').trim(),
    takeoverAt: data.takeoverAt ? toIsoDate(data.takeoverAt) : null,
    paymentStatus: rawPaymentStatus,
    paymentMode: String(data.paymentMode || data.paymentMethod || '').trim().toUpperCase(),
    gatewayProvider: String(data.gatewayProvider || '').trim().toUpperCase(),
    gatewayPaymentId: data.gatewayPaymentId ? String(data.gatewayPaymentId).trim() : '',
    items,
    totals: {
      currency: 'INR',
      taxableTotal,
      cgstTotal,
      sgstTotal,
      igstTotal,
      grandTotal
    }
  };
}

/**
 * Strictly read-only fetch of historical Mall orders from Cloud Firestore:
 *  - DEALER -> `orders` collection (`userId == verifiedUid` OR `customerEmail == cleanEmail`)
 *  - DISTRIBUTOR -> `companyPurchaseOrders` collection (`customerEmail == cleanEmail` OR `distributorEmail == cleanEmail` OR `userId == verifiedUid`)
 *  - Deduplicates by doc ID, verifies ownership fields in-memory, and sorts newest first.
 */
export async function fetchReadOnlyMallOrdersForUser({ verifiedUid, verifiedEmail, role }) {
  const cleanUid = String(verifiedUid || '').trim();
  const cleanEmail = String(verifiedEmail || '').trim().toLowerCase();
  const cleanRole = String(role || '').trim().toUpperCase();

  if (!cleanUid || !['DEALER', 'DISTRIBUTOR'].includes(cleanRole)) {
    return [];
  }

  const { firestore } = getReadOnlyFirebaseAdmin();
  const docMap = new Map();

  const runSafeQuery = async (promise, ownershipCheck, colName = 'orders') => {
    try {
      const snap = await promise;
      snap.forEach((doc) => {
        if (docMap.has(doc.id)) return;
        const data = doc.data() || {};
        if (ownershipCheck(data)) {
          docMap.set(doc.id, mapFirestoreOrderDocToStaging(doc.id, data, colName));
        }
      });
    } catch (err) {
      console.warn('[FirebaseAdmin] Partial historical order query warning:', err?.message);
    }
  };

  if (cleanRole === 'DEALER') {
    const isDealerOwner = (d) =>
      String(d.userId || '').trim() === cleanUid ||
      (cleanEmail && String(d.customerEmail || '').trim().toLowerCase() === cleanEmail) ||
      (cleanEmail && String(d.placedByEmail || '').trim().toLowerCase() === cleanEmail);

    const queries = [
      runSafeQuery(firestore.collection('orders').where('userId', '==', cleanUid).get(), isDealerOwner, 'orders')
    ];
    if (cleanEmail) {
      queries.push(
        runSafeQuery(
          firestore.collection('orders').where('customerEmail', '==', cleanEmail).get(),
          isDealerOwner,
          'orders'
        )
      );
    }
    await Promise.all(queries);
  } else if (cleanRole === 'DISTRIBUTOR') {
    const isDistributorOwner = (d) =>
      String(d.userId || '').trim() === cleanUid ||
      (cleanEmail && String(d.customerEmail || '').trim().toLowerCase() === cleanEmail) ||
      (cleanEmail && String(d.distributorEmail || '').trim().toLowerCase() === cleanEmail) ||
      (cleanEmail && String(d.assignedDistributorEmail || '').trim().toLowerCase() === cleanEmail) ||
      (cleanEmail && String(d.previousAssignedDistributorEmail || '').trim().toLowerCase() === cleanEmail);

    const queries = [
      runSafeQuery(
        firestore.collection('companyPurchaseOrders').where('userId', '==', cleanUid).get(),
        isDistributorOwner,
        'companyPurchaseOrders'
      )
    ];
    if (cleanEmail) {
      queries.push(
        runSafeQuery(
          firestore.collection('companyPurchaseOrders').where('customerEmail', '==', cleanEmail).get(),
          isDistributorOwner,
          'companyPurchaseOrders'
        ),
        runSafeQuery(
          firestore.collection('companyPurchaseOrders').where('distributorEmail', '==', cleanEmail).get(),
          isDistributorOwner,
          'companyPurchaseOrders'
        ),
        runSafeQuery(
          firestore.collection('orders').where('assignedDistributorEmail', '==', cleanEmail).get(),
          isDistributorOwner,
          'orders'
        ),
        runSafeQuery(
          firestore.collection('orders').where('previousAssignedDistributorEmail', '==', cleanEmail).get(),
          isDistributorOwner,
          'orders'
        )
      );
    }
    await Promise.all(queries);
  }

  return Array.from(docMap.values()).sort(
    (a, b) => new Date(b.orderDate).getTime() - new Date(a.orderDate).getTime()
  );
}

/**
 * Strictly read-only fetch of approved NTP Dealers assigned to a Distributor (`assignedDistributorEmail`).
 */
export async function fetchReadOnlyAssignedDealersForDistributor(distributorEmail) {
  const cleanEmail = String(distributorEmail || '').trim().toLowerCase();
  if (!cleanEmail) return [];

  const { firestore } = getReadOnlyFirebaseAdmin();
  try {
    const snap = await firestore
      .collection('users')
      .where('assignedDistributorEmail', '==', cleanEmail)
      .get();

    const dealers = [];
    snap.forEach((doc) => {
      const data = doc.data() || {};
      const email = String(data.email || doc.id || '').trim().toLowerCase();
      const normalized = normalizeFirestoreProfile(data, {
        verifiedUid: String(data.uid || doc.id).trim(),
        verifiedEmail: email
      });
      if (normalized.role === 'DEALER' && isMallProfileEligible(normalized)) {
        dealers.push(normalized);
      }
    });
    return dealers;
  } catch (err) {
    console.warn('[FirebaseAdmin] Assigned dealers read warning:', err?.message);
    return [];
  }
}

/**
 * Strictly read-only Company Admin pull of recent NTP orders (`orders` and `companyPurchaseOrders`).
 */
export async function fetchReadOnlyCompanyMallOrders({ limit = 50 } = {}) {
  const { firestore } = getReadOnlyFirebaseAdmin();
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
  const docMap = new Map();

  const pullCollection = async (colName) => {
    try {
      const snap = await firestore
        .collection(colName)
        .orderBy('orderDate', 'desc')
        .limit(safeLimit)
        .get();
      snap.forEach((doc) => {
        if (!docMap.has(doc.id)) {
          docMap.set(doc.id, mapFirestoreOrderDocToStaging(doc.id, doc.data() || {}, colName));
        }
      });
    } catch (err) {
      console.warn(`[FirebaseAdmin] Company pull warning for ${colName}:`, err?.message);
    }
  };

  await Promise.all([pullCollection('orders'), pullCollection('companyPurchaseOrders')]);

  return Array.from(docMap.values()).sort(
    (a, b) => new Date(b.orderDate).getTime() - new Date(a.orderDate).getTime()
  );
}

let mockNtpDirectoryFetcherForTests = null;

export function setNtpDirectoryMockForTests(fn) {
  if (ENV.NODE_ENV === 'production' || ENV.MALL_CLIENT_MODE !== 'mock') {
    throw new Error('Test directory mock is forbidden outside non-production mock mode.');
  }
  if (typeof fn === 'function') {
    mockNtpDirectoryFetcherForTests = fn;
  } else if (Array.isArray(fn)) {
    mockNtpDirectoryFetcherForTests = async () => fn;
  } else {
    mockNtpDirectoryFetcherForTests = null;
  }
}

const normalizeApprovalBucket = (data = {}) => {
  const rawStatus = String(data.approvalStatus || '').trim().toUpperCase();
  if (data.disabled === true || rawStatus === 'DEACTIVATED') return 'DEACTIVATED';
  if (rawStatus === 'BLOCKED') return 'BLOCKED';
  if (rawStatus === 'REJECTED') return 'REJECTED';
  if (
    rawStatus === 'PENDING' ||
    rawStatus === 'PENDING_APPROVAL' ||
    data.isApproved === false
  ) {
    return 'PENDING';
  }
  if (rawStatus === 'APPROVED' || data.isApproved === true) return 'APPROVED';
  return 'PENDING';
};

/**
 * Strictly read-only fetch of all NTP Dealer & Distributor profiles by combining:
 * 1) Paginated Firebase Auth `listUsers()` (immutable UID, providerData, disabled, creationTime)
 * 2) Paginated Cloud Firestore `users` collection (role, district, state, mobile, approvalStatus)
 */
export async function fetchReadOnlyNtpPartnerDirectory({ pageSize = 500 } = {}) {
  if (mockNtpDirectoryFetcherForTests) {
    return mockNtpDirectoryFetcherForTests();
  }

  const { auth, firestore } = getReadOnlyFirebaseAdmin();
  const safePageSize = Math.min(1000, Math.max(10, Number(pageSize) || 500));

  // 1. Read-only paginated Firebase Auth users
  const authByEmail = new Map();
  const authByUid = new Map();
  let nextPageToken;
  do {
    const res = await auth.listUsers(safePageSize, nextPageToken);
    for (const u of res.users || []) {
      const providers = (u.providerData || []).map((p) => p.providerId).filter(Boolean);
      const entry = {
        uid: u.uid,
        email: String(u.email || '').trim().toLowerCase(),
        disabled: Boolean(u.disabled),
        providers,
        hasGoogleProvider: providers.includes('google.com'),
        creationTime: u.metadata?.creationTime ? new Date(u.metadata.creationTime) : null
      };
      authByUid.set(entry.uid, entry);
      if (entry.email) authByEmail.set(entry.email, entry);
    }
    nextPageToken = res.pageToken;
  } while (nextPageToken);

  // 2. Read-only paginated Firestore `users` docs
  const partners = [];
  let lastDoc = null;
  while (true) {
    let q = firestore.collection('users').limit(safePageSize);
    if (lastDoc) q = q.startAfter(lastDoc);
    const snap = await q.get();
    if (snap.empty) break;

    for (const doc of snap.docs) {
      const d = doc.data() || {};
      const role = String(d.role || d.userRole || '').trim().toUpperCase();
      if (!['DEALER', 'DISTRIBUTOR'].includes(role)) continue;

      const email = String(d.email || doc.id || '').trim().toLowerCase();
      const authRecord =
        (d.uid && authByUid.get(String(d.uid).trim())) ||
        (email && authByEmail.get(email)) ||
        null;

      // Require an immutable Firebase UID from Firebase Auth (or explicit uid field)
      const firebaseUid = String(authRecord?.uid || d.uid || '').trim();
      if (!firebaseUid) continue;

      const approvalBucket = normalizeApprovalBucket(d);
      const createdDate = d.createdAt
        ? new Date(typeof d.createdAt?.toDate === 'function' ? d.createdAt.toDate() : d.createdAt)
        : authRecord?.creationTime || null;

      partners.push({
        firebaseProjectId: ENV.FIREBASE_PROJECT_ID || 'nature-tree',
        firebaseUid,
        ntpEmail: email || authRecord?.email || `${firebaseUid}@unknown.ntp`,
        name: String(d.fullName || d.name || d.companyName || email.split('@')[0] || '').trim(),
        companyName: String(d.companyName || d.businessName || d.shopName || '').trim(),
        mobile: String(d.phone || d.mobile || d.mobileNumber || d.alternatePhone || '').trim(),
        ntpRole: role,
        district: String(d.district || '').trim(),
        state: String(d.state || '').trim(),
        address: [d.addressLine1, d.addressLine2, d.city, d.pinCode].filter(Boolean).join(', '),
        gstin: String(d.gstNumber || d.gstin || '').trim().toUpperCase(),
        ntpApprovalStatus: approvalBucket,
        isApproved: approvalBucket === 'APPROVED',
        isActive: d.isActive !== false && d.disabled !== true && !authRecord?.disabled,
        firebaseDisabled: Boolean(authRecord?.disabled || d.disabled),
        firebaseProviders: authRecord?.providers || [],
        hasGoogleProvider: Boolean(authRecord?.hasGoogleProvider),
        ntpCreatedAt: createdDate && !Number.isNaN(createdDate.getTime()) ? createdDate : null
      });
    }

    lastDoc = snap.docs[snap.docs.length - 1];
    if (snap.docs.length < safePageSize) break;
  }

  return partners;
}
