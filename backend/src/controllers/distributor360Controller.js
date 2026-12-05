import { ApiResponse } from '../utils/apiResponse.js';
import {
  getDistributor360List,
  getDistributor360Summary,
  getDistributor360Products,
  getDistributor360Ledger,
  streamDistributorInvoicePdf
} from '../services/distributor360Service.js';

/**
 * GET /api/v1/distributor-360/list
 * Returns list of active Distributors linked with Company and their quick summary metrics.
 */
export async function getDistributors(req, res, next) {
  try {
    const result = await getDistributor360List(req.sellerId, req.query);
    return ApiResponse.success(res, result, 'Active distributors retrieved successfully');
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/distributor-360/:partyId/summary
 * Returns consolidated 360° overview including profile, orders, dispatches, invoices, payments, and balances.
 */
export async function getDistributorSummary(req, res, next) {
  try {
    const result = await getDistributor360Summary(req.sellerId, req.params.partyId, req.query);
    return ApiResponse.success(res, result, 'Distributor 360 summary retrieved successfully');
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/distributor-360/:partyId/products
 * Returns aggregated Product, Shade, and Pack Size-wise purchase history.
 */
export async function getDistributorProducts(req, res, next) {
  try {
    const result = await getDistributor360Products(req.sellerId, req.params.partyId, req.query);
    return ApiResponse.success(res, result, 'Distributor product purchase history retrieved successfully');
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/distributor-360/:partyId/ledger
 * Returns chronological ledger statement with opening balance, period entries, and running totals.
 */
export async function getDistributorLedger(req, res, next) {
  try {
    const result = await getDistributor360Ledger(req.sellerId, req.params.partyId, req.query);
    return ApiResponse.success(res, result, 'Distributor ledger statement retrieved successfully');
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/distributor-360/:partyId/invoices/:invoiceId/pdf
 * Streams GST Tax Invoice PDF.
 */
export async function getDistributorInvoicePdf(req, res, next) {
  try {
    await streamDistributorInvoicePdf(req.sellerId, req.params.partyId, req.params.invoiceId, res);
  } catch (error) {
    next(error);
  }
}
