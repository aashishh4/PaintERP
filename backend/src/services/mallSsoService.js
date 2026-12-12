import { Seller } from '../models/Seller.js';
import { User } from '../models/User.js';
import { Party } from '../models/Party.js';
import { ExternalSellerMapping } from '../models/ExternalSellerMapping.js';
import { ExternalOrder, EXTERNAL_ORDER_STATUSES } from '../models/ExternalOrder.js';
import { ALL_PERMISSIONS, SELLER_TYPES, USER_ROLES } from '../constants/roles.js';
import { seedDefaultChartOfAccounts } from './chartOfAccountsService.js';
import {
  authenticateMallUser,
  authenticateMallGoogleUser,
  fetchMallOrderHistory
} from './mallAppClient.js';
import { ApiError } from '../utils/apiError.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { ENV } from '../config/env.js';
import { fetchReadOnlyAssignedDealersForDistributor } from './firebaseAdminService.js';
import { syncNormalizedOrdersToExternalOrders } from './mallOrderRoutingService.js';
import { linkDirectoryRecordOnSsoLogin } from './ntpPartnerDirectoryService.js';

function mapExternalOrderStatus(rawStatus = '') {
  const s = String(rawStatus || '').trim().toUpperCase();
  if (EXTERNAL_ORDER_STATUSES.includes(s)) return s;
  if (s.includes('PAYMENT') || s === 'PAID') return 'PAYMENT_CAPTURED';
  if (s.includes('DISPATCH') || s.includes('SHIP') || s === 'IN_TRANSIT') return 'DISPATCHED';
  if (s.includes('DELIVER') || s === 'COMPLETED') return 'DELIVERED';
  if (s.includes('CANCEL') || s === 'REJECTED') return 'CANCELLED';
  if (s.includes('REFUND')) return 'REFUNDED';
  if (s.includes('SETTLE')) return 'SETTLED';
  return 'ACCEPTED';
}

/**
 * Idempotently syncs assigned NTP Dealers into a Distributor's PaintERP Party list (read-only on Firestore).
 */
export async function syncAssignedDealersForDistributor({ distributorSellerId, distributorEmail }) {
  if (
    !distributorSellerId ||
    !distributorEmail ||
    (ENV.MALL_CLIENT_MODE === 'mock' && ENV.NODE_ENV !== 'production')
  ) {
    return 0;
  }

  let dealers = [];
  try {
    dealers = await fetchReadOnlyAssignedDealersForDistributor(distributorEmail);
  } catch {
    return 0;
  }

  let synced = 0;
  for (const dlr of dealers) {
    if (!dlr.email) continue;
    const existing = await Party.findOne({
      sellerId: distributorSellerId,
      email: dlr.email
    })
      .select('_id')
      .lean();
    if (existing) continue;

    await Party.create({
      sellerId: distributorSellerId,
      name: dlr.businessName || dlr.name,
      tradeName: dlr.tradeName || dlr.businessName || dlr.name,
      partyType: 'DEALER',
      gstin: dlr.gstin || undefined,
      stateCode: dlr.stateCode || '27',
      stateName: dlr.stateName || 'Maharashtra',
      phone: dlr.phone || '',
      email: dlr.email,
      address: dlr.address || {},
      status: 'ACTIVE'
    });
    synced += 1;
  }
  return synced;
}

/**
 * Idempotently syncs a Mall App user's historical orders into ExternalOrder
 * scoped strictly to their verified PaintERP Seller ID.
 */
export async function syncMallOrderHistoryForSeller({
  firebaseUid,
  idToken = '',
  email = '',
  companySellerId,
  partnerSellerId,
  role
}) {
  const orders = await fetchMallOrderHistory(firebaseUid, idToken, { email, role });
  if (!Array.isArray(orders) || orders.length === 0 || !companySellerId || !partnerSellerId) {
    return 0;
  }

  const { syncedCount } = await syncNormalizedOrdersToExternalOrders({
    orders,
    companySellerId,
    fallbackRole: role,
    fallbackSellerId: partnerSellerId
  });
  return syncedCount;
}

/**
 * Authenticates via Firebase Auth (common identity provider), verifies ID token & Firestore role,
 * and links/reuses PaintERP User, Seller, and ExternalSellerMapping anchored strictly on verified Firebase UID.
 *
 * Security guarantees:
 *  - Never stores or copies Mall/Firebase passwords in PaintERP MongoDB.
 *  - Never auto-merges an existing LOCAL PaintERP account by matching email alone.
 *  - Only DEALER and DISTRIBUTOR roles are eligible for Mall SSO.
 */
