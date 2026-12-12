import { ENV } from '../config/env.js';
import { NtpPartnerDirectory } from '../models/NtpPartnerDirectory.js';
import { User } from '../models/User.js';
import { ExternalSellerMapping } from '../models/ExternalSellerMapping.js';
import { fetchReadOnlyNtpPartnerDirectory } from './firebaseAdminService.js';

let syncSchedulerTimer = null;

/**
 * Synchronizes NTP Dealers & Distributors into PaintERP's NtpPartnerDirectory.
 * - Strictly read-only against NTP Firebase Auth & Firestore.
 * - Anchors exclusively on { firebaseProjectId, firebaseUid }.
 * - Never auto-links LOCAL PaintERP accounts by email alone.
 * - Never deletes directory records if an NTP record is temporarily unavailable.
 */
export async function syncNtpPartnerDirectory() {
  const projectId = ENV.FIREBASE_PROJECT_ID || 'nature-tree';
  const profiles = await fetchReadOnlyNtpPartnerDirectory();

  const seenUids = new Set();
  let createdCount = 0;
  let updatedCount = 0;
  let linkedCount = 0;

  for (const prof of profiles) {
    const uid = String(prof.firebaseUid || '').trim();
    if (!uid) continue;
    seenUids.add(uid);

    // Link ONLY by verified immutable firebaseUid (never email-only merge with LOCAL accounts)
    const [existingUser, existingMapping] = await Promise.all([
      User.findOne({ firebaseUid: uid }).select('_id sellerId lastLogin').lean(),
      ExternalSellerMapping.findOne({
        sourceSystem: 'MALL_APP',
        externalId: uid,
        status: 'ACTIVE'
      })
        .select('sellerId')
        .lean()
    ]);

    const paintErpUserId = existingUser?._id || null;
    const paintErpSellerId = existingUser?.sellerId || existingMapping?.sellerId || null;
    const isLoggedIn = Boolean(paintErpUserId && paintErpSellerId);
    if (isLoggedIn) linkedCount += 1;

    const existingDir = await NtpPartnerDirectory.findOne({
      firebaseProjectId: projectId,
      firebaseUid: uid
    });

    const payload = {
      firebaseProjectId: projectId,
      firebaseUid: uid,
      ntpEmail: prof.ntpEmail,
      name: prof.name || '',
      companyName: prof.companyName || '',
      mobile: prof.mobile || '',
      ntpRole: prof.ntpRole,
      district: prof.district || '',
      state: prof.state || '',
      address: prof.address || '',
      gstin: prof.gstin || '',
      ntpApprovalStatus: prof.ntpApprovalStatus || 'PENDING',
      isApproved: Boolean(prof.isApproved),
      isActive: prof.isActive !== false,
      firebaseDisabled: Boolean(prof.firebaseDisabled),
      firebaseProviders: Array.isArray(prof.firebaseProviders) ? prof.firebaseProviders : [],
      hasGoogleProvider: Boolean(prof.hasGoogleProvider),
      ntpCreatedAt: prof.ntpCreatedAt || null,
      paintErpUserId,
      paintErpSellerId,
      loginStatus: isLoggedIn ? 'LOGGED_IN' : 'NOT_LOGGED_IN',
      lastLoginAt: existingUser?.lastLogin || existingDir?.lastLoginAt || null,
      lastSyncedAt: new Date(),
      syncStatus: 'SYNCED'
    };

    if (existingDir) {
      Object.assign(existingDir, payload);
      await existingDir.save();
      updatedCount += 1;
    } else {
      await NtpPartnerDirectory.create({
        ...payload,
        firstSeenAt: new Date()
      });
      createdCount += 1;
    }
  }

  // Mark any previously synced records not returned in this full snapshot as MISSING_IN_NTP (never delete!)
  if (seenUids.size > 0) {
    await NtpPartnerDirectory.updateMany(
      {
        firebaseProjectId: projectId,
        firebaseUid: { $nin: Array.from(seenUids) },
        syncStatus: 'SYNCED'
      },
      { $set: { syncStatus: 'MISSING_IN_NTP', lastSyncedAt: new Date() } }
    );
  }

  return {
    firebaseProjectId: projectId,
    totalFetched: profiles.length,
    createdCount,
    updatedCount,
    linkedCount
  };
}

/**
 * Links an NtpPartnerDirectory record by immutable Firebase UID during Google/Firebase SSO login.
 */
export async function linkDirectoryRecordOnSsoLogin({ firebaseUid, user, seller, ntpProfile = {} }) {
  const uid = String(firebaseUid || '').trim();
  if (!uid || !user?._id || !seller?._id) return null;
  const projectId = ENV.FIREBASE_PROJECT_ID || 'nature-tree';

  const existing = await NtpPartnerDirectory.findOne({
    firebaseProjectId: projectId,
    firebaseUid: uid
  });

  if (existing) {
    existing.paintErpUserId = user._id;
    existing.paintErpSellerId = seller._id;
    existing.loginStatus = 'LOGGED_IN';
    existing.lastLoginAt = new Date();
    existing.lastSyncedAt = new Date();
    existing.syncStatus = 'SYNCED';
    if (ntpProfile.email) existing.ntpEmail = String(ntpProfile.email).toLowerCase();
    if (ntpProfile.district) existing.district = ntpProfile.district;
    if (ntpProfile.state) existing.state = ntpProfile.state;
    await existing.save();
    return existing;
  }

  return NtpPartnerDirectory.create({
    firebaseProjectId: projectId,
    firebaseUid: uid,
    ntpEmail: String(ntpProfile.email || user.email || '').toLowerCase(),
    name: ntpProfile.businessName || user.name || '',
    companyName: seller.businessName || '',
    mobile: ntpProfile.phone || user.phone || '',
    ntpRole: user.role === 'DISTRIBUTOR' ? 'DISTRIBUTOR' : 'DEALER',
    district: ntpProfile.district || seller.address?.district || '',
    state: ntpProfile.state || seller.stateName || '',
    gstin: ntpProfile.gstin || seller.gstin || '',
    ntpApprovalStatus: 'APPROVED',
    isApproved: true,
    isActive: true,
    paintErpUserId: user._id,
    paintErpSellerId: seller._id,
    loginStatus: 'LOGGED_IN',
    lastLoginAt: new Date(),
    firstSeenAt: new Date(),
    lastSyncedAt: new Date(),
    syncStatus: 'SYNCED'
  });
}

