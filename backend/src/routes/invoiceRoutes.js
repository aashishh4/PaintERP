import { Router } from 'express';
import {
  getInvoices,
  getInvoiceById,
  createInvoice,
  cancelInvoice,
  downloadInvoicePdf
} from '../controllers/invoiceController.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../constants/roles.js';

const router = Router();

router.use(verifyAuth);
router.use(resolveSellerContext);

router.get('/', requirePermission(PERMISSIONS.BILLING_VIEW), getInvoices);
router.post('/', requirePermission(PERMISSIONS.BILLING_CREATE), createInvoice);
router.get('/:id/pdf', requirePermission(PERMISSIONS.BILLING_VIEW), downloadInvoicePdf);
router.get('/:id', requirePermission(PERMISSIONS.BILLING_VIEW), getInvoiceById);
router.post('/:id/cancel', requirePermission(PERMISSIONS.BILLING_CANCEL), cancelInvoice);

export default router;
