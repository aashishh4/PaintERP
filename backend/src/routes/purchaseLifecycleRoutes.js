import { Router } from 'express';
import {
  getPurchaseOrders,
  createPurchaseOrder,
  convertPoToPurchase,
  getPurchaseReturns,
  getEligiblePurchases,
  getEligiblePurchaseDetail,
  getPurchaseReturnById,
  createPurchaseReturn,
  rejectPurchaseReturnMutation,
  reversePurchaseReturn
} from '../controllers/purchaseLifecycleController.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../constants/roles.js';

const router = Router();

router.use(verifyAuth);
router.use(resolveSellerContext);

// Purchase Orders
router.get('/orders', requirePermission(PERMISSIONS.PURCHASE_VIEW), getPurchaseOrders);
router.post('/orders', requirePermission(PERMISSIONS.PURCHASE_MANAGE), createPurchaseOrder);
router.post('/orders/:id/convert', requirePermission(PERMISSIONS.PURCHASE_MANAGE), convertPoToPurchase);

// Purchase Returns / Debit Notes
router.get('/returns', requirePermission(PERMISSIONS.PURCHASE_VIEW), getPurchaseReturns);
router.get(
  '/returns/eligible-purchases',
  requirePermission(PERMISSIONS.PURCHASE_VIEW),
  getEligiblePurchases
);
router.get(
  '/returns/eligible-purchases/:purchaseId',
  requirePermission(PERMISSIONS.PURCHASE_VIEW),
  getEligiblePurchaseDetail
);
router.get('/returns/:id', requirePermission(PERMISSIONS.PURCHASE_VIEW), getPurchaseReturnById);
router.post('/returns', requirePermission(PERMISSIONS.PURCHASE_MANAGE), createPurchaseReturn);
router.put(
  '/returns/:id',
  requirePermission(PERMISSIONS.PURCHASE_MANAGE),
  rejectPurchaseReturnMutation
);
router.delete(
  '/returns/:id',
  requirePermission(PERMISSIONS.PURCHASE_MANAGE),
  rejectPurchaseReturnMutation
);
router.post(
  '/returns/:id/reverse',
  requirePermission(PERMISSIONS.PURCHASE_MANAGE),
  reversePurchaseReturn
);

export default router;