export async function queryNtpPartnerDirectory({
  tab = 'ALL',
  district = '',
  state = '',
  role = '',
  approvalStatus = '',
  loginStatus = '',
  search = '',
  page = 1,
  limit = 50
} = {}) {
  const projectId = ENV.FIREBASE_PROJECT_ID || 'nature-tree';
  const baseFilter = { firebaseProjectId: projectId };
  const query = { ...baseFilter };

  const cleanTab = String(tab || 'ALL').toUpperCase();
  if (cleanTab === 'DEALERS') query.ntpRole = 'DEALER';
  else if (cleanTab === 'DISTRIBUTORS') query.ntpRole = 'DISTRIBUTOR';
  else if (cleanTab === 'ACTIVE_ACCOUNTS') query.loginStatus = 'LOGGED_IN';
  else if (cleanTab === 'NOT_LOGGED_IN') query.loginStatus = 'NOT_LOGGED_IN';
  else if (cleanTab === 'PENDING_APPROVAL') query.ntpApprovalStatus = 'PENDING';

  if (role && String(role).toUpperCase() !== 'ALL') query.ntpRole = String(role).toUpperCase();
  if (approvalStatus && String(approvalStatus).toUpperCase() !== 'ALL') {
    query.ntpApprovalStatus = String(approvalStatus).toUpperCase();
  }
  if (loginStatus && String(loginStatus).toUpperCase() !== 'ALL') {
    query.loginStatus = String(loginStatus).toUpperCase();
  }
  if (district && String(district).toUpperCase() !== 'ALL') {
    query.district = new RegExp(`^${String(district).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
  }
  if (state && String(state).toUpperCase() !== 'ALL') {
    query.state = new RegExp(`^${String(state).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
  }
  if (search && String(search).trim()) {
    const rx = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    query.$or = [
      { name: rx },
      { companyName: rx },
      { ntpEmail: rx },
      { mobile: rx },
      { district: rx },
      { firebaseUid: rx }
    ];
  }

  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
  const safePage = Math.max(1, Number(page) || 1);
  const skip = (safePage - 1) * safeLimit;

  const [
    rows,
    totalFiltered,
    allCount,
    dealersCount,
    distributorsCount,
    activeCount,
    notLoggedInCount,
    pendingCount,
    districts,
    states
  ] = await Promise.all([
    NtpPartnerDirectory.find(query)
      .sort({ ntpCreatedAt: -1, lastSyncedAt: -1 })
      .skip(skip)
      .limit(safeLimit)
      .lean(),
    NtpPartnerDirectory.countDocuments(query),
    NtpPartnerDirectory.countDocuments(baseFilter),
    NtpPartnerDirectory.countDocuments({ ...baseFilter, ntpRole: 'DEALER' }),
    NtpPartnerDirectory.countDocuments({ ...baseFilter, ntpRole: 'DISTRIBUTOR' }),
    NtpPartnerDirectory.countDocuments({ ...baseFilter, loginStatus: 'LOGGED_IN' }),
    NtpPartnerDirectory.countDocuments({ ...baseFilter, loginStatus: 'NOT_LOGGED_IN' }),
    NtpPartnerDirectory.countDocuments({ ...baseFilter, ntpApprovalStatus: 'PENDING' }),
    NtpPartnerDirectory.distinct('district', { ...baseFilter, district: { $ne: '' } }),
    NtpPartnerDirectory.distinct('state', { ...baseFilter, state: { $ne: '' } })
  ]);

  return {
    partners: rows,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total: totalFiltered,
      totalPages: Math.max(1, Math.ceil(totalFiltered / safeLimit))
    },
    counts: {
      ALL: allCount,
      DEALERS: dealersCount,
      DISTRIBUTORS: distributorsCount,
      ACTIVE_ACCOUNTS: activeCount,
      NOT_LOGGED_IN: notLoggedInCount,
      PENDING_APPROVAL: pendingCount
    },
    filterOptions: {
      districts: districts.filter(Boolean).sort(),
      states: states.filter(Boolean).sort()
    }
  };
}

export function startNtpDirectorySyncScheduler(intervalMs = 15 * 60 * 1000) {
  if (ENV.NODE_ENV === 'test' || syncSchedulerTimer) return;
  // Initial non-blocking sync 5s after startup
  setTimeout(() => {
    syncNtpPartnerDirectory().catch((err) => {
      console.warn('[NtpDirectorySync] Initial scheduled sync skipped/warned:', err?.message);
    });
  }, 5000).unref();

  syncSchedulerTimer = setInterval(() => {
    syncNtpPartnerDirectory().catch((err) => {
      console.warn('[NtpDirectorySync] Periodic sync warning:', err?.message);
    });
  }, intervalMs);
  syncSchedulerTimer.unref();
}
