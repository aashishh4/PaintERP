import { Router } from 'express';
import { getPayments, recordPayment } from '../controllers/paymentController.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';
import { requirePermission, requireAnyPermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../constants/roles.js';

const router = Router();

router.use(verifyAuth);
router.use(resolveSellerContext);

router.get(
  '/',
  requireAnyPermission(PERMISSIONS.PAYMENT_VIEW, PERMISSIONS.PAYMENT_RECORD),
  getPayments
);
router.post('/', requirePermission(PERMISSIONS.PAYMENT_RECORD), recordPayment);

export default router;
