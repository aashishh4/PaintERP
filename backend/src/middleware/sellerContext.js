import { ApiError } from '../utils/apiError.js';
import { Seller } from '../models/Seller.js';
import { USER_ROLES } from '../constants/roles.js';

export const resolveSellerContext = async (req, res, next) => {
  try {
    if (!req.user) {
      throw ApiError.unauthorized('Authentication required to resolve seller context');
    }

    let targetSellerId = req.user.sellerId;

    // Super Admin can optionally target a specific seller via header for support/inspection
    if (req.user.role === USER_ROLES.SUPER_ADMIN) {
      const headerSellerId = req.headers['x-seller-id'];
      if (headerSellerId) {
        targetSellerId = headerSellerId;
      }
    }

    if (!targetSellerId) {
      if (req.user.role === USER_ROLES.SUPER_ADMIN) {
        // Super Admin operating globally
        req.sellerId = null;
        req.seller = null;
        req.scopeSeller = (query = {}) => query;
        return next();
      }
      throw ApiError.forbidden('No seller account associated with this user');
    }

    const seller = await Seller.findById(targetSellerId);
    if (!seller) {
      throw ApiError.notFound('Seller business organization not found');
    }

    if (seller.status !== 'ACTIVE') {
      throw ApiError.forbidden(`Seller account is currently ${seller.status.toLowerCase()}. Access restricted.`);
    }

    // Bind seller context to request object
    req.sellerId = seller._id;
    req.seller = seller;

    // Tenant isolation query scoping helper
    req.scopeSeller = (query = {}) => ({
      ...query,
      sellerId: req.sellerId
    });

    next();
  } catch (error) {
    next(error);
  }
};
