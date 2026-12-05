import { Router } from 'express';
import {
  getAccountGroups,
  createAccountGroup,
  getAccountLedgers,
  createAccountLedger,
  getVouchers,
  getVoucherById,
  createVoucher,
  getTrialBalance,
  getProfitAndLoss,
  getBalanceSheet,
  getDayBook
} from '../controllers/accountingController.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';
import { requirePermission, requireAnyPermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../constants/roles.js';

const router = Router();

router.use(verifyAuth);
router.use(resolveSellerContext);

// Chart of Accounts
router.get(
  ['/groups', '/chart-of-accounts'],
  requirePermission(PERMISSIONS.ACCOUNTING_VIEW),
  getAccountGroups
);
router.post(
  '/groups',
  requireAnyPermission(PERMISSIONS.ACCOUNTING_MANAGE, PERMISSIONS.SETTINGS_MANAGE),
  createAccountGroup
);
router.get('/ledgers', requirePermission(PERMISSIONS.ACCOUNTING_VIEW), getAccountLedgers);
router.post(
  '/ledgers',
  requireAnyPermission(PERMISSIONS.ACCOUNTING_MANAGE, PERMISSIONS.SETTINGS_MANAGE),
  createAccountLedger
);

// Vouchers
router.get('/vouchers', requirePermission(PERMISSIONS.ACCOUNTING_VIEW), getVouchers);
router.post(
  '/vouchers',
  requireAnyPermission(PERMISSIONS.ACCOUNTING_MANAGE, PERMISSIONS.ACCOUNTING_CREATE),
  createVoucher
);
router.get('/vouchers/:id', requirePermission(PERMISSIONS.ACCOUNTING_VIEW), getVoucherById);

// Financial Statements & Reports
router.get(
  ['/reports/trial-balance', '/trial-balance'],
  requirePermission(PERMISSIONS.ACCOUNTING_VIEW),
  getTrialBalance
);
router.get(
  ['/reports/profit-loss', '/profit-loss'],
  requirePermission(PERMISSIONS.ACCOUNTING_VIEW),
  getProfitAndLoss
);
router.get(
  ['/reports/balance-sheet', '/balance-sheet'],
  requirePermission(PERMISSIONS.ACCOUNTING_VIEW),
  getBalanceSheet
);
router.get(
  ['/reports/day-book', '/day-book'],
  requirePermission(PERMISSIONS.ACCOUNTING_VIEW),
  getDayBook
);

export default router;
