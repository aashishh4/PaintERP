/**
 * Nature Tree Paints — Distributor Accounts Frontend API Service
 * Handles all HTTP communications with backend Distributor Accounts & Distributor 360 endpoints.
 * Uses the pre-configured Axios client (with automatic JWT injection) and dedicated authenticated PDF stream handlers.
 */

import api, { API_BASE_URL } from '../../../services/api.js';
import * as formatters from './distributorAccountsFormatters.js';
import * as validators from './distributorAccountsValidators.js';

/**
 * 1. Fetch Company-wide Distributor Receivables Overview & Aging Metrics.
 * Endpoint: GET /api/v1/distributor-accounts/overview
 *
 * @param {Object} [params={}]
 * @param {string|Date} [params.asOfDate] Optional reference date (defaults to today on backend)
 * @returns {Promise<Object>} Response data: { asOfDate, metrics, aging, topOutstandingDistributors }
 */
export async function getDistributorAccountsOverview(params = {}) {
  const queryParams = {};
  if (params.asOfDate) {
    queryParams.asOfDate =
      params.asOfDate instanceof Date ? params.asOfDate.toISOString() : String(params.asOfDate);
  }

  const response = await api.get('/distributor-accounts/overview', { params: queryParams });
  return response.data;
}

/**
 * 2. Fetch specific Distributor Aging Breakdown, Profile, and Open Invoices.
 * Endpoint: GET /api/v1/distributor-accounts/:partyId/aging
 *
 * @param {string} partyId Distributor Party ID
 * @param {Object} [params={}]
 * @param {string|Date} [params.asOfDate]
 * @returns {Promise<Object>} Response data: { asOfDate, distributor, aging, openInvoices, creditHistory }
 */
export async function getDistributorAging(partyId, params = {}) {
  if (!partyId) {
    throw new Error('Distributor partyId is required.');
  }

  const queryParams = {};
  if (params.asOfDate) {
    queryParams.asOfDate =
      params.asOfDate instanceof Date ? params.asOfDate.toISOString() : String(params.asOfDate);
  }

  const response = await api.get(`/distributor-accounts/${partyId}/aging`, { params: queryParams });
  return response.data;
}

/**
 * 3. Fetch Distributor Ledger Statement (double-entry audit trail).
 * Endpoint: GET /api/v1/distributor-360/:partyId/ledger
 *
 * @param {string} partyId Distributor Party ID
 * @param {Object} [params={}]
 * @param {string} [params.fromDate] Start date (YYYY-MM-DD)
 * @param {string} [params.toDate] End date (YYYY-MM-DD)
 * @returns {Promise<Object>} Response data: { party, summary, entries }
 */
export async function getDistributorLedger(partyId, params = {}) {
  if (!partyId) {
    throw new Error('Distributor partyId is required.');
  }

  const queryParams = {};
  if (params.fromDate) queryParams.fromDate = params.fromDate;
  if (params.toDate) queryParams.toDate = params.toDate;

  const response = await api.get(`/distributor-360/${partyId}/ledger`, { params: queryParams });
  return response.data;
}

/**
 * 4. Record a Multi-Invoice Payment Collection from Distributor.
 * Supports MANUAL allocation across open invoices or automated FIFO oldest-due settling.
 * Endpoint: POST /api/v1/distributor-accounts/:partyId/payments
 *
 * @param {string} partyId Distributor Party ID
 * @param {Object} payload
 * @param {number} payload.amount Total payment amount (> 0)
 * @param {'MANUAL'|'FIFO'} [payload.allocationMode='FIFO'] Allocation strategy
 * @param {Array<{ invoiceId: string, allocatedAmount: number }>} [payload.allocations] Required if MANUAL
 * @param {string} [payload.paymentMode='UPI'] UPI | BANK_TRANSFER | CASH | CHEQUE | NEFT | RTGS
 * @param {string} [payload.paymentDate] Payment receipt date
 * @param {string} [payload.referenceNumber] UTR / Cheque / Ref Number
 * @param {string} [payload.bankAccountId] Deposited bank account ID
 * @param {string} [payload.notes] Remarks / narration
 * @param {string} [payload.clientRequestId] Idempotency client key
 * @returns {Promise<Object>} Response data: { payment, voucher, allocatedCount, totalAllocated, unallocatedAmount }
 */
