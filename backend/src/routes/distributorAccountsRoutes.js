import { Router } from 'express';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';
import { requireCompanyAdmin } from '../middleware/rbacMiddleware.js';
import {
  getOverview,
  getAging,
  updateCreditTerms,
  checkCredit,
  collectPayment,
  getPaymentPdf,
  cancelPayment
} from '../controllers/distributorAccountsController.js';

const router = Router();

// Strict Company Admin & Company Staff access only
// Strictly resolves tenant context from authenticated JWT (never accepts arbitrary sellerId)
router.use(verifyAuth);
router.use(resolveSellerContext);
router.use(requireCompanyAdmin);

/**
 * GET /api/v1/distributor-accounts/overview
 * Total distributor receivables, overdue metrics, and aging buckets.
 */
router.get('/overview', getOverview);

/**
 * GET /api/v1/distributor-accounts/:partyId/aging
 * Distributor profile, credit terms, aging summary, and open invoice list.
 */
router.get('/:partyId/aging', getAging);

/**
 * PUT /api/v1/distributor-accounts/:partyId/credit-terms
 * Modifies credit limit, credit period days, and credit status.
 * Restricted to Company Admins (rejects staff).
 */
router.put('/:partyId/credit-terms', updateCreditTerms);

/**
 * POST /api/v1/distributor-accounts/:partyId/check-credit
 * Advisory validation of credit policy for an additional order/invoice amount.
 */
router.post('/:partyId/check-credit', checkCredit);

/**
 * POST /api/v1/distributor-accounts/:partyId/payments
 * Collects a payment receipt from Distributor with multi-invoice allocation (MANUAL or FIFO)
 * and unallocated on-account advance handling.
 */
router.post('/:partyId/payments', collectPayment);

/**
 * GET /api/v1/distributor-accounts/:partyId/payments/:paymentId/pdf
 * Streams an official branded Nature Tree Paints payment collection receipt PDF.
 */
router.get('/:partyId/payments/:paymentId/pdf', getPaymentPdf);

/**
 * POST /api/v1/distributor-accounts/:partyId/payments/:paymentId/cancel
 * Reverses a previously recorded payment receipt.
 * Restores invoice balances, restores Party outstandingBalance, and posts a reversal voucher.
 * Restricted to Company Admins.
 */
router.post('/:partyId/payments/:paymentId/cancel', cancelPayment);

export default router;
