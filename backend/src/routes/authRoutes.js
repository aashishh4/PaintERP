import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  registerSeller,
  login,
  loginWithGoogleMall,
  getCurrentUser,
  createStaff,
  getStaffMembers,
  updateSellerProfile,
  forgotPassword,
  resetPassword,
  setupPassword,
  changePassword,
  forceChangePassword
} from '../controllers/authController.js';
import * as registrationRequestController from '../controllers/registrationRequestController.js';
import { registrationDocumentUpload } from '../middleware/registrationDocumentUpload.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';
import { requireRole, requireCompanyAdmin } from '../middleware/rbacMiddleware.js';
import { USER_ROLES } from '../constants/roles.js';

const router = Router();

// Public routes
router.post('/register-seller', registerSeller);
router.get(
  '/registration-policy',
  registrationRequestController.getRegistrationPolicy
);
router.patch(
  '/registration-policy',
  verifyAuth,
  requireCompanyAdmin,
  registrationRequestController.updateRegistrationPolicy
);
router.post(
  '/registration-requests',
  registrationDocumentUpload,
  registrationRequestController.createRegistrationRequest
);
router.get(
  '/registration-requests/:id/documents/:documentType',
  verifyAuth,
  requireCompanyAdmin,
  registrationRequestController.getRegistrationDocument
);
router.get(
  '/registration-requests/status',
  registrationRequestController.checkRegistrationStatus
);
router.post(
  '/registration-requests/status-check',
  registrationRequestController.checkRegistrationStatus
);
const googleMallSsoLimiter = rateLimit({
  windowMs: Math.max(1000, Number(process.env.GOOGLE_SSO_RATE_WINDOW_MS) || 15 * 60 * 1000),
  max: Math.max(1, Number(process.env.GOOGLE_SSO_RATE_MAX) || 30),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many authentication attempts. Please try again later.'
  }
});

router.post('/login', login);
router.post('/google-mall', googleMallSsoLimiter, loginWithGoogleMall);
router.post('/forgot-password', forgotPassword);
router.post('/reset-password', resetPassword);
router.post('/setup-password', setupPassword);

// Company Admin Registration Approval Management (Protected - Web Admin Only)
router.get(
  '/registration-requests',
  verifyAuth,
  requireCompanyAdmin,
  registrationRequestController.getRegistrationRequests
);
router.get(
  '/registration-requests/counts',
  verifyAuth,
  requireCompanyAdmin,
  registrationRequestController.getRegistrationCounts
);
router.get(
  '/registration-requests/distributors/active',
  verifyAuth,
  requireCompanyAdmin,
  registrationRequestController.getActiveDistributors
);
router.get(
  '/registration-requests/:id',
  verifyAuth,
  requireCompanyAdmin,
  registrationRequestController.getRegistrationRequestById
);
router.post(
  '/registration-requests/:id/approve',
  verifyAuth,
  requireCompanyAdmin,
  registrationRequestController.approveRegistrationRequest
);
router.post(
  '/registration-requests/:id/reject',
  verifyAuth,
  requireCompanyAdmin,
  registrationRequestController.rejectRegistrationRequest
);
router.patch(
  '/registration-requests/:id/status',
  verifyAuth,
  requireCompanyAdmin,
  registrationRequestController.updateAccountStatus
);
router.post(
  '/registration-requests/:id/send-setup-link',
  verifyAuth,
  requireCompanyAdmin,
  registrationRequestController.sendPasswordSetupLink
);
router.post(
  '/registration-requests/:id/reset-password',
  verifyAuth,
  requireCompanyAdmin,
  registrationRequestController.resetUserPasswordByAdmin
);
router.post(
  '/registration-requests/:id/generate-temp-password',
  verifyAuth,
  requireCompanyAdmin,
  registrationRequestController.generateTemporaryPassword
);
router.post(
  '/users/:userId/generate-temp-password',
  verifyAuth,
  requireCompanyAdmin,
  registrationRequestController.generateTemporaryPasswordForUser
);
router.patch(
  '/registration-requests/:id/email',
  verifyAuth,
  requireCompanyAdmin,
  registrationRequestController.updateApplicantEmail
);

// Authenticated Seller Tenant routes
router.use(verifyAuth);
router.use(resolveSellerContext);

router.get('/me', getCurrentUser);
router.post('/force-change-password', forceChangePassword);
router.get(
  '/staff',
  requireRole(USER_ROLES.MANUFACTURER, USER_ROLES.DISTRIBUTOR, USER_ROLES.DEALER),
  getStaffMembers
);
router.post(
  '/staff',
  requireRole(USER_ROLES.MANUFACTURER, USER_ROLES.DISTRIBUTOR, USER_ROLES.DEALER),
  createStaff
);
router.put(
  '/seller-profile',
  requireRole(USER_ROLES.MANUFACTURER, USER_ROLES.DISTRIBUTOR, USER_ROLES.DEALER),
  updateSellerProfile
);
router.post('/change-password', changePassword);

export default router;
