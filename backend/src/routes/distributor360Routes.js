import { Router } from 'express';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';
import { requireCompanyAdmin } from '../middleware/rbacMiddleware.js';
import {
  getDistributors,
  getDistributorSummary,
  getDistributorProducts,
  getDistributorLedger,
  getDistributorInvoicePdf
} from '../controllers/distributor360Controller.js';

const router = Router();

// Strict Company Admin & Company Staff access only
// Strictly resolves tenant context from authenticated JWT (never accepts arbitrary sellerId)
router.use(verifyAuth);
router.use(resolveSellerContext);
router.use(requireCompanyAdmin);

/**
 * GET /api/v1/distributor-360/list
 * Lists active Distributors linked with Company and their summary metrics.
 */
router.get('/list', getDistributors);

/**
 * GET /api/v1/distributor-360/:partyId/summary
 * Consolidated 360° metrics: profile, orders, dispatches, invoices, payments, and outstanding.
 */
router.get('/:partyId/summary', getDistributorSummary);

/**
 * GET /api/v1/distributor-360/:partyId/products
 * Product, Shade and Pack Size-wise purchase history and volume aggregation.
 */
router.get('/:partyId/products', getDistributorProducts);

/**
 * GET /api/v1/distributor-360/:partyId/ledger
 * Chronological double-entry customer statement and running balance.
 */
router.get('/:partyId/ledger', getDistributorLedger);

/**
 * GET /api/v1/distributor-360/:partyId/invoices/:invoiceId/pdf
 * Streams GST tax invoice PDF.
 */
router.get('/:partyId/invoices/:invoiceId/pdf', getDistributorInvoicePdf);

export default router;
