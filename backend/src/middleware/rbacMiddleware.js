import { ApiError } from '../utils/apiError.js';
import {
  USER_ROLES,
  SELLER_TYPES,
  COMPANY_ADMIN_ROLES,
  COMPANY_STAFF_ROLES
} from '../constants/roles.js';
import { Seller } from '../models/Seller.js';

export const requireRole = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return next(ApiError.unauthorized('Authentication required'));
    }

    if (req.user.role === USER_ROLES.SUPER_ADMIN) {
      return next();
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        ApiError.forbidden(
          `Access denied. Role '${req.user.role}' does not have sufficient permissions for this operation.`
        )
      );
    }

    next();
  };
};

/**
 * Enforce that the authenticated user is a Super Admin.
 */
export const requireSuperAdmin = (req, res, next) => {
  if (!req.user) {
    return next(ApiError.unauthorized('Authentication required'));
  }

  if (req.user.role !== USER_ROLES.SUPER_ADMIN) {
    return next(
      ApiError.forbidden('Access denied. This operation requires Super Admin authorization.')
    );
  }

  next();
};

/**
 * Enforce that the authenticated user is a Nature Tree Paints Company Admin or Company Staff.
 * Strictly rejects Distributor and Dealer tokens with HTTP 403.
 */
export const requireCompanyAdmin = async (req, res, next) => {
  try {
    if (!req.user) {
      return next(ApiError.unauthorized('Authentication required'));
    }

    // Super Admin and Company Admins (Manufacturer / Company Admin)
    if (COMPANY_ADMIN_ROLES.includes(req.user.role)) {
      return next();
    }

    // Company Staff (staff belonging to Manufacturer organization)
    if (COMPANY_STAFF_ROLES.includes(req.user.role)) {
      if (!req.user.sellerId) {
        // Global staff or unassigned staff treated as company staff
        return next();
      }
      const seller = req.seller || (await Seller.findById(req.user.sellerId));
      if (seller && seller.sellerType === SELLER_TYPES.MANUFACTURER) {
        return next();
      }
    }

    return next(
      ApiError.forbidden(
        'Access denied. This operation is restricted exclusively to Nature Tree Paints Company Administration. Distributors and Dealers do not have permission to access this resource.'
      )
    );
  } catch (err) {
    return next(err);
  }
};

/**
 * Enforce that the authenticated seller organization matches one of the allowed seller types.
 * Always resolves sellerType from backend-authenticated req.seller (never from frontend input).
 */
export const requireSellerType = (...allowedSellerTypes) => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return next(ApiError.unauthorized('Authentication required'));
      }

      const seller =
        req.seller ||
        (req.sellerId ? await Seller.findById(req.sellerId).select('sellerType status') : null);

      if (!seller || seller.status !== 'ACTIVE') {
        return next(ApiError.forbidden('Active seller organization is required for this operation.'));
      }

      if (!allowedSellerTypes.includes(seller.sellerType)) {
        return next(
          ApiError.forbidden(
            `Access denied. This endpoint is restricted to ${allowedSellerTypes.join(' or ')} accounts.`
          )
        );
      }

      return next();
    } catch (err) {
      return next(err);
    }
  };
};

/**
 * Enforce Distributor-only access (DISTRIBUTOR seller organization + DISTRIBUTOR or its STAFF user).
 * Rejects Dealer, Manufacturer, and Company Admin tokens unless operating as a Distributor tenant.
 */
export const requireDistributor = async (req, res, next) => {
  try {
    if (!req.user) {
      return next(ApiError.unauthorized('Authentication required'));
    }

    const seller =
      req.seller ||
      (req.sellerId ? await Seller.findById(req.sellerId).select('sellerType status') : null);

    const allowedUserRoles = [USER_ROLES.DISTRIBUTOR, USER_ROLES.STAFF];
    if (
      !seller ||
      seller.status !== 'ACTIVE' ||
      seller.sellerType !== SELLER_TYPES.DISTRIBUTOR ||
      !allowedUserRoles.includes(req.user.role)
    ) {
      return next(
        ApiError.forbidden('Access denied. This operation is restricted to authorized Distributors.')
      );
    }

    return next();
  } catch (err) {
    return next(err);
  }
};

/**
 * Enforce Dealer-only access (DEALER seller organization + DEALER or its STAFF user).
 */
