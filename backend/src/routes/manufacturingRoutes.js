import { Router } from 'express';
import {
  getBoms,
  createBom,
  getProductionOrders,
  createProductionOrder,
  completeProductionOrder,
  calculateTintingFormula
} from '../controllers/manufacturingController.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';
import { requireCompanyAdmin, requirePermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../constants/roles.js';

const router = Router();

router.use(verifyAuth);
router.use(resolveSellerContext);
router.use(requireCompanyAdmin);

// BOM
router.get('/bom', getBoms);
router.post('/bom', requirePermission(PERMISSIONS.MANUFACTURING_MANAGE), createBom);

// Production Orders
router.get('/orders', getProductionOrders);
router.post('/orders', requirePermission(PERMISSIONS.MANUFACTURING_MANAGE), createProductionOrder);
router.post('/orders/:id/complete', requirePermission(PERMISSIONS.MANUFACTURING_MANAGE), completeProductionOrder);

// Tinting Calculator
router.post('/tinting/calculate', calculateTintingFormula);

export default router;
