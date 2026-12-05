import { Router } from 'express';
import {
  getInventoryBatches,
  adjustStock,
  createInventoryBatch,
  getStockMovements,
  getStockMovementById,
  rejectStockMovementMutation
} from '../controllers/inventoryController.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../constants/roles.js';

const router = Router();

router.use(verifyAuth);
router.use(resolveSellerContext);

router.get('/', requirePermission(PERMISSIONS.INVENTORY_VIEW), getInventoryBatches);
router.post('/', requirePermission(PERMISSIONS.INVENTORY_MANAGE), createInventoryBatch);
router.post('/adjust', requirePermission(PERMISSIONS.INVENTORY_MANAGE), adjustStock);

// Immutable Stock Movement History APIs
router.get('/movements', requirePermission(PERMISSIONS.INVENTORY_VIEW), getStockMovements);
router.get('/movements/:id', requirePermission(PERMISSIONS.INVENTORY_VIEW), getStockMovementById);
router.put(
  '/movements/:id',
  requirePermission(PERMISSIONS.INVENTORY_MANAGE),
  rejectStockMovementMutation
);
router.patch(
  '/movements/:id',
  requirePermission(PERMISSIONS.INVENTORY_MANAGE),
  rejectStockMovementMutation
);
router.delete(
  '/movements/:id',
  requirePermission(PERMISSIONS.INVENTORY_MANAGE),
  rejectStockMovementMutation
);

export default router;
