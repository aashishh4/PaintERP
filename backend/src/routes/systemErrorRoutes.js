import { Router } from 'express';
import {
  reportClientError,
  getErrorMetrics,
  getErrorLogs,
  getErrorLogById,
  updateErrorResolution,
  getMyHealthAndDiagnostics,
} from '../controllers/systemErrorController.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';
import { requireRole } from '../middleware/rbacMiddleware.js';
import { USER_ROLES } from '../constants/roles.js';

const router = Router();

// Ingestion endpoint (public or with optional auth token)
router.post('/', (req, res, next) => {
  // If authorization header is provided, try verifying auth
  if (req.headers.authorization) {
    return verifyAuth(req, res, (err) => {
      // If auth fails on error report, continue anyway without blocking error logging
      return reportClientError(req, res, next);
    });
  }
  return reportClientError(req, res, next);
});

// Authenticated Seller tenant diagnostics (strictly isolated to their own errors)
router.get(
  '/my-health',
  verifyAuth,
  resolveSellerContext,
  getMyHealthAndDiagnostics
);

// Admin Monitoring & Error Management
router.get(
  '/metrics',
  verifyAuth,
  requireRole(USER_ROLES.SUPER_ADMIN, USER_ROLES.MANUFACTURER),
  getErrorMetrics
);

router.get(
  '/',
  verifyAuth,
  requireRole(USER_ROLES.SUPER_ADMIN, USER_ROLES.MANUFACTURER),
  getErrorLogs
);

router.get(
  '/:id',
  verifyAuth,
  requireRole(USER_ROLES.SUPER_ADMIN, USER_ROLES.MANUFACTURER),
  getErrorLogById
);

router.patch(
  '/:id',
  verifyAuth,
  requireRole(USER_ROLES.SUPER_ADMIN, USER_ROLES.MANUFACTURER),
  updateErrorResolution
);

export default router;
