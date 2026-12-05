import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { Seller } from '../models/Seller.js';
import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import {
  USER_ROLES,
  SELLER_TYPES,
  COMPANY_ADMIN_ROLES,
  COMPANY_STAFF_ROLES,
  ALL_COMPANY_ROLES,
  PERMISSION_MODULES,
  COMPANY_DEPARTMENTS,
  DEFAULT_ROLE_PERMISSIONS,
  ALL_PERMISSIONS
} from '../constants/roles.js';

/**
 * Generate a cryptographically secure random temporary password.
 * Format: Paint# + 8 hex characters (e.g. Paint#3A8C91F2)
 */
function generateSecureTemporaryPassword() {
  const token = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `Paint#${token}`;
}

/**
 * Helper to resolve the Nature Tree Paints Manufacturer Seller ID
 */
async function getManufacturerSellerId(currentSellerId) {
  if (currentSellerId) return currentSellerId;
  const mfr = await Seller.findOne({ sellerType: SELLER_TYPES.MANUFACTURER });
  return mfr?._id || null;
}

/**
 * List company users with search, role, status, and department filtering.
 */
export const getUsers = async (req, res, next) => {
  try {
    const {
      role,
      status,
      department,
      search,
      scope,
      includePartners,
      page = 1,
      limit = 50
    } = req.query;

    const query = {};

    // Role filtering
    if (role && role !== 'ALL') {
      query.role = role;
    } else if (scope === 'admins') {
      query.role = { $in: COMPANY_ADMIN_ROLES };
    } else if (scope === 'staff') {
      query.role = { $in: COMPANY_STAFF_ROLES };
    } else if (includePartners !== 'true') {
      // By default for company user management, list only company admin & staff
      query.role = { $in: ALL_COMPANY_ROLES };
    }

    // Status filtering
    if (status && status !== 'ALL') {
      query.status = status;
    }

    // Department filtering
    if (department && department !== 'ALL') {
      query.department = department;
    }

    // Search query
    if (search && String(search).trim()) {
      const searchRegex = new RegExp(String(search).trim(), 'i');
      query.$or = [
        { name: searchRegex },
        { email: searchRegex },
        { phone: searchRegex },
        { designation: searchRegex },
        { department: searchRegex }
      ];
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
    const skip = (pageNum - 1) * limitNum;

    const [users, total] = await Promise.all([
      User.find(query)
        .select('-passwordHash -passwordResetToken -passwordResetExpires')
        .populate('createdBy', 'name email role')
        .populate('updatedBy', 'name email role')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      User.countDocuments(query)
    ]);

    return ApiResponse.success(
      res,
      {
        users,
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum)
      },
      'Users retrieved successfully'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * Get aggregated user metrics for dashboard widgets & header counts.
 */
export const getUserStats = async (req, res, next) => {
  try {
    const companyFilter = { role: { $in: ALL_COMPANY_ROLES } };

    const [
      totalCompanyUsers,
      activeUsers,
      superAdmins,
      companyAdmins,
      accountsStaff,
      salesStaff,
      operationsStaff,
      supportStaff,
      hrStaff,
      generalStaff,
      blockedUsers,
      deactivatedUsers
    ] = await Promise.all([
      User.countDocuments(companyFilter),
      User.countDocuments({ ...companyFilter, status: 'ACTIVE' }),
      User.countDocuments({ role: USER_ROLES.SUPER_ADMIN }),
      User.countDocuments({ role: { $in: [USER_ROLES.MANUFACTURER, USER_ROLES.COMPANY_ADMIN] } }),
      User.countDocuments({ role: USER_ROLES.ACCOUNTS_STAFF }),
      User.countDocuments({ role: USER_ROLES.SALES_STAFF }),
      User.countDocuments({ role: USER_ROLES.OPERATIONS_STAFF }),
      User.countDocuments({ role: USER_ROLES.SUPPORT_STAFF }),
      User.countDocuments({ role: USER_ROLES.HR_STAFF }),
      User.countDocuments({ role: USER_ROLES.STAFF }),
      User.countDocuments({ ...companyFilter, status: 'BLOCKED' }),
      User.countDocuments({ ...companyFilter, status: 'DEACTIVATED' })
    ]);

    return ApiResponse.success(
      res,
      {
        totalCompanyUsers,
        activeUsers,
        superAdmins,
        companyAdmins,
        totalAdmins: superAdmins + companyAdmins,
        accountsStaff,
        salesStaff,
        operationsStaff,
        supportStaff,
        hrStaff,
        generalStaff,
        totalStaff: accountsStaff + salesStaff + operationsStaff + supportStaff + hrStaff + generalStaff,
        blockedUsers,
        deactivatedUsers,
        inactiveUsers: blockedUsers + deactivatedUsers
      },
      'User statistics loaded successfully'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * Metadata endpoint providing supported roles, permission modules, and company departments.
 */
export const getUserRolesAndPermissions = async (req, res, next) => {
  try {
    const rolesMetadata = [
      {
        key: USER_ROLES.SUPER_ADMIN,
        label: 'Super Admin',
        category: 'ADMIN',
        description: 'Ultimate system authority with full configuration, role elevation, and security access.',
        defaultPermissions: DEFAULT_ROLE_PERMISSIONS[USER_ROLES.SUPER_ADMIN]
      },
      {
        key: USER_ROLES.COMPANY_ADMIN,
        label: 'Company Admin',
        category: 'ADMIN',
        description: 'Nature Tree Paints executive admin managing company operations, registrations, and staff.',
        defaultPermissions: DEFAULT_ROLE_PERMISSIONS[USER_ROLES.COMPANY_ADMIN]
      },
      {
        key: USER_ROLES.ACCOUNTS_STAFF,
        label: 'Accounts Staff',
        category: 'STAFF',
        description: 'Finance division responsible for ledgers, vouchers, GST returns, and bank reconciliation.',
        defaultPermissions: DEFAULT_ROLE_PERMISSIONS[USER_ROLES.ACCOUNTS_STAFF]
      },
      {
        key: USER_ROLES.SALES_STAFF,
        label: 'Sales Staff',
        category: 'STAFF',
        description: 'Sales and marketing team managing CRM deals, quotations, sales orders, and invoices.',
        defaultPermissions: DEFAULT_ROLE_PERMISSIONS[USER_ROLES.SALES_STAFF]
      },
      {
        key: USER_ROLES.OPERATIONS_STAFF,
        label: 'Operations Staff',
        category: 'STAFF',
        description: 'Factory and warehouse personnel handling inventory, batches, godowns, and GRN purchases.',
        defaultPermissions: DEFAULT_ROLE_PERMISSIONS[USER_ROLES.OPERATIONS_STAFF]
      },
      {
        key: USER_ROLES.SUPPORT_STAFF,
        label: 'Support Staff',
        category: 'STAFF',
        description: 'Customer service desk addressing partner inquiries, order tracking, and issue tickets.',
        defaultPermissions: DEFAULT_ROLE_PERMISSIONS[USER_ROLES.SUPPORT_STAFF]
      },
      {
        key: USER_ROLES.HR_STAFF,
        label: 'HR Staff',
        category: 'STAFF',
        description: 'Human resources managing employee records, attendance monitoring, and monthly payroll.',
        defaultPermissions: DEFAULT_ROLE_PERMISSIONS[USER_ROLES.HR_STAFF]
      },
      {
        key: USER_ROLES.STAFF,
        label: 'General Staff',
        category: 'STAFF',
        description: 'Standard company staff with fundamental operational access.',
        defaultPermissions: DEFAULT_ROLE_PERMISSIONS[USER_ROLES.STAFF]
      }
    ];

    return ApiResponse.success(
      res,
      {
        roles: rolesMetadata,
        modules: PERMISSION_MODULES,
        departments: COMPANY_DEPARTMENTS,
        allPermissions: ALL_PERMISSIONS
      },
      'Roles and permissions metadata retrieved successfully'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * Get single user details by ID with populated audit history.
 */
export const getUserById = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id)
      .select('-passwordHash -passwordResetToken -passwordResetExpires')
      .populate('createdBy', 'name email role')
      .populate('updatedBy', 'name email role')
      .populate('history.changedBy', 'name email role')
      .lean();

    if (!user) {
      throw ApiError.notFound('User was not found');
    }

    return ApiResponse.success(res, user, 'User details loaded successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * Create a new company user with full validation, temporary password, and audit trail.
 */
export const createUser = async (req, res, next) => {
  try {
    const {
      name,
      email,
      phone,
      role,
      department,
      designation,
      status = 'ACTIVE',
      permissions,
      customPassword
    } = req.body;

    if (!name || !String(name).trim()) {
      throw ApiError.badRequest('Full name is required');
    }

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) {
      throw ApiError.badRequest('A valid email address is required');
    }

    if (!role || !Object.values(USER_ROLES).includes(role)) {
      throw ApiError.badRequest(`Invalid account role specified: ${role}`);
    }

    // Restriction: Distributor and Dealer accounts cannot be created here
    if (role === USER_ROLES.DISTRIBUTOR || role === USER_ROLES.DEALER) {
      throw ApiError.badRequest(
        'Distributor and Dealer accounts must be registered through the mobile app and approved via the Registration Approval workflow.'
      );
    }

    // Restriction: Only Super Admin can create Super Admin or Company Admin
    const isElevatedRole =
      role === USER_ROLES.SUPER_ADMIN ||
      role === USER_ROLES.COMPANY_ADMIN ||
      role === USER_ROLES.MANUFACTURER;

    if (isElevatedRole && req.user.role !== USER_ROLES.SUPER_ADMIN) {
      throw ApiError.forbidden(
        'Only Super Admin can create or assign Company Administrator or Super Admin accounts.'
      );
    }

    // Check email uniqueness
    const normalizedEmail = email.toLowerCase().trim();
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      throw ApiError.conflict('An account with this email address already exists');
    }

    // Determine temporary password
    const tempPassword =
      customPassword && String(customPassword).trim().length >= 8
        ? String(customPassword).trim()
        : generateSecureTemporaryPassword();

    // Determine permissions (fall back to role defaults if none provided)
    const assignedPermissions =
      Array.isArray(permissions) && permissions.length > 0
        ? permissions
        : DEFAULT_ROLE_PERMISSIONS[role] || [];

    // Resolve Manufacturer sellerId
    const targetSellerId = await getManufacturerSellerId(req.sellerId || req.user.sellerId);

    const tempPasswordExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const newUser = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      phone: phone ? String(phone).trim() : '',
      passwordHash: tempPassword,
      role,
      department: department ? String(department).trim() : '',
      designation: designation ? String(designation).trim() : '',
      status: ['ACTIVE', 'BLOCKED', 'DEACTIVATED'].includes(status) ? status : 'ACTIVE',
      isActive: status === 'ACTIVE',
      mustChangePassword: true,
      isTemporaryPassword: true,
      tempPasswordExpires: tempPasswordExpiry,
      sellerId: targetSellerId,
      permissions: assignedPermissions,
      createdBy: req.user._id,
      updatedBy: req.user._id,
      history: [
        {
          action: 'CREATED',
          changedBy: req.user._id,
          changedByName: req.user.name,
          changedAt: new Date(),
          reason: 'Initial account creation by administrator',
          details: { role, department, designation, status }
        }
      ]
    });

    // Record in immutable audit log
    await logAuditEvent({
      sellerId: targetSellerId,
      userId: req.user._id,
      userName: req.user.name,
      userRole: req.user.role,
      action: 'CREATE',
      module: 'USER_MANAGEMENT',
      entityType: 'User',
      entityId: String(newUser._id),
      description: `Created company user "${newUser.name}" (${newUser.email}) with role ${newUser.role} in ${newUser.department || 'General'}.`
    });

    return ApiResponse.created(
      res,
      {
        user: {
          id: newUser._id,
          name: newUser.name,
          email: newUser.email,
          phone: newUser.phone,
          role: newUser.role,
          department: newUser.department,
          designation: newUser.designation,
          status: newUser.status,
          isActive: newUser.isActive,
          mustChangePassword: newUser.mustChangePassword,
          isTemporaryPassword: newUser.isTemporaryPassword,
          tempPasswordExpires: newUser.tempPasswordExpires,
          permissions: newUser.permissions,
          createdAt: newUser.createdAt
        },
        temporaryPassword: tempPassword,
        expiresAt: tempPasswordExpiry
      },
      `User ${newUser.name} created successfully. Temporary credentials generated.`
    );
  } catch (error) {
    next(error);
  }
};

/**
 * Update user details, permissions, department, designation, or status.
 */
export const updateUser = async (req, res, next) => {
  try {
    const { id } = req.params;
    const {
      name,
      phone,
      role,
      department,
      designation,
      status,
      permissions
    } = req.body;

    const user = await User.findById(id).select('+passwordHash');
    if (!user) {
      throw ApiError.notFound('User was not found');
    }

    // Protection: Non-SuperAdmin cannot modify a Super Admin
    if (user.role === USER_ROLES.SUPER_ADMIN && req.user.role !== USER_ROLES.SUPER_ADMIN) {
      throw ApiError.forbidden('Only Super Admin can modify a Super Admin account.');
    }

    // Protection: Non-SuperAdmin cannot elevate anyone to Super Admin or Company Admin
    if (
      role &&
      role !== user.role &&
      (role === USER_ROLES.SUPER_ADMIN || role === USER_ROLES.COMPANY_ADMIN || role === USER_ROLES.MANUFACTURER) &&
      req.user.role !== USER_ROLES.SUPER_ADMIN
    ) {
      throw ApiError.forbidden('Only Super Admin can elevate an account to Administrator.');
    }

    // Protection: Cannot convert company user to Distributor or Dealer
    if (role === USER_ROLES.DISTRIBUTOR || role === USER_ROLES.DEALER) {
      throw ApiError.badRequest('Cannot convert company users to mobile partner roles.');
    }

    const changes = {};

    if (name && name.trim() && name.trim() !== user.name) {
      changes.name = { from: user.name, to: name.trim() };
      user.name = name.trim();
    }

    if (phone !== undefined && phone !== user.phone) {
      changes.phone = { from: user.phone, to: phone };
      user.phone = String(phone).trim();
    }

    if (department !== undefined && department !== user.department) {
      changes.department = { from: user.department, to: department };
      user.department = String(department).trim();
    }

    if (designation !== undefined && designation !== user.designation) {
      changes.designation = { from: user.designation, to: designation };
      user.designation = String(designation).trim();
    }

    if (role && role !== user.role) {
      changes.role = { from: user.role, to: role };
      user.role = role;
    }

    if (Array.isArray(permissions)) {
      changes.permissions = { from: user.permissions, to: permissions };
      user.permissions = permissions;
    }

    if (status && status !== user.status) {
      // Cannot deactivate own account
      if (req.user._id.toString() === user._id.toString()) {
        throw ApiError.badRequest('You cannot deactivate or change the status of your own account.');
      }
      changes.status = { from: user.status, to: status };
      user.status = status;
      user.isActive = status === 'ACTIVE';
    }

    user.updatedBy = req.user._id;

    if (Object.keys(changes).length > 0) {
      user.history.push({
        action: 'UPDATED',
        changedBy: req.user._id,
        changedByName: req.user.name,
        changedAt: new Date(),
        reason: req.body.reason || 'User details updated by administrator',
        details: changes
      });

      await user.save();

      const sellerId = await getManufacturerSellerId(user.sellerId || req.sellerId);
      await logAuditEvent({
        sellerId,
        userId: req.user._id,
        userName: req.user.name,
        userRole: req.user.role,
        action: 'UPDATE',
        module: 'USER_MANAGEMENT',
        entityType: 'User',
        entityId: String(user._id),
        description: `Updated profile for "${user.name}" (${user.email}). Changed: ${Object.keys(changes).join(', ')}.`
      });
    }

    return ApiResponse.success(res, user, 'User updated successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * Toggle user status: ACTIVE, BLOCKED, or DEACTIVATED with required reason.
 */
export const updateUserStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, reason } = req.body;

    if (!['ACTIVE', 'BLOCKED', 'DEACTIVATED'].includes(status)) {
      throw ApiError.badRequest('Valid status must be ACTIVE, BLOCKED, or DEACTIVATED');
    }

    const user = await User.findById(id);
    if (!user) {
      throw ApiError.notFound('User was not found');
    }

    // Protection: Cannot block/deactivate own account
    if (req.user._id.toString() === user._id.toString()) {
      throw ApiError.badRequest('You cannot block or deactivate your own account.');
    }

    // Protection: Only Super Admin can change status of a Super Admin
    if (user.role === USER_ROLES.SUPER_ADMIN && req.user.role !== USER_ROLES.SUPER_ADMIN) {
      throw ApiError.forbidden('Only Super Admin can change the status of a Super Admin account.');
    }

    const prevStatus = user.status;
    user.status = status;
    user.isActive = status === 'ACTIVE';
    user.updatedBy = req.user._id;

    user.history.push({
      action: status === 'ACTIVE' ? 'ACTIVATED' : status === 'BLOCKED' ? 'BLOCKED' : 'DEACTIVATED',
      changedBy: req.user._id,
      changedByName: req.user.name,
      changedAt: new Date(),
      reason: reason || `Status changed from ${prevStatus} to ${status}`
    });

    await user.save();

    const sellerId = await getManufacturerSellerId(user.sellerId || req.sellerId);
    await logAuditEvent({
      sellerId,
      userId: req.user._id,
      userName: req.user.name,
      userRole: req.user.role,
      action: 'UPDATE',
      module: 'USER_MANAGEMENT',
      entityType: 'User',
      entityId: String(user._id),
      description: `Account status for "${user.name}" (${user.email}) changed from ${prevStatus} to ${status}. Reason: ${reason || 'N/A'}`
    });

    return ApiResponse.success(
      res,
      {
        id: user._id,
        name: user.name,
        email: user.email,
        status: user.status,
        isActive: user.isActive
      },
      `User status updated to ${status}`
    );
  } catch (error) {
    next(error);
  }
};

/**
 * Generate a fresh 24-hour temporary login password for an existing company user.
 * Returned to the authorized Admin once in the response.
 */
export const resetUserPassword = async (req, res, next) => {
  try {
    const { id } = req.params;

    const user = await User.findById(id).select('+passwordHash');
    if (!user) {
      throw ApiError.notFound('User was not found');
    }

    // Protection: Non-SuperAdmin cannot reset Super Admin password
    if (user.role === USER_ROLES.SUPER_ADMIN && req.user.role !== USER_ROLES.SUPER_ADMIN) {
      throw ApiError.forbidden('Only Super Admin can reset credentials for a Super Admin.');
    }

    if (user.status !== 'ACTIVE') {
      throw ApiError.badRequest(`Cannot generate temporary credentials for a ${user.status.toLowerCase()} account. Reactivate the account first.`);
    }

    const tempPassword = generateSecureTemporaryPassword();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    user.passwordHash = tempPassword;
    user.mustChangePassword = true;
    user.isTemporaryPassword = true;
    user.tempPasswordExpires = expiresAt;
    user.passwordResetToken = null;
    user.passwordResetExpires = null;
    user.updatedBy = req.user._id;

    user.history.push({
      action: 'PASSWORD_RESET',
      changedBy: req.user._id,
      changedByName: req.user.name,
      changedAt: new Date(),
      reason: 'Administrator generated 24-hour temporary login credentials.'
    });

    await user.save();

    const sellerId = await getManufacturerSellerId(user.sellerId || req.sellerId);
    await logAuditEvent({
      sellerId,
      userId: req.user._id,
      userName: req.user.name,
      userRole: req.user.role,
      action: 'UPDATE',
      module: 'USER_MANAGEMENT',
      entityType: 'User',
      entityId: String(user._id),
      description: `Generated new temporary login credentials for "${user.name}" (${user.email}). Expiring in 24 hours.`
    });

    return ApiResponse.success(
      res,
      {
        temporaryPassword: tempPassword,
        expiresAt,
        email: user.email,
        name: user.name,
        role: user.role
      },
      `Temporary credentials generated for ${user.email}.`
    );
  } catch (error) {
    next(error);
  }
};

/**
 * Deactivate or remove a user account.
 */
export const deleteUser = async (req, res, next) => {
  try {
    const { id } = req.params;

    // Only Super Admin can delete user accounts
    if (req.user.role !== USER_ROLES.SUPER_ADMIN) {
      throw ApiError.forbidden('Only Super Admin can permanently remove user accounts.');
    }

    const user = await User.findById(id);
    if (!user) {
      throw ApiError.notFound('User was not found');
    }

    if (req.user._id.toString() === user._id.toString()) {
      throw ApiError.badRequest('You cannot delete your own account.');
    }

    // Safety: ensure at least one Super Admin remains
    if (user.role === USER_ROLES.SUPER_ADMIN) {
      const superAdminCount = await User.countDocuments({
        role: USER_ROLES.SUPER_ADMIN,
        status: 'ACTIVE'
      });
      if (superAdminCount <= 1) {
        throw ApiError.badRequest('Cannot delete the last remaining active Super Admin account.');
      }
    }

    user.status = 'DEACTIVATED';
    user.isActive = false;
    user.updatedBy = req.user._id;
    user.history.push({
      action: 'DEACTIVATED',
      changedBy: req.user._id,
      changedByName: req.user.name,
      changedAt: new Date(),
      reason: 'Account deactivated by Super Admin.'
    });

    await user.save();

    const sellerId = await getManufacturerSellerId(user.sellerId || req.sellerId);
    await logAuditEvent({
      sellerId,
      userId: req.user._id,
      userName: req.user.name,
      userRole: req.user.role,
      action: 'DELETE',
      module: 'USER_MANAGEMENT',
      entityType: 'User',
      entityId: String(user._id),
      description: `Deactivated user account for "${user.name}" (${user.email}).`
    });

    return ApiResponse.success(res, null, 'User account deactivated successfully.');
  } catch (error) {
    next(error);
  }
};
