import { Router } from 'express';
import { getAuditLogs } from '../controllers/auditLogController.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../constants/roles.js';

const router = Router();

router.use(verifyAuth);
router.use(resolveSellerContext);

router.get('/', requirePermission(PERMISSIONS.SETTINGS_MANAGE), getAuditLogs);

export default router;