export async function collectDistributorPayment(partyId, payload) {
  if (!partyId) {
    throw new Error('Distributor partyId is required.');
  }
  if (!payload || typeof payload !== 'object') {
    throw new Error('Payment payload is required.');
  }

  // Pre-flight client validation for immediate UX feedback
  const amountCheck = validators.validatePaymentAmount(payload.amount);
  if (!amountCheck.isValid) {
    throw new Error(amountCheck.error);
  }

  if (payload.paymentMode) {
    const modeCheck = validators.validatePaymentMode(payload.paymentMode);
    if (!modeCheck.isValid) {
      throw new Error(modeCheck.error);
    }
  }

  if (payload.allocationMode === 'MANUAL' && Array.isArray(payload.allocations)) {
    const allocCheck = validators.validateManualAllocations(payload.allocations, amountCheck.value);
    if (!allocCheck.isValid) {
      throw new Error(allocCheck.error);
    }
  }

  const requestBody = {
    amount: amountCheck.value,
    allocationMode: payload.allocationMode || 'FIFO',
    allocations: Array.isArray(payload.allocations)
      ? payload.allocations.map((a) => ({
          invoiceId: a.invoiceId,
          allocatedAmount: Math.round((Number(a.allocatedAmount ?? a.amount) || 0) * 100) / 100
        }))
      : undefined,
    paymentMode: payload.paymentMode || 'UPI',
    paymentDate: payload.paymentDate || undefined,
    referenceNumber: payload.referenceNumber ? String(payload.referenceNumber).trim() : undefined,
    bankAccountId: payload.bankAccountId || undefined,
    notes: payload.notes ? String(payload.notes).trim() : undefined,
    clientRequestId: payload.clientRequestId ? String(payload.clientRequestId).trim() : undefined
  };

  const response = await api.post(`/distributor-accounts/${partyId}/payments`, requestBody);
  return response.data;
}

/**
 * 5. Cancel and Reverse a previously collected Distributor payment receipt.
 * Restores open invoice due amounts, restores Party balance, and creates a compensating double-entry reversal voucher.
 * Restricted to Company Administrators.
 * Endpoint: POST /api/v1/distributor-accounts/:partyId/payments/:paymentId/cancel
 *
 * @param {string} partyId Distributor Party ID
 * @param {string} paymentId Payment Voucher ID to reverse
 * @param {string} reason Mandatory audit cancellation reason
 * @returns {Promise<Object>} Response data: { payment, reversalVoucher, restoredInvoicesCount, restoredInvoices, restoredOutstandingBalance }
 */
export async function cancelDistributorPayment(partyId, paymentId, reason) {
  if (!partyId) throw new Error('Distributor partyId is required.');
  if (!paymentId) throw new Error('PaymentId to cancel is required.');

  const reasonCheck = validators.validateCancellationReason(reason);
  if (!reasonCheck.isValid) {
    throw new Error(reasonCheck.error);
  }

  const response = await api.post(
    `/distributor-accounts/${partyId}/payments/${paymentId}/cancel`,
    { reason: reasonCheck.cleanReason }
  );
  return response.data;
}

/**
 * 6. Update Distributor Credit Terms (Limit, Period, Status, Reason).
 * Restricted to Company Administrators.
 * Endpoint: PUT /api/v1/distributor-accounts/:partyId/credit-terms
 *
 * @param {string} partyId Distributor Party ID
 * @param {Object} payload
 * @param {number} payload.creditLimit Non-negative credit limit in INR
 * @param {number} [payload.creditPeriodDays=30] Non-negative integer credit terms
 * @param {'ACTIVE'|'ON_HOLD'|'BLOCKED'} [payload.creditStatus='ACTIVE'] Credit control status
 * @param {string} payload.reason Mandatory explanation for credit terms modification
 * @param {string} [payload.creditStatusReason] Optional note for status change
 * @returns {Promise<Object>} Response data: { distributor, updatedTerms, historyEntry }
 */
export async function updateDistributorCreditTerms(partyId, payload) {
  if (!partyId) throw new Error('Distributor partyId is required.');

  const validation = validators.validateCreditTermsUpdate(payload);
  if (!validation.isValid) {
    const firstError = Object.values(validation.errors)[0];
    throw new Error(firstError || 'Invalid credit terms payload.');
  }

  const response = await api.put(
    `/distributor-accounts/${partyId}/credit-terms`,
    validation.cleanPayload
  );
  return response.data;
}

