import { Router } from 'express';
import {
  getBranches,
  createBranch,
  getBranchById,
  updateBranch,
  toggleBranchStatus
} from '../controllers/branchController.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../constants/roles.js';

const router = Router();

router.use(verifyAuth);
router.use(resolveSellerContext);

router.get('/', getBranches);
router.post('/', requirePermission(PERMISSIONS.SETTINGS_MANAGE), createBranch);
router.get('/:id', getBranchById);
router.put('/:id', requirePermission(PERMISSIONS.SETTINGS_MANAGE), updateBranch);
router.patch('/:id/toggle-status', requirePermission(PERMISSIONS.SETTINGS_MANAGE), toggleBranchStatus);

export default router;
