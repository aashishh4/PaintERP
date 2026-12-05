import { Router } from 'express';
import {
  getPurchases,
  getPurchaseById,
  createPurchase
} from '../controllers/purchaseController.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../constants/roles.js';

const router = Router();

router.use(verifyAuth);
router.use(resolveSellerContext);

router.get('/', requirePermission(PERMISSIONS.PURCHASE_VIEW), getPurchases);
router.post('/', requirePermission(PERMISSIONS.PURCHASE_MANAGE), createPurchase);
router.get('/:id', requirePermission(PERMISSIONS.PURCHASE_VIEW), getPurchaseById);

export default router;
