import { Router } from 'express';
import {
  getCompanyDetails,
  updateCompanySettings,
  addFinancialYear,
  setActiveFinancialYear
} from '../controllers/companySettingsController.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';
import { requireCompanyAdmin, requirePermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../constants/roles.js';

const router = Router();

router.use(verifyAuth);
router.use(resolveSellerContext);
router.use(requireCompanyAdmin);

router.get('/details', getCompanyDetails);
router.put('/settings', requirePermission(PERMISSIONS.SETTINGS_MANAGE), updateCompanySettings);
router.post('/financial-years', requirePermission(PERMISSIONS.SETTINGS_MANAGE), addFinancialYear);
router.put('/financial-years/active', requirePermission(PERMISSIONS.SETTINGS_MANAGE), setActiveFinancialYear);

export default router;
