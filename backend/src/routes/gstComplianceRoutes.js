import { Router } from 'express';
import {
  authorizeGstFiling,
  createGstChallan,
  exportGstr1Json,
  generateEwayBillJson,
  getAdminGstMonitoringOverview,
  getGspHealthStatus,
  getGstr1Data,
  getGstr3bData,
  getGstReturnById,
  getTenantGstRegistration,
  initiateGstChallanPayment,
  listGstAuditLogs,
  listGstChallans,
  listGstFilings,
  listGstReturns,
  prepareGstReturnDraft,
  reconcileGstChallan,
  reconcileGstFiling,
  requestGstFilingOtp,
  reviewGstReturnById,
  submitGstFiling,
  validateGstr1Return,
  validateGstr3bReturn,
  validateGstReturnById
} from '../controllers/gstComplianceController.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';
import { requireAnyPermission, requireCompanyAdmin } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../constants/roles.js';

const router = Router();

router.use(verifyAuth);

// Company Admin read-only partner monitoring (before seller-scoped middleware)
router.get('/admin/overview', requireCompanyAdmin, getAdminGstMonitoringOverview);

router.use(resolveSellerContext);

// Phase 2A — GSTR-1, GSTR-3B & E-Way Bill
router.get(
  '/gstr-1',
  requireAnyPermission(PERMISSIONS.GST_VIEW, PERMISSIONS.ACCOUNTING_VIEW),
  getGstr1Data
);
router.post(
  '/gstr-1/validate',
  requireAnyPermission(PERMISSIONS.GST_PREPARE, PERMISSIONS.GST_VIEW, PERMISSIONS.ACCOUNTING_MANAGE),
  validateGstr1Return
);
router.get(
  '/gstr-1/export-json',
  requireAnyPermission(PERMISSIONS.GST_EXPORT, PERMISSIONS.ACCOUNTING_EXPORT, PERMISSIONS.REPORTS_EXPORT),
  exportGstr1Json
);
router.get(
  '/gstr-3b',
  requireAnyPermission(PERMISSIONS.GST_VIEW, PERMISSIONS.ACCOUNTING_VIEW),
  getGstr3bData
);
router.post(
  '/gstr-3b/validate',
  requireAnyPermission(PERMISSIONS.GST_PREPARE, PERMISSIONS.GST_VIEW, PERMISSIONS.ACCOUNTING_MANAGE),
  validateGstr3bReturn
);
router.post(
  '/eway-bill/json',
  requireAnyPermission(PERMISSIONS.GST_PREPARE, PERMISSIONS.BILLING_CREATE, PERMISSIONS.ACCOUNTING_MANAGE),
  generateEwayBillJson
);

// Phase 2B — Return Workflow (Mock GSP Mode)
router.get(
  '/returns',
  requireAnyPermission(PERMISSIONS.GST_VIEW, PERMISSIONS.ACCOUNTING_VIEW),
  listGstReturns
);
router.get(
  '/returns/:id',
  requireAnyPermission(PERMISSIONS.GST_VIEW, PERMISSIONS.ACCOUNTING_VIEW),
  getGstReturnById
);
router.post(
  '/returns/draft',
  requireAnyPermission(PERMISSIONS.GST_PREPARE, PERMISSIONS.ACCOUNTING_MANAGE),
  prepareGstReturnDraft
);
router.post(
  '/returns/:id/validate',
  requireAnyPermission(PERMISSIONS.GST_PREPARE, PERMISSIONS.ACCOUNTING_MANAGE),
  validateGstReturnById
);
router.post(
  '/returns/:id/review',
  requireAnyPermission(PERMISSIONS.GST_PREPARE, PERMISSIONS.ACCOUNTING_MANAGE),
  reviewGstReturnById
);
router.post(
  '/returns/:id/request-otp',
  requireAnyPermission(PERMISSIONS.GST_FILE),
  requestGstFilingOtp
);
router.post(
  '/returns/:id/authorize',
  requireAnyPermission(PERMISSIONS.GST_FILE),
  authorizeGstFiling
);
router.post(
  '/returns/:id/submit',
  requireAnyPermission(PERMISSIONS.GST_FILE),
  submitGstFiling
);

router.get(
  '/filings',
  requireAnyPermission(PERMISSIONS.GST_VIEW, PERMISSIONS.ACCOUNTING_VIEW),
  listGstFilings
);
router.post(
  '/filings/:id/reconcile',
  requireAnyPermission(PERMISSIONS.GST_FILE),
  reconcileGstFiling
);

// Phase 2B — Mock PMT-06 Challan & CPIN/CIN Tracking
router.get(
  '/challans',
  requireAnyPermission(PERMISSIONS.GST_VIEW, PERMISSIONS.GST_PAY, PERMISSIONS.ACCOUNTING_VIEW),
  listGstChallans
);
router.post(
  '/challans',
  requireAnyPermission(PERMISSIONS.GST_PAY),
  createGstChallan
);
router.post(
  '/challans/:id/pay',
  requireAnyPermission(PERMISSIONS.GST_PAY),
  initiateGstChallanPayment
);
router.post(
  '/challans/:id/reconcile',
  requireAnyPermission(PERMISSIONS.GST_PAY, PERMISSIONS.GST_VIEW),
  reconcileGstChallan
);

// Audit Logs & GSP Health
router.get(
  '/audit-logs',
  requireAnyPermission(PERMISSIONS.GST_VIEW, PERMISSIONS.AUDIT_VIEW, PERMISSIONS.ACCOUNTING_VIEW),
  listGstAuditLogs
);
router.get(
  '/gsp/health',
  requireAnyPermission(PERMISSIONS.GST_VIEW, PERMISSIONS.INTEGRATIONS_VIEW),
  getGspHealthStatus
);
router.get(
  '/registration',
  requireAnyPermission(PERMISSIONS.GST_VIEW, PERMISSIONS.ACCOUNTING_VIEW),
  getTenantGstRegistration
);

export default router;
