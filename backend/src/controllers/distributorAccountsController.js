import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { COMPANY_ADMIN_ROLES } from '../constants/roles.js';
import {
  getDistributorAccountsOverview,
  getDistributorAging,
  updateDistributorCreditTerms,
  checkDistributorCreditPolicy,
  recordDistributorPayment,
  cancelDistributorPayment,
  getDistributorPaymentForPdf
} from '../services/distributorAccountsService.js';
import { streamPaymentReceiptPdf } from '../services/pdfPaymentService.js';

/**
 * GET /api/v1/distributor-accounts/overview
 * Company-wide distributor receivables, overdue metrics, and aging buckets.
 * Scoped strictly to authenticated Company sellerId.
 */
export const getOverview = async (req, res, next) => {
  try {
    const asOfDate = req.query.asOfDate ? new Date(req.query.asOfDate) : new Date();
    if (req.query.asOfDate && isNaN(asOfDate.getTime())) {
      throw ApiError.badRequest('Invalid asOfDate format. Use ISO date string or YYYY-MM-DD.');
    }

    const overview = await getDistributorAccountsOverview(req.sellerId, asOfDate);
    return ApiResponse.success(res, overview, 'Distributor accounts overview retrieved successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/distributor-accounts/:partyId/aging
 * Distributor profile, credit terms, aging summary, and open invoice list.
 * Scoped strictly to authenticated Company sellerId and partyType DISTRIBUTOR.
 */
export const getAging = async (req, res, next) => {
  try {
    const { partyId } = req.params;
    const asOfDate = req.query.asOfDate ? new Date(req.query.asOfDate) : new Date();
    if (req.query.asOfDate && isNaN(asOfDate.getTime())) {
      throw ApiError.badRequest('Invalid asOfDate format. Use ISO date string or YYYY-MM-DD.');
    }

    const data = await getDistributorAging(req.sellerId, partyId, asOfDate);
    return ApiResponse.success(res, data, 'Distributor receivables aging retrieved successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/v1/distributor-accounts/:partyId/credit-terms
 * Modifies credit limit, credit period days, and credit status.
 * Requires mandatory reason.
 * Restricted exclusively to Company Admins (rejects staff).
 */
export const updateCreditTerms = async (req, res, next) => {
  try {
    const { partyId } = req.params;

    // Enforce Company Admin authorization (staff users strictly denied)
    if (!COMPANY_ADMIN_ROLES.includes(req.user?.role)) {
      throw ApiError.forbidden(
        'Access denied. Only Company Administrators can modify Distributor credit terms. Staff access denied.'
      );
    }

    const result = await updateDistributorCreditTerms({
      companySellerId: req.sellerId,
      partyId,
      user: req.user,
      payload: req.body,
      ipAddress: req.ip
    });

    return ApiResponse.success(res, result, 'Distributor credit terms updated successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/distributor-accounts/:partyId/check-credit
 * Advisory endpoint to validate credit policy for a prospective transaction.
 */
export const checkCredit = async (req, res, next) => {
  try {
    const { partyId } = req.params;
    const additionalAmount = Number(req.body.additionalAmount) || 0;

    const result = await checkDistributorCreditPolicy({
      companySellerId: req.sellerId,
      partyId,
      additionalAmount
    });

    return ApiResponse.success(res, result, 'Credit policy check completed');
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/distributor-accounts/:partyId/payments
 * Collects a payment receipt from Distributor with multi-invoice allocation (MANUAL or FIFO)
 * and unallocated on-account advance handling.
 */
export const collectPayment = async (req, res, next) => {
  try {
    const { partyId } = req.params;

    const result = await recordDistributorPayment({
      companySellerId: req.sellerId,
      partyId,
      user: req.user,
      payload: req.body,
      ipAddress: req.ip
    });

    return ApiResponse.created(
      res,
      result,
      `Payment receipt voucher ${result.payment.voucherNumber} recorded successfully`
    );
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/distributor-accounts/:partyId/payments/:paymentId/cancel
 * Reverses a previously recorded payment receipt.
 * Restores invoice balances, restores Party outstandingBalance, and posts a reversal voucher.
 * Restricted to Company Admins.
 */
export const cancelPayment = async (req, res, next) => {
  try {
    const { partyId, paymentId } = req.params;

    if (!COMPANY_ADMIN_ROLES.includes(req.user?.role)) {
      throw ApiError.forbidden(
        'Access denied. Only Company Administrators can cancel or reverse payment vouchers. Staff access denied.'
      );
    }

    const result = await cancelDistributorPayment({
      companySellerId: req.sellerId,
      partyId,
      paymentId,
      user: req.user,
      payload: req.body,
      ipAddress: req.ip
    });

    return ApiResponse.success(
      res,
      result,
      `Payment voucher ${result.payment.voucherNumber} cancelled and reversed successfully`
    );
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/distributor-accounts/:partyId/payments/:paymentId/pdf
 * Streams an official branded Nature Tree Paints Pvt. Ltd. payment collection receipt PDF.
 */
export const getPaymentPdf = async (req, res, next) => {
  try {
    const { partyId, paymentId } = req.params;

    const { payment, party, seller } = await getDistributorPaymentForPdf({
      companySellerId: req.sellerId,
      partyId,
      paymentId
    });

    const safeNumber = payment.voucherNumber.replace(/[\/\\]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename=Receipt-${safeNumber}.pdf`);

    streamPaymentReceiptPdf(payment, party, seller, res);
  } catch (error) {
    next(error);
  }
};
