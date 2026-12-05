import { Router } from 'express';
import {
  getGodowns,
  createGodown,
  getGodownStock,
  getStockTransfers,
  createStockTransfer,
  receiveStockTransfer,
  getStockValuation
} from '../controllers/godownController.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../constants/roles.js';

const router = Router();

router.use(verifyAuth);
router.use(resolveSellerContext);

// Godowns
router.get('/', getGodowns);
router.post('/', requirePermission(PERMISSIONS.INVENTORY_MANAGE), createGodown);
router.get('/valuation', getStockValuation);
router.get('/:id/stock', getGodownStock);

// Transfers
router.get('/transfers/list', getStockTransfers);
router.post('/transfers', requirePermission(PERMISSIONS.INVENTORY_MANAGE), createStockTransfer);
router.post('/transfers/:id/receive', requirePermission(PERMISSIONS.INVENTORY_MANAGE), receiveStockTransfer);

export default router;
