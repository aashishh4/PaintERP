import { Router } from 'express';
import {
  getQuotations,
  createQuotation,
  convertQuotationToOrder,
  getSalesOrders,
  createSalesOrder,
  getSalesReturns,
  getEligibleSalesInvoices,
  getEligibleSalesInvoiceDetail,
  getSalesReturnById,
  createSalesReturn,
  acceptSalesReturnGoods,
  rejectSalesReturnMutation,
  reverseSalesReturn
} from '../controllers/salesPipelineController.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../constants/roles.js';

const router = Router();

router.use(verifyAuth);
router.use(resolveSellerContext);

// Quotations
router.get('/quotations', getQuotations);
router.post('/quotations', requirePermission(PERMISSIONS.BILLING_CREATE), createQuotation);
router.post(
  ['/quotations/:id/convert-to-order', '/quotations/:id/convert'],
  requirePermission(PERMISSIONS.BILLING_CREATE),
  convertQuotationToOrder
);

// Sales Orders
router.get('/orders', getSalesOrders);
router.post('/orders', requirePermission(PERMISSIONS.BILLING_CREATE), createSalesOrder);

// Sales Returns & Credit Notes
router.get('/returns', requirePermission(PERMISSIONS.BILLING_VIEW), getSalesReturns);
router.get(
  '/returns/eligible-invoices',
  requirePermission(PERMISSIONS.BILLING_VIEW),
  getEligibleSalesInvoices
);
router.get(
  '/returns/eligible-invoices/:invoiceId',
  requirePermission(PERMISSIONS.BILLING_VIEW),
  getEligibleSalesInvoiceDetail
);
router.get('/returns/:id', requirePermission(PERMISSIONS.BILLING_VIEW), getSalesReturnById);
router.post('/returns', requirePermission(PERMISSIONS.BILLING_CREATE), createSalesReturn);
router.post(
  '/returns/:id/accept-goods',
  requirePermission(PERMISSIONS.BILLING_CREATE),
  acceptSalesReturnGoods
);
router.put('/returns/:id', requirePermission(PERMISSIONS.BILLING_CANCEL), rejectSalesReturnMutation);
router.delete(
  '/returns/:id',
  requirePermission(PERMISSIONS.BILLING_CANCEL),
  rejectSalesReturnMutation
);
router.post(
  '/returns/:id/reverse',
  requirePermission(PERMISSIONS.BILLING_CANCEL),
  reverseSalesReturn
);

export default router;