async function linkAndAuthorizeMallIdentity(authResult, ipAddress = '') {
  if (!authResult) {
    return null;
  }

  if (authResult.ineligibleReason) {
    throw ApiError.forbidden(authResult.ineligibleReason);
  }

  const { verifiedUid, verifiedEmail, idToken, profile } = authResult;
  if (!profile || !verifiedUid) {
    return null;
  }

  const role = profile.role;
  if (![USER_ROLES.DEALER, USER_ROLES.DISTRIBUTOR].includes(role)) {
    throw ApiError.forbidden('Only Dealer and Distributor accounts can use Mall SSO login.');
  }

  const companySeller = await Seller.findOne({
    sellerType: SELLER_TYPES.MANUFACTURER,
    status: 'ACTIVE'
  })
    .select('_id')
    .lean();

  // 1. Anchor lookup strictly on verified Firebase UID
  let user = await User.findOne({ firebaseUid: verifiedUid });
  let mapping = await ExternalSellerMapping.findOne({
    sourceSystem: 'MALL_APP',
    externalEntityType: role,
    externalId: verifiedUid,
    status: 'ACTIVE'
  });

  // 2. Prevent unsafe automatic email merge with existing LOCAL PaintERP accounts
  if (!user) {
    const emailConflict = await User.findOne({ email: verifiedEmail }).lean();
    if (emailConflict) {
      if (emailConflict.firebaseUid && emailConflict.firebaseUid !== verifiedUid) {
        throw ApiError.conflict(
          'Firebase UID mismatch with existing PaintERP account mapping.'
        );
      }
      throw ApiError.conflict(
        'An existing local PaintERP account uses this email. Automatic email merge is disabled for security; please contact your administrator for verified UID linking.'
      );
    }
  } else if (user.authProvider === 'LOCAL') {
    throw ApiError.conflict(
      'An existing local PaintERP account uses this email. Automatic email merge is disabled for security; please contact your administrator for verified UID linking.'
    );
  } else if (user.firebaseUid !== verifiedUid) {
    throw ApiError.conflict('Firebase UID mismatch with existing PaintERP account.');
  }

  if (user && mapping && String(user.sellerId) !== String(mapping.sellerId)) {
    throw ApiError.conflict('Account mapping seller mismatch.');
  }

  let seller = null;
  if (user?.sellerId) {
    seller = await Seller.findById(user.sellerId);
  } else if (mapping?.sellerId) {
    seller = await Seller.findById(mapping.sellerId);
  }

  // 3. Create isolated Seller if not yet linked (never silently merge unmapped GSTIN)
  if (!seller) {
    const cleanGstin = profile.gstin || undefined;
    if (cleanGstin) {
      const existingGstinSeller = await Seller.findOne({ gstin: cleanGstin, sellerType: role }).lean();
      if (existingGstinSeller) {
        const existingGstinMapping = await ExternalSellerMapping.findOne({
          sourceSystem: 'MALL_APP',
          sellerId: existingGstinSeller._id
        }).lean();
        if (existingGstinMapping && existingGstinMapping.externalId !== verifiedUid) {
          throw ApiError.conflict(
            'A PaintERP business organization with this GSTIN is already linked to a different external identity.'
          );
        }
        if (!existingGstinMapping) {
          throw ApiError.conflict(
            'An unlinked PaintERP business organization already uses this GSTIN. Automatic GSTIN merge is disabled; please contact your administrator to verify and link.'
          );
        }
      }
    }

    seller = await Seller.create({
      businessName: profile.businessName || profile.name,
      tradeName: profile.tradeName || profile.businessName || profile.name,
      sellerType: role,
      gstin: cleanGstin,
      stateCode: profile.stateCode || '27',
      stateName: profile.stateName || 'Maharashtra',
      address: profile.address || {},
      contact: {
        email: verifiedEmail,
        phone: profile.phone
      },
      invoiceSettings: {
        prefix: role === USER_ROLES.DISTRIBUTOR ? 'DIS' : 'DLR',
        financialYear: '26-27'
      },
      status: 'ACTIVE'
    });
  }

  if (seller.status !== 'ACTIVE') {
    throw ApiError.forbidden(`Associated seller organization is ${seller.status.toLowerCase()}. Access restricted.`);
  }

  await seedDefaultChartOfAccounts(seller._id);

  // 4. Create ExternalSellerMapping anchored on verified Firebase UID if missing (with E11000 concurrency recovery)
  if (!mapping) {
    try {
      mapping = await ExternalSellerMapping.create({
        sourceSystem: 'MALL_APP',
        externalEntityType: role,
        externalId: verifiedUid,
        sellerId: seller._id,
        externalName: profile.businessName || profile.name,
        externalGstin: profile.gstin || '',
        status: 'ACTIVE',
        notes: 'Auto-linked via verified Firebase UID'
      });
    } catch (err) {
      if (err?.code === 11000) {
        mapping = await ExternalSellerMapping.findOne({
          sourceSystem: 'MALL_APP',
          externalEntityType: role,
          externalId: verifiedUid
        });
        if (!mapping) throw err;
        if (String(mapping.sellerId) !== String(seller._id)) {
          await Seller.deleteOne({ _id: seller._id }).catch(() => {});
          seller = await Seller.findById(mapping.sellerId);
        }
      } else {
        throw err;
      }
    }
  }

  // 5. Create User with authProvider='FIREBASE_MALL' & ZERO password storage (with E11000 concurrency recovery)
  let newlyLinked = false;
  if (!user) {
    try {
      user = await User.create({
        name: profile.name,
        email: verifiedEmail,
        phone: profile.phone,
        authProvider: 'FIREBASE_MALL',
        firebaseUid: verifiedUid,
        role,
        sellerId: seller._id,
        permissions: ALL_PERMISSIONS,
        isActive: true,
        status: 'ACTIVE',
        lastLogin: new Date()
      });
      newlyLinked = true;
    } catch (err) {
      if (err?.code === 11000) {
        user = await User.findOne({ firebaseUid: verifiedUid });
        if (!user) throw err;
      } else {
        throw err;
      }
    }
  } else {
    if (user.status === 'BLOCKED') {
      throw ApiError.forbidden('Your account has been blocked. Please contact your administrator.');
    }
    if (!user.isActive || user.status === 'DEACTIVATED') {
      throw ApiError.forbidden('Your account is deactivated. Please contact your administrator.');
    }
  }

  if (companySeller) {
    try {
      const existingCompanyParty = await Party.findOne({
        sellerId: companySeller._id,
        linkedSellerId: seller._id
      })
        .select('_id')
        .lean();

      if (!existingCompanyParty) {
        await Party.create({
          sellerId: companySeller._id,
          linkedSellerId: seller._id,
          name: seller.businessName,
          tradeName: seller.tradeName || seller.businessName,
          partyType: role,
          gstin: seller.gstin || undefined,
          stateCode: seller.stateCode || '27',
          stateName: seller.stateName || 'Maharashtra',
          phone: seller.contact?.phone || profile.phone || '',
          email: verifiedEmail,
          address: seller.address || {},
          status: 'ACTIVE'
        });
      }
    } catch (partyErr) {
      if (partyErr?.code !== 11000) {
        console.warn('[MallSSO] Company Party link warning:', partyErr?.message);
      }
    }
  }

  const syncedOrdersCount = companySeller
    ? await syncMallOrderHistoryForSeller({
        firebaseUid: verifiedUid,
        idToken,
        email: verifiedEmail,
        companySellerId: companySeller._id,
        partnerSellerId: seller._id,
        role
      })
    : 0;

  if (role === USER_ROLES.DISTRIBUTOR) {
    await syncAssignedDealersForDistributor({
      distributorSellerId: seller._id,
      distributorEmail: verifiedEmail
    });
  }

  await linkDirectoryRecordOnSsoLogin({
    firebaseUid: verifiedUid,
    user,
    seller,
    ntpProfile: profile
  });

  if (newlyLinked) {
    await logAuditEvent({
      sellerId: seller._id,
      userId: user._id,
      userName: user.name,
      userRole: user.role,
      action: 'CREATE',
      module: 'AUTH',
      entityType: 'User',
      entityId: user._id.toString(),
      description: `Firebase Mall SSO linked ${role} "${seller.businessName}" (UID: ${verifiedUid}) with zero password storage; synced ${syncedOrdersCount} Mall orders.`,
      ipAddress
    });
  }

  return { user, seller, verifiedUid, syncedOrdersCount, newlyLinked };
}

export async function attemptMallAutoLinkLogin(identifier, password, ipAddress = '') {
  const authResult = await authenticateMallUser(identifier, password);
  return linkAndAuthorizeMallIdentity(authResult, ipAddress);
}

export async function attemptMallGoogleAutoLinkLogin(googleIdToken, ipAddress = '', options = {}) {
  const authResult = await authenticateMallGoogleUser(googleIdToken, options);
  return linkAndAuthorizeMallIdentity(authResult, ipAddress);
}