/**
 * 7. Validate Credit Policy advisory check for prospective order/invoice amount.
 * Endpoint: POST /api/v1/distributor-accounts/:partyId/check-credit
 *
 * @param {string} partyId Distributor Party ID
 * @param {number} additionalAmount
 * @returns {Promise<Object>} Response data: { allowed, reason, status, availableCredit, ... }
 */
export async function checkDistributorCreditPolicy(partyId, additionalAmount = 0) {
  if (!partyId) throw new Error('Distributor partyId is required.');

  const response = await api.post(`/distributor-accounts/${partyId}/check-credit`, {
    additionalAmount: Math.max(0, Number(additionalAmount) || 0)
  });
  return response.data;
}

/**
 * 8. Fetch Company-side Payments & Receipts recorded for a specific Distributor.
 * Enforces strict partyId filtering and defensive client-side isolation verification.
 * Endpoint: GET /api/v1/payments?partyId=:partyId
 *
 * @param {string} partyId Distributor Party ID
 * @param {Object} [params={}] Additional query filters (e.g. fromDate, toDate, search)
 * @returns {Promise<Object>} Response data containing payments array verified to belong to partyId
 */
export async function getDistributorPayments(partyId, params = {}) {
  if (!partyId || typeof partyId !== 'string' || !partyId.trim()) {
    throw new Error('Distributor partyId is required.');
  }

  const cleanPartyId = partyId.trim();
  const queryParams = { partyId: cleanPartyId, ...params };
  const response = await api.get('/payments', { params: queryParams });

  // Defensive isolation check: ensure every payment returned strictly belongs to cleanPartyId
  const rawData = response.data;
  const rawList = Array.isArray(rawData?.data)
    ? rawData.data
    : Array.isArray(rawData)
    ? rawData
    : [];

  const verifiedPayments = rawList.filter((p) => {
    const itemPartyId = p?.partyId?._id ? String(p.partyId._id) : String(p?.partyId || '');
    return itemPartyId === cleanPartyId;
  });

  if (Array.isArray(rawData?.data)) {
    return { ...rawData, data: verifiedPayments };
  } else if (Array.isArray(rawData)) {
    return verifiedPayments;
  }
  return rawData;
}

/* ===================================================================
   AUTHENTICATED PDF STREAM UTILITIES
   Security: Never pass token in query parameters. Use Bearer header.
   =================================================================== */

/**
 * Downloads the official branded Payment Collection Receipt PDF for a Distributor payment.
 * Converts binary PDF stream to a temporary Blob URL, triggers download, and safely revokes.
 *
 * @param {string} partyId Distributor Party ID
 * @param {string} paymentId Payment ID
 * @param {string} [voucherNumber] Optional voucher number for clean filename
 * @returns {Promise<void>}
 */
export async function downloadDistributorPaymentReceipt(partyId, paymentId, voucherNumber = '') {
  if (!partyId || !paymentId) {
    throw new Error('Both partyId and paymentId are required to download receipt PDF.');
  }

  const token = localStorage.getItem('painterp_token');
  if (!token) {
    throw new Error('Authentication required. Please log in to download payment receipts.');
  }

  const url = `${API_BASE_URL}/distributor-accounts/${partyId}/payments/${paymentId}/pdf`;
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/pdf'
    }
  });

  if (!response.ok) {
    let errMsg = `Failed to download receipt PDF (HTTP ${response.status})`;
    try {
      const errJson = await response.json();
      if (errJson?.message) errMsg = errJson.message;
    } catch {
      // ignore json parse errors on binary response
    }
    throw new Error(errMsg);
  }

  const blob = await response.blob();
  const blobUrl = window.URL.createObjectURL(blob);

  // Sanitize filename: replace invalid filename chars (/\:*?"<>|) with underscores
  const safeVoucher = (voucherNumber || `Payment-${paymentId}`)
    .replace(/[\\/:\*\?"<>\|]/g, '_')
    .trim();
  const filename = `Receipt-${safeVoucher}.pdf`;

  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();

  // Cleanup DOM and memory
  setTimeout(() => {
    link.remove();
    window.URL.revokeObjectURL(blobUrl);
  }, 100);
}

/**
 * Opens the official branded Payment Collection Receipt PDF in a new browser tab for preview/printing.
 *
 * @param {string} partyId Distributor Party ID
 * @param {string} paymentId Payment ID
 * @returns {Promise<void>}
 */
export async function previewDistributorPaymentReceipt(partyId, paymentId) {
  if (!partyId || !paymentId) {
    throw new Error('Both partyId and paymentId are required to preview receipt PDF.');
  }

  const token = localStorage.getItem('painterp_token');
  if (!token) {
    throw new Error('Authentication required. Please log in to preview payment receipts.');
  }

  const url = `${API_BASE_URL}/distributor-accounts/${partyId}/payments/${paymentId}/pdf`;
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/pdf'
    }
  });

  if (!response.ok) {
    let errMsg = `Failed to preview receipt PDF (HTTP ${response.status})`;
    try {
      const errJson = await response.json();
      if (errJson?.message) errMsg = errJson.message;
    } catch {
      // ignore
    }
    throw new Error(errMsg);
  }

  const blob = await response.blob();
  const blobUrl = window.URL.createObjectURL(blob);

  // Open in new tab
  const newWindow = window.open(blobUrl, '_blank');
  if (!newWindow || newWindow.closed || typeof newWindow.closed === 'undefined') {
    // Popup was blocked by browser
    const link = document.createElement('a');
    link.href = blobUrl;
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  // Revoke blob URL after 60 seconds to ensure rendering is complete
  setTimeout(() => {
    window.URL.revokeObjectURL(blobUrl);
  }, 60000);
}

