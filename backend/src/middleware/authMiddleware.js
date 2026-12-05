import jwt from 'jsonwebtoken';
import { ApiError } from '../utils/apiError.js';
import { User } from '../models/User.js';
import { Seller } from '../models/Seller.js';
import { USER_ROLES } from '../constants/roles.js';
import { ENV } from '../config/env.js';

// Endpoints permitted while user.mustChangePassword === true
const PASSWORD_CHANGE_ALLOWED_PATHS = [
  '/api/v1/auth/me',
  '/api/v1/auth/force-change-password',
  '/api/v1/auth/change-password',
];

function isPasswordChangeAllowedRoute(req) {
  const fullPath = `${req.baseUrl || ''}${req.path || ''}`.replace(/\/+$/, '');
  return PASSWORD_CHANGE_ALLOWED_PATHS.includes(fullPath);
}

export const verifyAuth = async (req, res, next) => {
  try {
    let token = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.split(' ')[1];
    } else if (req.query && req.query.token) {
      token = req.query.token;
    }

    if (!token) {
      throw ApiError.unauthorized('Authorization token is required');
    }

    const decoded = jwt.verify(token, ENV.JWT_SECRET);

    const user = await User.findById(decoded.userId);
    if (!user) {
      throw ApiError.unauthorized('User associated with token no longer exists');
    }

    // Strictly enforce ACTIVE account status and isActive flag
    if (user.status === 'BLOCKED') {
      throw ApiError.forbidden('Your account has been blocked. Please contact your administrator.');
    }

    if (!user.isActive || user.status === 'DEACTIVATED' || (user.status && user.status !== 'ACTIVE')) {
      throw ApiError.forbidden('User account has been deactivated. Please contact your administrator.');
    }

    // Validate associated seller organization status for non-Super-Admin users
    if (user.sellerId && user.role !== USER_ROLES.SUPER_ADMIN) {
      const seller = await Seller.findById(user.sellerId).select('status sellerType');
      if (!seller) {
        throw ApiError.forbidden('Associated seller business organization not found.');
      }
      if (seller.status !== 'ACTIVE') {
        throw ApiError.forbidden(
          `Associated seller business organization is ${seller.status.toLowerCase()}. Access restricted.`,
        );
      }
    }

    // Temporary password & forced password change enforcement
    if (user.mustChangePassword === true) {
      if (
        user.isTemporaryPassword &&
        user.tempPasswordExpires &&
        user.tempPasswordExpires < new Date()
      ) {
        throw ApiError.unauthorized(
          'Temporary password has expired. Please ask your company administrator to generate a new temporary password.',
        );
      }

      if (!isPasswordChangeAllowedRoute(req)) {
        throw ApiError.forbidden(
          'Password change required. Please update your temporary password before accessing PaintERP.',
        );
      }
    }

    req.user = user;
    req.tokenPayload = decoded;
    next();
  } catch (error) {
    next(error);
  }
};
