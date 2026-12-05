import { Router } from 'express';
import {
  getExpenseCategories,
  getExpenses,
  getExpenseById,
  createExpense,
  updateExpense,
  reverseExpense,
  downloadExpenseAttachment
} from '../controllers/expenseController.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { expenseAttachmentUpload } from '../middleware/expenseAttachmentUpload.js';
import { PERMISSIONS } from '../constants/roles.js';

const router = Router();

router.use(verifyAuth);
router.use(resolveSellerContext);

router.get('/categories', requirePermission(PERMISSIONS.EXPENSES_VIEW), getExpenseCategories);
router.get('/', requirePermission(PERMISSIONS.EXPENSES_VIEW), getExpenses);
router.get('/:id', requirePermission(PERMISSIONS.EXPENSES_VIEW), getExpenseById);
router.get('/:id/attachment', requirePermission(PERMISSIONS.EXPENSES_VIEW), downloadExpenseAttachment);

router.post(
  '/',
  requirePermission(PERMISSIONS.EXPENSES_CREATE),
  expenseAttachmentUpload,
  createExpense
);

router.put('/:id', requirePermission(PERMISSIONS.EXPENSES_MANAGE), updateExpense);
router.post('/:id/reverse', requirePermission(PERMISSIONS.EXPENSES_MANAGE), reverseExpense);

export default router;
