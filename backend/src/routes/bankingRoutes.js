import { Router } from 'express';
import {
  getBankAccounts,
  createBankAccount,
  getCheques,
  createCheque,
  updateChequeStatus,
  getBankReconciliation
} from '../controllers/bankingController.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../constants/roles.js';

const router = Router();

router.use(verifyAuth);
router.use(resolveSellerContext);

// Bank Accounts
router.get('/accounts', getBankAccounts);
router.post('/accounts', requirePermission(PERMISSIONS.PAYMENT_RECORD), createBankAccount);

// Cheques
router.get('/cheques', getCheques);
router.post('/cheques', requirePermission(PERMISSIONS.PAYMENT_RECORD), createCheque);
router.patch('/cheques/:id/status', requirePermission(PERMISSIONS.PAYMENT_RECORD), updateChequeStatus);

// BRS
router.get('/reconciliation/:bankAccountId', getBankReconciliation);

export default router;
