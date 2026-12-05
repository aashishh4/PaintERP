import { Router } from 'express';
import {
  getParties,
  getPartyById,
  createParty,
  updateParty
} from '../controllers/partyController.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../constants/roles.js';

const router = Router();

router.use(verifyAuth);
router.use(resolveSellerContext);

router.get('/', requirePermission(PERMISSIONS.PARTY_VIEW), getParties);
router.post('/', requirePermission(PERMISSIONS.PARTY_MANAGE), createParty);
router.get('/:id', requirePermission(PERMISSIONS.PARTY_VIEW), getPartyById);
router.put('/:id', requirePermission(PERMISSIONS.PARTY_MANAGE), updateParty);

export default router;
