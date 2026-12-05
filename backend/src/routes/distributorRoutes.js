import { Router } from 'express';
import { Seller } from '../models/Seller.js';
import { SELLER_TYPES } from '../constants/roles.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';
import { requireDistributor, verifyAssignedDealer } from '../middleware/rbacMiddleware.js';

const router = Router();

// Strictly authenticated Distributor-only dealer network routes.
// Always uses req.sellerId resolved from the authenticated JWT; ignores any frontend sellerId.
router.use(verifyAuth);
router.use(resolveSellerContext);
router.use(requireDistributor);

/**
 * GET /api/v1/distributor/dealers
 * Lists only active Dealers explicitly assigned to the authenticated Distributor via parentDistributorId.
 */
router.get('/dealers', async (req, res, next) => {
  try {
    const dealers = await Seller.find({
      sellerType: SELLER_TYPES.DEALER,
      parentDistributorId: req.sellerId,
      status: 'ACTIVE',
    })
      .select(
        'businessName tradeName sellerType gstin stateCode stateName address contact status parentDistributorId createdAt',
      )
      .sort({ businessName: 1 })
      .lean();

    return ApiResponse.success(
      res,
      dealers,
      'Assigned distributor dealer network retrieved successfully',
    );
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/v1/distributor/dealers/:dealerId
 * Retrieves a single Dealer ONLY if assigned to the authenticated Distributor (parentDistributorId === req.sellerId).
 */
router.get('/dealers/:dealerId', verifyAssignedDealer('dealerId'), (req, res) => {
  return ApiResponse.success(
    res,
    req.assignedDealer,
    'Assigned dealer profile retrieved successfully',
  );
});

export default router;