export const requireDealer = async (req, res, next) => {
  try {
    if (!req.user) {
      return next(ApiError.unauthorized('Authentication required'));
    }

    const seller =
      req.seller ||
      (req.sellerId ? await Seller.findById(req.sellerId).select('sellerType status') : null);

    const allowedUserRoles = [USER_ROLES.DEALER, USER_ROLES.STAFF];
    if (
      !seller ||
      seller.status !== 'ACTIVE' ||
      seller.sellerType !== SELLER_TYPES.DEALER ||
      !allowedUserRoles.includes(req.user.role)
    ) {
      return next(
        ApiError.forbidden('Access denied. This operation is restricted to authorized Dealers.')
      );
    }

    return next();
  } catch (err) {
    return next(err);
  }
};

/**
 * Verify that a target dealer (:dealerId) is explicitly assigned to the authenticated Distributor
 * via Seller.parentDistributorId === req.sellerId. Never trusts frontend-supplied sellerId.
 */
export const verifyAssignedDealer = (paramName = 'dealerId') => {
  return async (req, res, next) => {
    try {
      const targetDealerId = req.params?.[paramName];
      if (!targetDealerId) {
        return next(ApiError.badRequest(`Missing required parameter: ${paramName}`));
      }

      if (!req.sellerId || req.seller?.sellerType !== SELLER_TYPES.DISTRIBUTOR) {
        return next(
          ApiError.forbidden('Access denied. Only an authorized Distributor can access assigned dealer records.')
        );
      }

      const assignedDealer = await Seller.findOne({
        _id: targetDealerId,
        sellerType: SELLER_TYPES.DEALER,
        parentDistributorId: req.sellerId
      }).select('businessName tradeName sellerType gstin stateCode stateName address contact status parentDistributorId createdAt');

      if (!assignedDealer) {
        return next(
          ApiError.notFound('Assigned dealer not found under your distributor network.')
        );
      }

      req.assignedDealer = assignedDealer;
      return next();
    } catch (err) {
      return next(err);
    }
  };
};

export const requirePermission = (permission) => {
  return (req, res, next) => {
    if (!req.user) {
      return next(ApiError.unauthorized('Authentication required'));
    }

    // Business owners and Super Admins have all permissions within their tenant
    const OWNER_ROLES = [
      USER_ROLES.SUPER_ADMIN,
      USER_ROLES.MANUFACTURER,
      USER_ROLES.COMPANY_ADMIN,
      USER_ROLES.DISTRIBUTOR,
      USER_ROLES.DEALER
    ];

    if (OWNER_ROLES.includes(req.user.role)) {
      return next();
    }

    if (!permission || typeof permission !== 'string') {
      return next(ApiError.forbidden('Access denied. Permission configuration invalid.'));
    }

    const userPerms = Array.isArray(req.user.permissions) ? req.user.permissions : [];

    // Check staff permissions array with wildcard support
    if (
      userPerms.includes('*:*') ||
      userPerms.includes(permission) ||
      userPerms.includes(permission.split(':')[0] + ':*')
    ) {
      return next();
    }

    return next(
      ApiError.forbidden(
        `Access denied. Missing required permission: '${permission}'`
      )
    );
  };
};

/**
 * Enforce that a non-owner STAFF user holds at least one of the listed permissions.
 * Owners (SUPER_ADMIN, MANUFACTURER, COMPANY_ADMIN, DISTRIBUTOR, DEALER) retain full tenant access.
 */
export const requireAnyPermission = (...permissions) => {
  const allowed = permissions.filter((p) => typeof p === 'string' && p.trim().length > 0);
  return (req, res, next) => {
    if (!req.user) {
      return next(ApiError.unauthorized('Authentication required'));
    }

    const OWNER_ROLES = [
      USER_ROLES.SUPER_ADMIN,
      USER_ROLES.MANUFACTURER,
      USER_ROLES.COMPANY_ADMIN,
      USER_ROLES.DISTRIBUTOR,
      USER_ROLES.DEALER
    ];

    if (OWNER_ROLES.includes(req.user.role)) {
      return next();
    }

    if (allowed.length === 0) {
      return next(ApiError.forbidden('Access denied. Permission configuration invalid.'));
    }

    const userPerms = Array.isArray(req.user.permissions) ? req.user.permissions : [];

    const hasMatch =
      userPerms.includes('*:*') ||
      allowed.some(
        (perm) =>
          userPerms.includes(perm) ||
          userPerms.includes(`${perm.split(':')[0]}:*`)
      );

    if (hasMatch) {
      return next();
    }

    return next(
      ApiError.forbidden(
        `Access denied. Missing required permission (one of: ${allowed.map((p) => `'${p}'`).join(', ')})`
      )
    );
  };
};