/**
 * Downloads the official GST Tax Invoice PDF for a Distributor invoice.
 *
 * @param {string} partyId Distributor Party ID
 * @param {string} invoiceId Invoice ID
 * @param {string} [invoiceNumber] Optional invoice number for clean filename
 * @returns {Promise<void>}
 */
export async function downloadDistributorInvoicePdf(partyId, invoiceId, invoiceNumber = '') {
  if (!partyId || !invoiceId) {
    throw new Error('Both partyId and invoiceId are required to download invoice PDF.');
  }

  const token = localStorage.getItem('painterp_token');
  if (!token) {
    throw new Error('Authentication required. Please log in to download invoice PDF.');
  }

  const url = `${API_BASE_URL}/distributor-360/${partyId}/invoices/${invoiceId}/pdf`;
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/pdf'
    }
  });

  if (!response.ok) {
    let errMsg = `Failed to download invoice PDF (HTTP ${response.status})`;
    try {
      const errJson = await response.json();
      if (errJson?.message) errMsg = errJson.message;
    } catch {
      // ignore json parse errors on binary response
    }
    throw new Error(errMsg);
  }

  const blob = await response.blob();
  const blobUrl = window.URL.createObjectURL(blob);

  const safeInvoice = (invoiceNumber || `Invoice-${invoiceId}`)
    .replace(/[\\/:\*\?"<>\|]/g, '_')
    .trim();
  const filename = `TaxInvoice-${safeInvoice}.pdf`;

  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();

  setTimeout(() => {
    link.remove();
    window.URL.revokeObjectURL(blobUrl);
  }, 100);
}

/**
 * Opens the official GST Tax Invoice PDF in a new browser tab for preview/printing.
 *
 * @param {string} partyId Distributor Party ID
 * @param {string} invoiceId Invoice ID
 * @returns {Promise<void>}
 */
export async function previewDistributorInvoicePdf(partyId, invoiceId) {
  if (!partyId || !invoiceId) {
    throw new Error('Both partyId and invoiceId are required to preview invoice PDF.');
  }

  const token = localStorage.getItem('painterp_token');
  if (!token) {
    throw new Error('Authentication required. Please log in to preview invoice PDF.');
  }

  const url = `${API_BASE_URL}/distributor-360/${partyId}/invoices/${invoiceId}/pdf`;
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/pdf'
    }
  });

  if (!response.ok) {
    let errMsg = `Failed to preview invoice PDF (HTTP ${response.status})`;
    try {
      const errJson = await response.json();
      if (errJson?.message) errMsg = errJson.message;
    } catch {
      // ignore
    }
    throw new Error(errMsg);
  }

  const blob = await response.blob();
  const blobUrl = window.URL.createObjectURL(blob);

  const newWindow = window.open(blobUrl, '_blank');
  if (!newWindow || newWindow.closed || typeof newWindow.closed === 'undefined') {
    const link = document.createElement('a');
    link.href = blobUrl;
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  setTimeout(() => {
    window.URL.revokeObjectURL(blobUrl);
  }, 60000);
}

// Re-export formatters and validators for seamless consumer access
export { formatters, validators };
