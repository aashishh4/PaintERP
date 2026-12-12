import crypto from 'node:crypto';
import { Seller } from '../models/Seller.js';
import { User } from '../models/User.js';
import { RegistrationRequest } from '../models/RegistrationRequest.js';
import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { validateGSTIN, getStateNameFromCode } from '../utils/gstinValidator.js';
import {
  USER_ROLES,
  SELLER_TYPES,
  ALL_PERMISSIONS,
  COMPANY_ADMIN_ROLES,
  COMPANY_STAFF_ROLES
} from '../constants/roles.js';
import { sendPasswordResetEmail } from '../utils/emailService.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import {
  attemptMallAutoLinkLogin,
  attemptMallGoogleAutoLinkLogin
} from '../services/mallSsoService.js';

/**
 * Onboard a new business seller (Manufacturer, Distributor, or Dealer)
 * along with the primary owner/admin user account.
 */
export const registerSeller = async (req, res, next) => {
  try {
    const {
      businessName,
      tradeName,
      sellerType,
      gstin,
      stateCode: providedStateCode,
      address,
      contact,
      bankDetails,
      invoiceSettings,
      adminName,
      adminEmail,
      adminPhone,
      password
    } = req.body;

    if (!businessName || !sellerType || !adminName || !adminEmail || !password) {
      throw ApiError.badRequest('Missing required onboarding fields: businessName, sellerType, adminName, adminEmail, password');
    }

    if (!Object.values(SELLER_TYPES).includes(sellerType)) {
      throw ApiError.badRequest(`Invalid seller type. Allowed values: ${Object.values(SELLER_TYPES).join(', ')}`);
    }

    // Check if user email already exists
    const existingUser = await User.findOne({ email: adminEmail.toLowerCase().trim() });
    if (existingUser) {
      throw ApiError.conflict('An account with this email address already exists');
    }

    // Process GSTIN & State validation
    let resolvedStateCode = providedStateCode;
    let resolvedStateName = '';
    let resolvedPan = '';

    if (gstin) {
      const gstinResult = validateGSTIN(gstin);
      if (!gstinResult.isValid) {
        throw ApiError.badRequest(gstinResult.message);
      }
      resolvedStateCode = gstinResult.stateCode;
      resolvedStateName = gstinResult.stateName;
      resolvedPan = gstinResult.pan;
    } else {
      if (!resolvedStateCode) {
        throw ApiError.badRequest('State code is required if GSTIN is not provided');
      }
      resolvedStateName = getStateNameFromCode(resolvedStateCode);
    }

    // Create Seller Tenant Document
    const seller = await Seller.create({
      businessName,
      tradeName: tradeName || businessName,
      sellerType,
      gstin: gstin ? gstin.trim().toUpperCase() : undefined,
      pan: resolvedPan,
      stateCode: resolvedStateCode,
      stateName: resolvedStateName,
      address: address || {},
      contact: {
        email: contact?.email || adminEmail.toLowerCase().trim(),
        phone: contact?.phone || adminPhone,
        ...contact
      },
      bankDetails: bankDetails || {},
      invoiceSettings: invoiceSettings || {
        prefix: sellerType === SELLER_TYPES.MANUFACTURER ? 'MFG' : sellerType === SELLER_TYPES.DISTRIBUTOR ? 'DIS' : 'DLR',
        financialYear: '26-27'
      }
    });

    // Map Seller Type to primary User Role
    const roleMapping = {
      [SELLER_TYPES.MANUFACTURER]: USER_ROLES.MANUFACTURER,
      [SELLER_TYPES.DISTRIBUTOR]: USER_ROLES.DISTRIBUTOR,
      [SELLER_TYPES.DEALER]: USER_ROLES.DEALER
    };

    // Create Primary Admin User
    const user = await User.create({
      name: adminName,
      email: adminEmail.toLowerCase().trim(),
      phone: adminPhone,
      passwordHash: password,
      role: roleMapping[sellerType],
      sellerId: seller._id,
      permissions: ALL_PERMISSIONS,
      isActive: true,
      lastLogin: new Date()
    });

    const token = user.generateAuthToken();

    return ApiResponse.created(
      res,
      {
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          department: user.department || '',
          designation: user.designation || '',
          sellerId: user.sellerId,
          permissions: user.permissions,
          status: user.status,
          mustChangePassword: user.mustChangePassword ?? false
        },
        seller: {
          id: seller._id,
          businessName: seller.businessName,
          sellerType: seller.sellerType,
          gstin: seller.gstin,
          stateCode: seller.stateCode,
          stateName: seller.stateName,
          invoiceSettings: seller.invoiceSettings
        },
        token
      },
      'Business seller and primary administrator account successfully registered'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * Authenticate user and issue JWT token (supports email or mobile number login)
 */
export const login = async (req, res, next) => {
  try {
    const rawIdentifier = String(
      req.body?.email || req.body?.identifier || req.body?.mobile || req.body?.phone || ''
    ).trim();
    const password = String(req.body?.password || '');

    if (!rawIdentifier || !password) {
      throw ApiError.badRequest('Email or mobile number and password are required');
    }

    // Build user and registration request query based on identifier type
    let userQuery = {};
    let reqQuery = {};
    const isEmail = rawIdentifier.includes('@');

    if (isEmail) {
      const cleanEmail = rawIdentifier.toLowerCase();
      userQuery = { email: cleanEmail };
      reqQuery = { email: cleanEmail };
    } else {
      // Mobile number clean digits
      const digitsOnly = rawIdentifier.replace(/\D/g, '');
      const last10 = digitsOnly.length >= 10 ? digitsOnly.slice(-10) : digitsOnly;
      userQuery = {
        $or: [
          { phone: rawIdentifier },
          { phone: digitsOnly },
          { phone: { $regex: `${last10}$` } },
          { email: rawIdentifier.toLowerCase() },
        ],
      };
      reqQuery = {
        $or: [
          { mobile: rawIdentifier },
          { mobile: digitsOnly },
          { mobile: { $regex: `${last10}$` } },
          { email: rawIdentifier.toLowerCase() },
        ],
      };
    }

    let user = await User.findOne(userQuery).select('+passwordHash');
    let mallLinked = false;
    let syncedOrdersCount = 0;

    if (!user) {
      const pendingReq = await RegistrationRequest.findOne(reqQuery).sort({ createdAt: -1 });
      if (pendingReq) {
        if (pendingReq.status === 'PENDING') {
          throw ApiError.forbidden(
            `Your registration request (${pendingReq.reference}) is awaiting administrator approval. Please contact company administration.`
          );
        }
        if (pendingReq.status === 'REJECTED') {
          throw ApiError.forbidden(
            `Your registration request (${pendingReq.reference}) was rejected. Reason: ${
              pendingReq.rejectionReason || 'Please contact company administration.'
            }`
          );
        }
        if (pendingReq.status === 'BLOCKED') {
          throw ApiError.forbidden('Your registration account has been blocked by the administrator.');
        }
        if (pendingReq.status === 'DEACTIVATED') {
          throw ApiError.forbidden('Your registration account is deactivated. Please contact your administrator.');
        }
      }

      // Web Admin is strictly for PaintERP Company Admin / Staff (never Mall SSO)
      if (String(req.body?.clientType || '').trim().toLowerCase() === 'web-admin') {
        throw ApiError.unauthorized('Invalid email or password');
      }

      // Attempt Mall Ordering App SSO & automatic account linking (Dealers & Distributors only)
      const ssoResult = await attemptMallAutoLinkLogin(rawIdentifier, password, req.ip);
      if (!ssoResult?.user) {
        throw ApiError.unauthorized('Invalid email or password');
      }
      user = ssoResult.user;
      mallLinked = true;
      syncedOrdersCount = ssoResult.syncedOrdersCount || 0;
    }

    // Check account blocked / deactivated status
    if (user.status === 'BLOCKED') {
      throw ApiError.forbidden('Your account has been blocked. Please contact your administrator.');
    }

    if (!user.isActive || user.status === 'DEACTIVATED') {
      throw ApiError.forbidden('Your account is deactivated. Please contact your administrator.');
    }

    // Check linked RegistrationRequest status
    const linkedReq = await RegistrationRequest.findOne({
      $or: [{ createdUserId: user._id }, { email: user.email }],
    }).sort({ createdAt: -1 });

    if (linkedReq) {
      if (linkedReq.status === 'BLOCKED') {
        throw ApiError.forbidden('Your account has been blocked. Please contact your administrator.');
      }
      if (linkedReq.status === 'DEACTIVATED') {
        throw ApiError.forbidden('Your account is deactivated. Please contact your administrator.');
      }
      if (linkedReq.status === 'REJECTED') {
        throw ApiError.forbidden(
          `Your registration request (${linkedReq.reference}) was rejected. Reason: ${
            linkedReq.rejectionReason || 'Please contact company administration.'
          }`
        );
      }
      if (linkedReq.status === 'PENDING') {
        throw ApiError.forbidden('Your registration request is awaiting administrator approval.');
      }
    }

    // Verify credentials:
    // - FIREBASE_MALL users always authenticate via Firebase Auth (never local passwordHash)
    // - LOCAL users (SUPER_ADMIN, MANUFACTURER, STAFF, local DEALER/DISTRIBUTOR) use local bcrypt
    if (user.authProvider === 'FIREBASE_MALL' || user.firebaseUid) {
      const ssoResult = await attemptMallAutoLinkLogin(user.email, password, req.ip);
      if (!ssoResult?.user || ssoResult.verifiedUid !== user.firebaseUid) {
        throw ApiError.unauthorized('Invalid email or password');
      }
      mallLinked = true;
      syncedOrdersCount = ssoResult.syncedOrdersCount || 0;
    } else {
      const isMatch = await user.comparePassword(password);
      if (!isMatch) {
        throw ApiError.unauthorized('Invalid email or password');
      }
    }

    // Verify temporary password expiry
    if (user.mustChangePassword && user.isTemporaryPassword) {
      if (user.tempPasswordExpires && user.tempPasswordExpires < new Date()) {
        throw ApiError.unauthorized(
          'Temporary password has expired. Please ask your company administrator to generate a new temporary password.'
        );
      }
    }

    // Verify uninitialized credentials
    if (user.mustChangePassword && !user.isTemporaryPassword && !user.tempPasswordExpires) {
      if (linkedReq && linkedReq.passwordSetupStatus === 'PENDING') {
        throw ApiError.forbidden(
          'Your account is approved, but login credentials have not been initialized yet. Please contact your company administrator to obtain your temporary password.'
        );
      }
    }

    let seller = null;
    if (user.sellerId) {
      seller = await Seller.findById(user.sellerId);
      if (!seller || seller.status !== 'ACTIVE') {
        throw ApiError.forbidden('Associated seller business organization is inactive or suspended');
      }
    }

    return await finalizeLoginSession(res, user, seller, req.body?.clientType);
  } catch (error) {
    next(error);
  }
};

async function finalizeLoginSession(res, user, seller, clientType) {
  const isCompanyUser =
    COMPANY_ADMIN_ROLES.includes(user.role) ||
    (COMPANY_STAFF_ROLES.includes(user.role) && (!seller || seller?.sellerType === SELLER_TYPES.MANUFACTURER));

  const isMobileUser =
    user.role === USER_ROLES.DISTRIBUTOR ||
    user.role === USER_ROLES.DEALER ||
    (user.role === USER_ROLES.STAFF &&
      (seller?.sellerType === SELLER_TYPES.DISTRIBUTOR || seller?.sellerType === SELLER_TYPES.DEALER));

  if (clientType === 'web-admin') {
    if (!isCompanyUser) {
      throw ApiError.forbidden(
        'Access denied. The Web Admin Panel is restricted exclusively to Nature Tree Paints Company Administrators and Staff. Distributors and Dealers must log in using the PaintERP Mobile App.'
      );
    }
  } else if (clientType === 'mobile') {
    if (!isMobileUser) {
      throw ApiError.forbidden(
        'PaintERP Mobile is only for approved distributors and dealers. Company administrators should use the Web Admin Panel.'
      );
    }
  }

  user.lastLogin = new Date();
  await user.save();

  const token = user.generateAuthToken();

  return ApiResponse.success(
    res,
    {
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        department: user.department || '',
        designation: user.designation || '',
        sellerId: user.sellerId,
        permissions: user.permissions,
        status: user.status,
        mustChangePassword: user.mustChangePassword ?? false,
        isTemporaryPassword: user.isTemporaryPassword ?? false,
      },
      seller: seller
        ? {
            id: seller._id,
            businessName: seller.businessName,
            tradeName: seller.tradeName,
            sellerType: seller.sellerType,
            gstin: seller.gstin,
            stateCode: seller.stateCode,
            stateName: seller.stateName,
            address: seller.address,
            invoiceSettings: seller.invoiceSettings,
          }
        : null,
      token,
      clientAllowed: {
        webAdmin: isCompanyUser,
        mobileApp: isMobileUser,
      },
      requiresPasswordChange: user.mustChangePassword ?? false,
    },
    'Login successful'
  );
}

/**
 * Passwordless Google SSO login for existing Nature Tree Mall Dealers & Distributors.
 * POST /api/v1/auth/google-mall
 */
export const loginWithGoogleMall = async (req, res, next) => {
  try {
    const googleIdToken = String(req.body?.googleIdToken || req.body?.idToken || '').trim();
    if (!googleIdToken) {
      throw ApiError.badRequest('Google ID token is required');
    }

    const ssoResult = await attemptMallGoogleAutoLinkLogin(googleIdToken, req.ip);
    if (!ssoResult?.user) {
      throw ApiError.unauthorized('Unable to authenticate Google account with Nature Tree Mall');
    }

    const user = ssoResult.user;
    if (user.status === 'BLOCKED') {
      throw ApiError.forbidden('Your account has been blocked. Please contact your administrator.');
    }
    if (!user.isActive || user.status === 'DEACTIVATED') {
      throw ApiError.forbidden('Your account is deactivated. Please contact your administrator.');
    }

    let seller = null;
    if (user.sellerId) {
      seller = await Seller.findById(user.sellerId);
      if (!seller || seller.status !== 'ACTIVE') {
        throw ApiError.forbidden('Associated seller business organization is inactive or suspended');
      }
    }

    return await finalizeLoginSession(res, user, seller, req.body?.clientType || 'mobile');
  } catch (error) {
    next(error);
  }
};

/**
 * Fetch current authenticated user & seller details
 */
export const getCurrentUser = async (req, res, next) => {
  try {
    return ApiResponse.success(res, {
      user: {
        id: req.user._id,
        name: req.user.name,
        email: req.user.email,
        phone: req.user.phone,
        role: req.user.role,
        department: req.user.department || '',
        designation: req.user.designation || '',
        status: req.user.status || 'ACTIVE',
        sellerId: req.user.sellerId,
        permissions: req.user.permissions,
        mustChangePassword: req.user.mustChangePassword ?? false,
        isTemporaryPassword: req.user.isTemporaryPassword ?? false,
        createdAt: req.user.createdAt
      },
      seller: req.seller || null
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Create a staff member for the current seller
 */
export const createStaff = async (req, res, next) => {
  try {
    const { name, email, phone, password, permissions } = req.body;

    if (!name || !email || !password) {
      throw ApiError.badRequest('Name, email, and password are required for staff onboarding');
    }

    const existingUser = await User.findOne({ email: email.toLowerCase().trim() });
    if (existingUser) {
      throw ApiError.conflict('A user with this email already exists');
    }

    const staffUser = await User.create({
      name,
      email: email.toLowerCase().trim(),
      phone,
      passwordHash: password,
      role: USER_ROLES.STAFF,
      sellerId: req.sellerId,
      permissions: Array.isArray(permissions) ? permissions : [],
      isActive: true
    });

    return ApiResponse.created(
      res,
      {
        id: staffUser._id,
        name: staffUser.name,
        email: staffUser.email,
        phone: staffUser.phone,
        role: staffUser.role,
        sellerId: staffUser.sellerId,
        permissions: staffUser.permissions
      },
      'Staff member successfully created'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * Get all staff members for the current authenticated seller
 */
export const getStaffMembers = async (req, res, next) => {
  try {
    const staffList = await User.find({
      sellerId: req.sellerId,
      role: USER_ROLES.STAFF
    })
      .select('-passwordHash')
      .sort({ createdAt: -1 });

    return ApiResponse.success(res, staffList, 'Staff members retrieved successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * Update current seller profile (Business address, GSTIN, Bank details, Invoice Prefix)
 */
export const updateSellerProfile = async (req, res, next) => {
  try {
    const { tradeName, gstin, address, contact, bankDetails, invoiceSettings } = req.body;

    const updates = {};
    if (tradeName !== undefined) updates.tradeName = tradeName;
    if (address !== undefined) updates.address = address;
    if (contact !== undefined) updates.contact = contact;
    if (bankDetails !== undefined) updates.bankDetails = bankDetails;

    if (gstin !== undefined) {
      if (gstin) {
        const gstinResult = validateGSTIN(gstin);
        if (!gstinResult.isValid) {
          throw ApiError.badRequest(gstinResult.message);
        }
        updates.gstin = gstinResult.gstin;
        updates.stateCode = gstinResult.stateCode;
        updates.stateName = gstinResult.stateName;
        updates.pan = gstinResult.pan;
      } else {
        updates.gstin = '';
      }
    }

    if (invoiceSettings !== undefined) {
      updates.invoiceSettings = {
        ...req.seller.invoiceSettings.toObject(),
        ...invoiceSettings
      };
    }

    const updatedSeller = await Seller.findByIdAndUpdate(req.sellerId, { $set: updates }, { new: true });

    return ApiResponse.success(res, updatedSeller, 'Seller profile updated successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * Request password reset link / one-time code
 */
export const forgotPassword = async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) {
      throw ApiError.badRequest('Email address is required');
    }

    const user = await User.findOne({ email });
    if (!user || !user.isActive) {
      // Safe generic message
      return ApiResponse.success(
        res,
        null,
        'If this email address is registered, password reset instructions have been dispatched.'
      );
    }

    const resetCode = Math.floor(100000 + Math.random() * 900000).toString();
    const hashedCode = crypto.createHash('sha256').update(resetCode).digest('hex');

    user.passwordResetToken = hashedCode;
    user.passwordResetExpires = new Date(Date.now() + 15 * 60 * 1000); // 15 mins
    await user.save();

    await sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      resetCode,
    });

    return ApiResponse.success(
      res,
      null,
      'If this email address is registered, password reset instructions have been dispatched.'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * Reset password using one-time code
 */
export const resetPassword = async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const resetCode = String(req.body?.resetCode || req.body?.code || '').trim();
    const newPassword = String(req.body?.newPassword || req.body?.password || '');

    if (!email || !resetCode || !newPassword) {
      throw ApiError.badRequest('Email, reset code, and new password are required');
    }
    if (newPassword.length < 6) {
      throw ApiError.badRequest('New password must be at least 6 characters long');
    }

    const hashedCode = crypto.createHash('sha256').update(resetCode).digest('hex');

    const user = await User.findOne({
      email,
      passwordResetToken: hashedCode,
      passwordResetExpires: { $gt: new Date() },
    }).select('+passwordResetToken +passwordResetExpires');

    if (!user) {
      throw ApiError.badRequest('Invalid or expired password reset code. Please request a new one.');
    }

    user.passwordHash = newPassword;
    user.passwordResetToken = null;
    user.passwordResetExpires = null;
    user.mustChangePassword = false;
    await user.save();

    await RegistrationRequest.updateOne(
      { email },
      { passwordSetupStatus: 'COMPLETED' }
    );

    return ApiResponse.success(
      res,
      null,
      'Your password has been successfully reset. You may now sign in with your new password.'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * Set up password via one-time secure link or token
 */
export const setupPassword = async (req, res, next) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const token = String(req.body?.token || req.body?.resetCode || req.body?.code || '').trim();
    const newPassword = String(req.body?.newPassword || req.body?.password || '');

    if (!token || !newPassword) {
      throw ApiError.badRequest('Setup token and new password are required');
    }
    if (newPassword.length < 6) {
      throw ApiError.badRequest('New password must be at least 6 characters long');
    }

    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

    const query = {
      passwordResetToken: hashedToken,
      passwordResetExpires: { $gt: new Date() },
    };
    if (email) {
      query.email = email;
    }

    const user = await User.findOne(query).select('+passwordResetToken +passwordResetExpires');
    if (!user) {
      throw ApiError.badRequest('Invalid or expired password setup link/token. Please request a new link.');
    }

    user.passwordHash = newPassword;
    user.passwordResetToken = null;
    user.passwordResetExpires = null;
    user.mustChangePassword = false;
    await user.save();

    await RegistrationRequest.updateOne(
      { email: user.email },
      { passwordSetupStatus: 'COMPLETED' }
    );

    let seller = null;
    if (user.sellerId) {
      seller = await Seller.findById(user.sellerId);
    }

    const authToken = user.generateAuthToken();

    return ApiResponse.success(
      res,
      {
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          sellerId: user.sellerId,
          mustChangePassword: false,
        },
        token: authToken,
      },
      'Password setup completed successfully. You may now sign in to PaintERP Mobile.'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * Change password for authenticated user (e.g. settings)
 */
export const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      throw ApiError.badRequest('Current password and new password are required');
    }
    if (newPassword.length < 6) {
      throw ApiError.badRequest('New password must be at least 6 characters long');
    }

    const user = await User.findById(req.user._id).select('+passwordHash');
    if (!user) {
      throw ApiError.notFound('User not found');
    }

    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
      throw ApiError.badRequest('The current password entered is incorrect');
    }

    user.passwordHash = newPassword;
    user.mustChangePassword = false;
    user.isTemporaryPassword = false;
    user.tempPasswordExpires = null;
    user.passwordResetToken = null;
    user.passwordResetExpires = null;
    await user.save();

    await RegistrationRequest.updateMany(
      { $or: [{ createdUserId: user._id }, { email: user.email }] },
      { passwordSetupStatus: 'COMPLETED', temporaryPasswordExpiry: null }
    );

    return ApiResponse.success(res, null, 'Password updated successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * Mandatory first login password change (replaces temporary password with user's permanent password)
 */
export const forceChangePassword = async (req, res, next) => {
  try {
    const newPassword = String(req.body?.newPassword || req.body?.password || '').trim();
    if (!newPassword) {
      throw ApiError.badRequest('New password is required');
    }
    if (newPassword.length < 6) {
      throw ApiError.badRequest('New password must be at least 6 characters long');
    }

    const user = await User.findById(req.user._id).select('+passwordHash');
    if (!user) {
      throw ApiError.notFound('User not found');
    }

    if (user.status === 'BLOCKED' || !user.isActive || user.status === 'DEACTIVATED') {
      throw ApiError.forbidden('Your account is blocked or deactivated. Please contact company administration.');
    }

    // Save only secure bcrypt hash in MongoDB
    user.passwordHash = newPassword;
    user.mustChangePassword = false;
    user.isTemporaryPassword = false;
    user.tempPasswordExpires = null;
    user.passwordResetToken = null;
    user.passwordResetExpires = null;
    await user.save();

    // Mark RegistrationRequest status as COMPLETED
    await RegistrationRequest.updateMany(
      { $or: [{ createdUserId: user._id }, { email: user.email }] },
      {
        passwordSetupStatus: 'COMPLETED',
        temporaryPasswordExpiry: null,
      }
    );

    // Record audit log
    await logAuditEvent({
      sellerId: user.sellerId,
      userId: user._id,
      userName: user.name,
      userRole: user.role,
      action: 'UPDATE',
      module: 'USER_MANAGEMENT',
      entityType: 'User',
      entityId: String(user._id),
      description: `User ${user.email} (${user.role}) completed mandatory first-login password setup and activated their permanent credentials.`,
    });

    let seller = null;
    if (user.sellerId) {
      seller = await Seller.findById(user.sellerId);
    }

    const token = user.generateAuthToken();

    return ApiResponse.success(
      res,
      {
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          department: user.department || '',
          designation: user.designation || '',
          sellerId: user.sellerId,
          permissions: user.permissions,
          status: user.status,
          mustChangePassword: false,
          isTemporaryPassword: false,
        },
        seller: seller
          ? {
              id: seller._id,
              businessName: seller.businessName,
              tradeName: seller.tradeName,
              sellerType: seller.sellerType,
              gstin: seller.gstin,
              stateCode: seller.stateCode,
              stateName: seller.stateName,
              address: seller.address,
              invoiceSettings: seller.invoiceSettings,
            }
          : null,
        token,
      },
      'Password updated successfully. You have now established your permanent credentials.'
    );
  } catch (error) {
    next(error);
  }
};
