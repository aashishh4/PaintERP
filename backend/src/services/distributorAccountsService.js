import mongoose from 'mongoose';
import { Party, CREDIT_STATUS } from '../models/Party.js';
import { Invoice } from '../models/Invoice.js';
import { Payment } from '../models/Payment.js';
import { PartyLedger } from '../models/PartyLedger.js';
import { Seller } from '../models/Seller.js';
import { ApiError } from '../utils/apiError.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { generateNextPaymentNumber } from './invoiceNumberService.js';
import {
  autoPostPaymentVoucher,
  autoPostPaymentReversalVoucher
} from './accountingEngine.js';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Returns an IST calendar midnight date in UTC.
 * @param {Date|string} date
 * @returns {Date}
 */
export function getIstStartOfDay(date = new Date()) {
  const d = new Date(date instanceof Date ? date.getTime() : new Date(date).getTime());
  if (isNaN(d.getTime())) return new Date();
  const istTime = d.getTime() + IST_OFFSET_MS;
  const istDate = new Date(istTime);
  const year = istDate.getUTCFullYear();
  const month = istDate.getUTCMonth();
  const day = istDate.getUTCDate();
  return new Date(Date.UTC(year, month, day, 0, 0, 0, 0) - IST_OFFSET_MS);
}

/**
 * Calculates overdue days using IST calendar boundaries.
 * Returns 0 if not overdue (today <= dueDate).
 * Returns positive integer count of days if today > dueDate.
 * @param {Date|string} dueDate
 * @param {Date|string} asOfDate
 * @returns {number}
 */
export function calculateOverdueDays(dueDate, asOfDate = new Date()) {
  if (!dueDate) return 0;
  const due = new Date(dueDate);
  const asOf = new Date(asOfDate);
  if (isNaN(due.getTime()) || isNaN(asOf.getTime())) return 0;

  const dueIst = new Date(due.getTime() + IST_OFFSET_MS);
  const asOfIst = new Date(asOf.getTime() + IST_OFFSET_MS);

  const dueMidnightUtc = Date.UTC(dueIst.getUTCFullYear(), dueIst.getUTCMonth(), dueIst.getUTCDate());
  const asOfMidnightUtc = Date.UTC(asOfIst.getUTCFullYear(), asOfIst.getUTCMonth(), asOfIst.getUTCDate());

  const diffMs = asOfMidnightUtc - dueMidnightUtc;
  const diffDays = Math.floor(diffMs / (24 * 60 * 60 * 1000));
  return Math.max(0, diffDays);
}

/**
 * Resolves the aging bucket key for a given overdue days count.
 * @param {number} overdueDays
 * @returns {'CURRENT' | '1_30' | '31_60' | '61_90' | 'ABOVE_90'}
 */
export function getAgingBucketKey(overdueDays) {
  if (!Number.isFinite(overdueDays) || overdueDays <= 0) return 'CURRENT';
  if (overdueDays <= 30) return '1_30';
  if (overdueDays <= 60) return '31_60';
  if (overdueDays <= 90) return '61_90';
  return 'ABOVE_90';
}

/**
 * Resolves the effective dueDate for an invoice.
 * If invoice.dueDate is present and valid, returns it.
 * Otherwise falls back to invoiceDate (or createdAt) + party.creditPeriodDays (default 30 days).
 * Guarantees compatibility with legacy invoices without rewriting database documents.
 * @param {Object} invoice
 * @param {Object|null} party
 * @returns {Date}
 */
export function resolveInvoiceDueDate(invoice, party = null) {
  if (invoice.dueDate) {
    const parsed = new Date(invoice.dueDate);
    if (!isNaN(parsed.getTime())) return parsed;
  }
  const baseDate = invoice.invoiceDate ? new Date(invoice.invoiceDate) : new Date(invoice.createdAt || Date.now());
  const creditDays = Number(party?.creditPeriodDays);
  const daysToAdd = Number.isInteger(creditDays) && creditDays >= 0 ? creditDays : 30;
  return new Date(baseDate.getTime() + daysToAdd * 24 * 60 * 60 * 1000);
}

/**
 * Aggregates company-wide Distributor accounts overview and receivables aging.
 * Strictly scopes by authenticated companySellerId and partyType DISTRIBUTOR.
 * @param {ObjectId|string} companySellerId
 * @param {Date|string} asOfDate
 * @returns {Promise<Object>}
 */
export async function getDistributorAccountsOverview(companySellerId, asOfDate = new Date()) {
  const sellerObjId = new mongoose.Types.ObjectId(companySellerId);
  const referenceDate = asOfDate ? new Date(asOfDate) : new Date();

  // 1. Fetch all Company-side Distributor parties
  const distributors = await Party.find({
    sellerId: sellerObjId,
    partyType: 'DISTRIBUTOR'
  })
    .select('_id name tradeName gstin phone stateName creditLimit creditPeriodDays creditStatus creditStatusReason outstandingBalance currentBalance status')
    .lean();

  const distPartyMap = new Map();
  const distributorPartyIds = [];

  let totalCreditLimit = 0;
  let totalOutstandingBalance = 0;
  let activeDistributorsCount = 0;

  for (const dist of distributors) {
    const pidStr = dist._id.toString();
    distPartyMap.set(pidStr, {
      ...dist,
      creditLimit: Number(dist.creditLimit) || 0,
      creditPeriodDays: Number.isInteger(dist.creditPeriodDays) ? dist.creditPeriodDays : 30,
      creditStatus: dist.creditStatus || 'ACTIVE',
      outstandingBalance: round2(dist.outstandingBalance || 0),
      openInvoicesCount: 0,
      openDueAmount: 0,
      currentAmount: 0,
      overdueAmount: 0
    });
    distributorPartyIds.push(dist._id);
    totalCreditLimit = round2(totalCreditLimit + (Number(dist.creditLimit) || 0));
    totalOutstandingBalance = round2(totalOutstandingBalance + (Number(dist.outstandingBalance) || 0));
    if (dist.status === 'ACTIVE') {
      activeDistributorsCount += 1;
    }
  }

  // 2. Fetch all open, active invoices under Company seller for these distributors
  const openInvoices = await Invoice.find({
    sellerId: sellerObjId,
    partyId: { $in: distributorPartyIds },
    status: 'ACTIVE',
    paymentStatus: { $in: ['UNPAID', 'PARTIAL'] },
    dueAmount: { $gt: 0 }
  })
    .select('_id invoiceNumber invoiceDate dueDate grandTotal paidAmount advanceAdjustedAmount dueAmount paymentStatus partyId')
    .lean();

  let currentTotal = 0;
  let currentCount = 0;
  let overdue1_30Total = 0;
  let overdue1_30Count = 0;
  let overdue31_60Total = 0;
  let overdue31_60Count = 0;
  let overdue61_90Total = 0;
  let overdue61_90Count = 0;
  let overdueAbove90Total = 0;
  let overdueAbove90Count = 0;

  for (const inv of openInvoices) {
    const pidStr = inv.partyId.toString();
    const partyData = distPartyMap.get(pidStr);
    const dueDate = resolveInvoiceDueDate(inv, partyData);
    const overdueDays = calculateOverdueDays(dueDate, referenceDate);
    const bucket = getAgingBucketKey(overdueDays);
    const due = round2(inv.dueAmount);

    if (partyData) {
      partyData.openInvoicesCount += 1;
      partyData.openDueAmount = round2(partyData.openDueAmount + due);
      if (overdueDays > 0) {
        partyData.overdueAmount = round2(partyData.overdueAmount + due);
      } else {
        partyData.currentAmount = round2(partyData.currentAmount + due);
      }
    }

    switch (bucket) {
      case 'CURRENT':
        currentTotal = round2(currentTotal + due);
        currentCount += 1;
        break;
      case '1_30':
        overdue1_30Total = round2(overdue1_30Total + due);
        overdue1_30Count += 1;
        break;
      case '31_60':
        overdue31_60Total = round2(overdue31_60Total + due);
        overdue31_60Count += 1;
        break;
      case '61_90':
        overdue61_90Total = round2(overdue61_90Total + due);
        overdue61_90Count += 1;
        break;
      case 'ABOVE_90':
        overdueAbove90Total = round2(overdueAbove90Total + due);
        overdueAbove90Count += 1;
        break;
      default:
        currentTotal = round2(currentTotal + due);
        currentCount += 1;
        break;
    }
  }

  const totalOverdue = round2(overdue1_30Total + overdue31_60Total + overdue61_90Total + overdueAbove90Total);
  const totalReceivables = round2(currentTotal + totalOverdue);

  // 3. Compute Top Outstanding Distributors
  const allDistList = Array.from(distPartyMap.values());
  const overdueDistributorsCount = allDistList.filter((d) => d.overdueAmount > 0).length;
  const distributorsWithBalanceCount = allDistList.filter((d) => d.outstandingBalance > 0 || d.openDueAmount > 0).length;

  const topOutstandingDistributors = allDistList
    .sort((a, b) => (b.outstandingBalance || b.openDueAmount) - (a.outstandingBalance || a.openDueAmount))
    .slice(0, 10)
    .map((d) => ({
      partyId: d._id,
      name: d.name,
      tradeName: d.tradeName || d.name,
      gstin: d.gstin || '',
      phone: d.phone || '',
      stateName: d.stateName || 'Maharashtra',
      creditLimit: d.creditLimit,
      creditPeriodDays: d.creditPeriodDays,
      creditStatus: d.creditStatus,
      creditLimitRemaining: Math.max(0, round2(d.creditLimit - Math.max(0, d.outstandingBalance))),
      outstandingBalance: d.outstandingBalance,
      openInvoicesCount: d.openInvoicesCount,
      openDueAmount: d.openDueAmount,
      currentAmount: d.currentAmount,
      overdueAmount: d.overdueAmount,
      status: d.status
    }));

  return {
    asOfDate: referenceDate.toISOString(),
    metrics: {
      totalDistributors: distributors.length,
      activeDistributorsCount,
      distributorsWithBalanceCount,
      overdueDistributorsCount,
      totalReceivables,
      totalOverdue,
      currentReceivables: currentTotal,
      totalCreditLimit,
      totalOutstandingBalance
    },
    aging: {
      current: currentTotal,
      overdue1_30: overdue1_30Total,
      overdue31_60: overdue31_60Total,
      overdue61_90: overdue61_90Total,
      overdueAbove90: overdueAbove90Total,
      totalDue: totalReceivables,
      totalOverdue,
      buckets: [
        { key: 'CURRENT', label: 'Current / Not Due', amount: currentTotal, count: currentCount },
        { key: '1_30', label: '1–30 Days Overdue', amount: overdue1_30Total, count: overdue1_30Count },
        { key: '31_60', label: '31–60 Days Overdue', amount: overdue31_60Total, count: overdue31_60Count },
        { key: '61_90', label: '61–90 Days Overdue', amount: overdue61_90Total, count: overdue61_90Count },
        { key: 'ABOVE_90', label: 'Above 90 Days Overdue', amount: overdueAbove90Total, count: overdueAbove90Count }
      ]
    },
    topOutstandingDistributors
  };
}

/**
 * Retrieves distributor profile, credit settings, aging analysis, and open invoice details.
 * Strictly verifies partyId belongs to Company sellerId and is partyType DISTRIBUTOR.
 * @param {ObjectId|string} companySellerId
 * @param {ObjectId|string} partyId
 * @param {Date|string} asOfDate
 * @returns {Promise<Object>}
 */
export async function getDistributorAging(companySellerId, partyId, asOfDate = new Date()) {
  if (!partyId || !mongoose.Types.ObjectId.isValid(partyId)) {
    throw ApiError.badRequest('Invalid distributor partyId format.');
  }

  const sellerObjId = new mongoose.Types.ObjectId(companySellerId);
  const partyObjId = new mongoose.Types.ObjectId(partyId);
  const referenceDate = asOfDate ? new Date(asOfDate) : new Date();

  const party = await Party.findOne({
    _id: partyObjId,
    sellerId: sellerObjId,
    partyType: 'DISTRIBUTOR'
  }).populate('creditHistory.updatedBy', 'name email role');

  if (!party) {
    throw ApiError.notFound('Distributor party account not found in Company records.');
  }

  const openInvoices = await Invoice.find({
    sellerId: sellerObjId,
    partyId: partyObjId,
    status: 'ACTIVE',
    paymentStatus: { $in: ['UNPAID', 'PARTIAL'] },
    dueAmount: { $gt: 0 }
  })
    .sort({ dueDate: 1, invoiceDate: 1, createdAt: 1 })
    .lean();

  let currentTotal = 0;
  let currentCount = 0;
  let overdue1_30Total = 0;
  let overdue1_30Count = 0;
  let overdue31_60Total = 0;
  let overdue31_60Count = 0;
  let overdue61_90Total = 0;
  let overdue61_90Count = 0;
  let overdueAbove90Total = 0;
  let overdueAbove90Count = 0;

  const invoiceList = openInvoices.map((inv) => {
    const dueDate = resolveInvoiceDueDate(inv, party);
    const overdueDays = calculateOverdueDays(dueDate, referenceDate);
    const bucket = getAgingBucketKey(overdueDays);
    const due = round2(inv.dueAmount);
    const isOverdue = overdueDays > 0;

    switch (bucket) {
      case 'CURRENT':
        currentTotal = round2(currentTotal + due);
        currentCount += 1;
        break;
      case '1_30':
        overdue1_30Total = round2(overdue1_30Total + due);
        overdue1_30Count += 1;
        break;
      case '31_60':
        overdue31_60Total = round2(overdue31_60Total + due);
        overdue31_60Count += 1;
        break;
      case '61_90':
        overdue61_90Total = round2(overdue61_90Total + due);
        overdue61_90Count += 1;
        break;
      case 'ABOVE_90':
        overdueAbove90Total = round2(overdueAbove90Total + due);
        overdueAbove90Count += 1;
        break;
      default:
        currentTotal = round2(currentTotal + due);
        currentCount += 1;
        break;
    }

    return {
      invoiceId: inv._id,
      invoiceNumber: inv.invoiceNumber,
      invoiceDate: inv.invoiceDate,
      dueDate,
      overdueDays,
      isOverdue,
      agingBucket: bucket,
      grandTotal: round2(inv.grandTotal),
      paidAmount: round2(inv.paidAmount),
      advanceAdjustedAmount: round2(inv.advanceAdjustedAmount || 0),
      dueAmount: due,
      paymentStatus: inv.paymentStatus
    };
  });

  const totalOverdue = round2(overdue1_30Total + overdue31_60Total + overdue61_90Total + overdueAbove90Total);
  const totalDue = round2(currentTotal + totalOverdue);
  const authoritativeOutstanding = round2(party.outstandingBalance || 0);
  const creditLimit = Number(party.creditLimit) || 0;
  const creditPeriodDays = Number.isInteger(party.creditPeriodDays) ? party.creditPeriodDays : 30;
  const creditLimitRemaining = Math.max(0, round2(creditLimit - Math.max(0, authoritativeOutstanding)));

  return {
    asOfDate: referenceDate.toISOString(),
    distributor: {
      partyId: party._id,
      name: party.name,
      tradeName: party.tradeName || party.name,
      partyType: party.partyType,
      gstin: party.gstin || '',
      phone: party.phone || '',
      email: party.email || '',
      stateCode: party.stateCode || '27',
      stateName: party.stateName || 'Maharashtra',
      address: party.address || {},
      creditLimit,
      creditPeriodDays,
      creditStatus: party.creditStatus || 'ACTIVE',
      creditStatusReason: party.creditStatusReason || '',
      creditLimitRemaining,
      outstandingBalance: authoritativeOutstanding,
      currentBalance: round2(party.currentBalance || 0),
      status: party.status,
      createdAt: party.createdAt
    },
    aging: {
      current: currentTotal,
      overdue1_30: overdue1_30Total,
      overdue31_60: overdue31_60Total,
      overdue61_90: overdue61_90Total,
      overdueAbove90: overdueAbove90Total,
      totalDue,
      totalOverdue,
      openInvoicesCount: openInvoices.length,
      buckets: [
        { key: 'CURRENT', label: 'Current / Not Due', amount: currentTotal, count: currentCount },
        { key: '1_30', label: '1–30 Days Overdue', amount: overdue1_30Total, count: overdue1_30Count },
        { key: '31_60', label: '31–60 Days Overdue', amount: overdue31_60Total, count: overdue31_60Count },
        { key: '61_90', label: '61–90 Days Overdue', amount: overdue61_90Total, count: overdue61_90Count },
        { key: 'ABOVE_90', label: 'Above 90 Days Overdue', amount: overdueAbove90Total, count: overdueAbove90Count }
      ]
    },
    openInvoices: invoiceList,
    creditHistory: party.creditHistory || []
  };
}

/**
 * Updates Distributor credit limit, credit period days, and credit status.
 * Requires a mandatory non-empty reason.
 * Appends an audit entry to party.creditHistory and records an AuditLog entry.
 * @param {Object} params
 * @returns {Promise<Object>}
 */
export async function updateDistributorCreditTerms({
  companySellerId,
  partyId,
  user,
  payload = {},
  ipAddress = ''
}) {
  if (!partyId || !mongoose.Types.ObjectId.isValid(partyId)) {
    throw ApiError.badRequest('Invalid distributor partyId format.');
  }

  const sellerObjId = new mongoose.Types.ObjectId(companySellerId);
  const partyObjId = new mongoose.Types.ObjectId(partyId);

  const party = await Party.findOne({
    _id: partyObjId,
    sellerId: sellerObjId,
    partyType: 'DISTRIBUTOR'
  });

  if (!party) {
    throw ApiError.notFound('Distributor party account not found in Company records.');
  }

  const { creditLimit, creditPeriodDays, creditStatus, creditStatusReason, reason } = payload;

  if (!reason || typeof reason !== 'string' || !reason.trim()) {
    throw ApiError.badRequest('Mandatory reason is required when modifying credit terms.');
  }
  const cleanReason = reason.trim();

  const previousLimit = Number(party.creditLimit) || 0;
  const previousPeriodDays = Number.isInteger(party.creditPeriodDays) ? party.creditPeriodDays : 30;
  const previousStatus = party.creditStatus || 'ACTIVE';

  let newLimit = previousLimit;
  if (creditLimit !== undefined) {
    const numLimit = Number(creditLimit);
    if (!Number.isFinite(numLimit) || numLimit < 0) {
      throw ApiError.badRequest('Credit limit must be a positive number or zero.');
    }
    newLimit = round2(numLimit);
  }

  let newPeriodDays = previousPeriodDays;
  if (creditPeriodDays !== undefined) {
    const numDays = Number(creditPeriodDays);
    if (!Number.isInteger(numDays) || numDays < 0) {
      throw ApiError.badRequest('Credit period days must be a non-negative integer.');
    }
    newPeriodDays = numDays;
  }

  let newStatus = previousStatus;
  if (creditStatus !== undefined) {
    const cleanStatus = String(creditStatus).trim().toUpperCase();
    if (!Object.values(CREDIT_STATUS).includes(cleanStatus)) {
      throw ApiError.badRequest(
        `Invalid creditStatus: '${creditStatus}'. Allowed: ${Object.values(CREDIT_STATUS).join(', ')}.`
      );
    }
    newStatus = cleanStatus;
  }

  if (newLimit === previousLimit && newPeriodDays === previousPeriodDays && newStatus === previousStatus) {
    throw ApiError.badRequest('No changes detected in credit limit, period days, or status.');
  }

  const historyEntry = {
    previousLimit,
    newLimit,
    previousPeriodDays,
    newPeriodDays,
    previousStatus,
    newStatus,
    reason: cleanReason,
    updatedBy: user?._id || null,
    updatedAt: new Date()
  };

  party.creditHistory.push(historyEntry);
  party.creditLimit = newLimit;
  party.creditPeriodDays = newPeriodDays;
  party.creditStatus = newStatus;
  if (creditStatusReason !== undefined) {
    party.creditStatusReason = String(creditStatusReason).trim();
  } else if (newStatus !== previousStatus) {
    party.creditStatusReason = cleanReason;
  }

  await party.save();

  await logAuditEvent({
    sellerId: sellerObjId,
    userId: user?._id,
    userName: user?.name,
    userRole: user?.role,
    action: 'UPDATE',
    module: 'PARTY',
    entityType: 'Party',
    entityId: party._id.toString(),
    description: `Updated credit terms for Distributor ${party.name}: Limit ₹${previousLimit} -> ₹${newLimit}, Period ${previousPeriodDays}d -> ${newPeriodDays}d, Status ${previousStatus} -> ${newStatus}. Reason: ${cleanReason}`,
    ipAddress,
    changes: {
      previousLimit,
      newLimit,
      previousPeriodDays,
      newPeriodDays,
      previousStatus,
      newStatus,
      reason: cleanReason
    }
  });

  return {
    distributor: {
      partyId: party._id,
      name: party.name,
      creditLimit: party.creditLimit,
      creditPeriodDays: party.creditPeriodDays,
      creditStatus: party.creditStatus,
      creditStatusReason: party.creditStatusReason,
      outstandingBalance: round2(party.outstandingBalance || 0),
      creditLimitRemaining: Math.max(0, round2(party.creditLimit - Math.max(0, party.outstandingBalance || 0)))
    },
    updatedTerms: {
      creditLimit: newLimit,
      creditPeriodDays: newPeriodDays,
      creditStatus: newStatus
    },
    historyEntry
  };
}

/**
 * Advisory validation service for Distributor credit enforcement.
 * Checks whether an order or invoice for additionalAmount can proceed under the distributor's credit policy.
 * @param {Object} params
 * @returns {Promise<Object>}
 */
export async function checkDistributorCreditPolicy({
  companySellerId,
  partyId,
  additionalAmount = 0
}) {
  const sellerObjId = new mongoose.Types.ObjectId(companySellerId);
  const partyObjId = new mongoose.Types.ObjectId(partyId);
  const numAdd = Math.max(0, round2(additionalAmount));

  const party = await Party.findOne({
    _id: partyObjId,
    sellerId: sellerObjId,
    partyType: 'DISTRIBUTOR'
  }).lean();

  if (!party) {
    return {
      allowed: false,
      reason: 'Distributor party account not found in Company records.',
      status: 'NOT_FOUND'
    };
  }

  if (party.creditStatus === 'BLOCKED') {
    return {
      allowed: false,
      reason: `Distributor account is BLOCKED by credit control.${party.creditStatusReason ? ' Reason: ' + party.creditStatusReason : ''}`,
      status: 'BLOCKED',
      partyId: party._id,
      creditStatus: party.creditStatus
    };
  }

  if (party.creditStatus === 'ON_HOLD') {
    return {
      allowed: false,
      reason: `Distributor account is ON HOLD by credit control.${party.creditStatusReason ? ' Reason: ' + party.creditStatusReason : ''}`,
      status: 'ON_HOLD',
      partyId: party._id,
      creditStatus: party.creditStatus
    };
  }

  const creditLimit = Number(party.creditLimit) || 0;
  const currentOutstanding = round2(party.outstandingBalance || 0);
  const projectedOutstanding = round2(Math.max(0, currentOutstanding) + numAdd);

  if (creditLimit > 0 && projectedOutstanding > creditLimit) {
    return {
      allowed: false,
      reason: `Distributor credit limit of ₹${creditLimit} exceeded. Current outstanding: ₹${currentOutstanding}, Requested addition: ₹${numAdd}, Projected outstanding: ₹${projectedOutstanding}.`,
      status: 'LIMIT_EXCEEDED',
      partyId: party._id,
      creditLimit,
      currentOutstanding,
      projectedOutstanding,
      availableCredit: Math.max(0, round2(creditLimit - Math.max(0, currentOutstanding)))
    };
  }

  return {
    allowed: true,
    reason: 'Credit policy check passed.',
    status: 'APPROVED',
    partyId: party._id,
    creditLimit,
    currentOutstanding,
    projectedOutstanding,
    availableCredit: creditLimit > 0 ? Math.max(0, round2(creditLimit - Math.max(0, currentOutstanding))) : Infinity
  };
}

/**
 * Records a multi-invoice payment collection for a Distributor under Company books.
 * Supports MANUAL multi-invoice allocation, FIFO oldest-due allocation, and on-account advances.
 * Strictly posts a balanced double-entry accounting voucher and reconciles PartyLedger.
 * @param {Object} params
 * @returns {Promise<Object>}
 */
export async function recordDistributorPayment({
  companySellerId,
  partyId,
  user = null,
  payload = {},
  ipAddress = ''
}) {
  if (!partyId || !mongoose.Types.ObjectId.isValid(partyId)) {
    throw ApiError.badRequest('Invalid distributor partyId format.');
  }

  const sellerObjId = new mongoose.Types.ObjectId(companySellerId);
  const partyObjId = new mongoose.Types.ObjectId(partyId);

  const party = await Party.findOne({
    _id: partyObjId,
    sellerId: sellerObjId,
    partyType: 'DISTRIBUTOR'
  });

  if (!party) {
    throw ApiError.notFound('Distributor party account not found in Company records.');
  }

  // 1. Idempotency protection via clientRequestId
  const cleanClientReqId =
    payload.clientRequestId && String(payload.clientRequestId).trim()
      ? String(payload.clientRequestId).trim()
      : undefined;

  if (cleanClientReqId) {
    const existing = await Payment.findOne({
      sellerId: sellerObjId,
      clientRequestId: cleanClientReqId
    }).lean();
    if (existing) {
      throw ApiError.conflict(
        `Duplicate payment submission blocked. Already recorded as ${existing.voucherNumber}.`
      );
    }
  }

  // 2. Validate amount
  const numAmount = round2(Number(payload.amount));
  if (!numAmount || numAmount <= 0 || !Number.isFinite(numAmount)) {
    throw ApiError.badRequest('Valid payment amount (> 0) is required.');
  }

  // 3. Resolve Allocations (Manual vs FIFO)
  const resolvedAllocations = [];
  const allocationMode =
    payload.allocationMode || (payload.allocations && payload.allocations.length ? 'MANUAL' : 'FIFO');

  if (allocationMode === 'MANUAL' && Array.isArray(payload.allocations) && payload.allocations.length > 0) {
    let allocatedSum = 0;
    for (const alloc of payload.allocations) {
      const invId = alloc.invoiceId;
      if (!invId || !mongoose.Types.ObjectId.isValid(invId)) {
        throw ApiError.badRequest(`Invalid invoiceId format in allocation: ${invId}`);
      }
      const invAmt = round2(Number(alloc.amount ?? alloc.allocatedAmount));
      if (!invAmt || invAmt <= 0) {
        throw ApiError.badRequest(`Allocated amount for invoice ${invId} must be positive.`);
      }

      const inv = await Invoice.findOne({
        _id: invId,
        sellerId: sellerObjId,
        partyId: partyObjId
      });

      if (!inv) {
        throw ApiError.notFound(`Invoice ${invId} not found or does not belong to this Distributor.`);
      }
      if (inv.status !== 'ACTIVE') {
        throw ApiError.badRequest(`Cannot allocate payment to non-ACTIVE invoice ${inv.invoiceNumber}.`);
      }
      if (inv.paymentStatus === 'PAID' || inv.dueAmount <= 0) {
        throw ApiError.badRequest(`Invoice ${inv.invoiceNumber} is already fully PAID.`);
      }
      if (invAmt > inv.dueAmount) {
        throw ApiError.badRequest(
          `Over-allocation rejected: Invoice ${inv.invoiceNumber} has outstanding due of ₹${inv.dueAmount}, but attempted to allocate ₹${invAmt}.`
        );
      }

      allocatedSum = round2(allocatedSum + invAmt);
      resolvedAllocations.push({
        invoiceId: inv._id,
        invoiceNumber: inv.invoiceNumber,
        allocatedAmount: invAmt,
        invoiceDoc: inv
      });
    }

    if (allocatedSum > numAmount) {
      throw ApiError.badRequest(
        `Total allocated amount (₹${allocatedSum}) cannot exceed total payment amount (₹${numAmount}).`
      );
    }
  } else if (payload.invoiceId) {
    // Single-invoice legacy allocation compatibility
    const singleInv = await Invoice.findOne({
      _id: payload.invoiceId,
      sellerId: sellerObjId,
      partyId: partyObjId
    });
    if (!singleInv) {
      throw ApiError.notFound('Specified invoice not found or does not belong to this Distributor.');
    }
    if (singleInv.status !== 'ACTIVE') {
      throw ApiError.badRequest(`Cannot allocate payment to non-ACTIVE invoice ${singleInv.invoiceNumber}.`);
    }
    const allocAmt = round2(Math.min(numAmount, singleInv.dueAmount));
    if (allocAmt > 0) {
      resolvedAllocations.push({
        invoiceId: singleInv._id,
        invoiceNumber: singleInv.invoiceNumber,
        allocatedAmount: allocAmt,
        invoiceDoc: singleInv
      });
    }
  } else {
    // FIFO Allocation: oldest open invoices settled first
    const openInvoices = await Invoice.find({
      sellerId: sellerObjId,
      partyId: partyObjId,
      status: 'ACTIVE',
      paymentStatus: { $in: ['UNPAID', 'PARTIAL'] },
      dueAmount: { $gt: 0 }
    }).sort({ dueDate: 1, invoiceDate: 1, createdAt: 1 });

    let remaining = numAmount;
    for (const inv of openInvoices) {
      if (remaining <= 0) break;
      const allocAmt = round2(Math.min(remaining, inv.dueAmount));
      if (allocAmt > 0) {
        resolvedAllocations.push({
          invoiceId: inv._id,
          invoiceNumber: inv.invoiceNumber,
          allocatedAmount: allocAmt,
          invoiceDoc: inv
        });
        remaining = round2(remaining - allocAmt);
      }
    }
  }

  const totalAllocated = round2(resolvedAllocations.reduce((sum, a) => sum + a.allocatedAmount, 0));
  const unallocatedAmount = round2(Math.max(0, numAmount - totalAllocated));

  // 4. Generate next payment voucher number
  const voucherNumber = await generateNextPaymentNumber(sellerObjId, 'RECEIPT');

  let createdPaymentId = null;
  try {
    // 5. Create Payment document
    const payment = await Payment.create({
      sellerId: sellerObjId,
      partyId: party._id,
      partyName: party.name,
      paymentType: 'RECEIPT',
      voucherNumber,
      paymentDate: payload.paymentDate || new Date(),
      amount: numAmount,
      paymentMode: payload.paymentMode || 'UPI',
      bankAccountId: payload.bankAccountId || null,
      referenceNumber: payload.referenceNumber || '',
      invoiceId: resolvedAllocations[0]?.invoiceId || null,
      allocations: resolvedAllocations.map((a) => ({
        invoiceId: a.invoiceId,
        invoiceNumber: a.invoiceNumber,
        allocatedAmount: a.allocatedAmount
      })),
      unallocatedAmount,
      status: 'ACTIVE',
      isCancelled: false,
      clientRequestId: cleanClientReqId,
      notes: payload.notes || ''
    });
    createdPaymentId = payment._id;

    // 6. Auto-post double-entry accounting voucher (throws on failure -> triggers rollback)
    const voucher = await autoPostPaymentVoucher(payment, user);
    payment.voucherId = voucher._id;
    await payment.save();

    // 7. Update each allocated invoice
    for (const alloc of resolvedAllocations) {
      const inv = alloc.invoiceDoc || (await Invoice.findById(alloc.invoiceId));
      inv.paidAmount = round2((inv.paidAmount || 0) + alloc.allocatedAmount);
      inv.dueAmount = round2(Math.max(0, inv.grandTotal - inv.paidAmount - (inv.advanceAdjustedAmount || 0)));
      inv.paymentStatus = inv.dueAmount === 0 ? 'PAID' : 'PARTIAL';
      await inv.save();
    }

    // 8. Update Party outstanding balance
    party.outstandingBalance = round2((party.outstandingBalance || 0) - numAmount);
    await party.save();

    // 9. Record PartyLedger entry
    await PartyLedger.create({
      sellerId: sellerObjId,
      partyId: party._id,
      date: payment.paymentDate,
      entryType: 'PAYMENT',
      referenceNumber: voucherNumber,
      description: `Received from ${party.name} (${payment.paymentMode}${payment.referenceNumber ? ' Ref: ' + payment.referenceNumber : ''})`,
      debit: 0,
      credit: numAmount,
      runningBalance: party.outstandingBalance
    });

    // 10. Audit log
    await logAuditEvent({
      sellerId: sellerObjId,
      userId: user?._id || null,
      userName: user?.name || 'System',
      userRole: user?.role || 'SYSTEM',
      action: 'CREATE',
      module: 'ACCOUNTING',
      entityType: 'Payment',
      entityId: payment._id.toString(),
      description: `Recorded receipt voucher ${voucherNumber} for ₹${numAmount} from ${party.name} (Allocated: ₹${totalAllocated}, Advance: ₹${unallocatedAmount}, GL: ${voucher.voucherNumber})`,
      ipAddress
    });

    return {
      payment,
      voucher,
      allocatedCount: resolvedAllocations.length,
      totalAllocated,
      unallocatedAmount
    };
  } catch (error) {
    if (createdPaymentId) {
      await Payment.deleteOne({ _id: createdPaymentId }).catch(() => {});
    }
    throw error;
  }
}

/**
 * Cancels and reverses a previously recorded Distributor payment receipt.
 * Restores all linked invoice balances, restores Party outstandingBalance,
 * creates a compensating PartyLedger reversal entry, and posts a balanced double-entry reversal voucher.
 * @param {Object} params
 * @returns {Promise<Object>}
 */
export async function cancelDistributorPayment({
  companySellerId,
  partyId,
  paymentId,
  user = null,
  payload = {},
  ipAddress = ''
}) {
  if (!partyId || !mongoose.Types.ObjectId.isValid(partyId)) {
    throw ApiError.badRequest('Invalid distributor partyId format.');
  }
  if (!paymentId || !mongoose.Types.ObjectId.isValid(paymentId)) {
    throw ApiError.badRequest('Invalid paymentId format.');
  }

  const sellerObjId = new mongoose.Types.ObjectId(companySellerId);
  const partyObjId = new mongoose.Types.ObjectId(partyId);
  const paymentObjId = new mongoose.Types.ObjectId(paymentId);

  const { reason } = payload;
  if (!reason || typeof reason !== 'string' || !reason.trim()) {
    throw ApiError.badRequest('Mandatory cancellation reason is required.');
  }
  const cleanReason = reason.trim();

  const party = await Party.findOne({
    _id: partyObjId,
    sellerId: sellerObjId,
    partyType: 'DISTRIBUTOR'
  });

  if (!party) {
    throw ApiError.notFound('Distributor party account not found in Company records.');
  }

  const payment = await Payment.findOne({
    _id: paymentObjId,
    sellerId: sellerObjId,
    partyId: partyObjId
  });

  if (!payment) {
    throw ApiError.notFound('Payment record not found for this Distributor.');
  }

  if (payment.status === 'CANCELLED' || payment.isCancelled) {
    throw ApiError.conflict(
      `Payment voucher ${payment.voucherNumber} has already been cancelled and reversed on ${new Date(payment.cancelledAt || payment.updatedAt).toISOString()}.`
    );
  }

  // 1. Post double-entry reversal voucher (throws on failure -> safe rollback)
  const reversalVoucher = await autoPostPaymentReversalVoucher(payment, cleanReason, user);

  // 2. Restore all linked invoices
  const revertedInvoices = [];
  if (Array.isArray(payment.allocations) && payment.allocations.length > 0) {
    for (const alloc of payment.allocations) {
      const inv = await Invoice.findOne({
        _id: alloc.invoiceId,
        sellerId: sellerObjId,
        partyId: partyObjId
      });
      if (inv) {
        inv.paidAmount = round2(Math.max(0, (inv.paidAmount || 0) - alloc.allocatedAmount));
        inv.dueAmount = round2(Math.max(0, inv.grandTotal - inv.paidAmount - (inv.advanceAdjustedAmount || 0)));
        inv.paymentStatus = inv.dueAmount === 0 ? 'PAID' : inv.paidAmount > 0 ? 'PARTIAL' : 'UNPAID';
        await inv.save();
        revertedInvoices.push({
          invoiceNumber: inv.invoiceNumber,
          restoredDue: inv.dueAmount,
          paymentStatus: inv.paymentStatus
        });
      }
    }
  } else if (payment.invoiceId) {
    // Legacy single invoice reversal
    const singleInv = await Invoice.findOne({
      _id: payment.invoiceId,
      sellerId: sellerObjId,
      partyId: partyObjId
    });
    if (singleInv) {
      const revertAmt = round2(payment.amount - (payment.unallocatedAmount || 0));
      singleInv.paidAmount = round2(Math.max(0, (singleInv.paidAmount || 0) - revertAmt));
      singleInv.dueAmount = round2(Math.max(0, singleInv.grandTotal - singleInv.paidAmount - (singleInv.advanceAdjustedAmount || 0)));
      singleInv.paymentStatus = singleInv.dueAmount === 0 ? 'PAID' : singleInv.paidAmount > 0 ? 'PARTIAL' : 'UNPAID';
      await singleInv.save();
      revertedInvoices.push({
        invoiceNumber: singleInv.invoiceNumber,
        restoredDue: singleInv.dueAmount,
        paymentStatus: singleInv.paymentStatus
      });
    }
  }

  // 3. Restore Party outstanding balance
  party.outstandingBalance = round2((party.outstandingBalance || 0) + payment.amount);
  await party.save();

  // 4. Record PartyLedger reversal entry
  await PartyLedger.create({
    sellerId: sellerObjId,
    partyId: party._id,
    date: new Date(),
    entryType: 'PAYMENT_REVERSAL',
    referenceNumber: reversalVoucher.voucherNumber,
    description: `Payment Reversal for ${payment.voucherNumber}: ${cleanReason}`,
    debit: payment.amount,
    credit: 0,
    runningBalance: party.outstandingBalance
  });

  // 5. Update payment document metadata
  payment.status = 'CANCELLED';
  payment.isCancelled = true;
  payment.cancellationReason = cleanReason;
  payment.cancelledAt = new Date();
  payment.cancelledBy = user?._id || null;
  payment.cancellationVoucherId = reversalVoucher._id;
  payment.cancellationVoucherNumber = reversalVoucher.voucherNumber;
  await payment.save();

  // 6. Audit log
  await logAuditEvent({
    sellerId: sellerObjId,
    userId: user?._id || null,
    userName: user?.name || 'System',
    userRole: user?.role || 'SYSTEM',
    action: 'CANCEL',
    module: 'ACCOUNTING',
    entityType: 'Payment',
    entityId: payment._id.toString(),
    description: `Cancelled and reversed receipt ${payment.voucherNumber} for ₹${payment.amount} (${party.name}, Reversal GL: ${reversalVoucher.voucherNumber}). Reason: ${cleanReason}`,
    ipAddress
  });

  return {
    payment,
    reversalVoucher,
    restoredInvoicesCount: revertedInvoices.length,
    restoredInvoices: revertedInvoices,
    restoredOutstandingBalance: party.outstandingBalance
  };
}

/**
 * Retrieves payment, party, and seller documents for generating payment receipt PDF.
 * Validates ownership and tenant isolation.
 * @param {Object} params
 * @returns {Promise<Object>}
 */
export async function getDistributorPaymentForPdf({ companySellerId, partyId, paymentId }) {
  if (!partyId || !mongoose.Types.ObjectId.isValid(partyId)) {
    throw ApiError.badRequest('Invalid distributor partyId format.');
  }
  if (!paymentId || !mongoose.Types.ObjectId.isValid(paymentId)) {
    throw ApiError.badRequest('Invalid paymentId format.');
  }

  const sellerObjId = new mongoose.Types.ObjectId(companySellerId);
  const partyObjId = new mongoose.Types.ObjectId(partyId);
  const paymentObjId = new mongoose.Types.ObjectId(paymentId);

  const party = await Party.findOne({
    _id: partyObjId,
    sellerId: sellerObjId,
    partyType: 'DISTRIBUTOR'
  }).lean();

  if (!party) {
    throw ApiError.notFound('Distributor party account not found in Company records.');
  }

  const payment = await Payment.findOne({
    _id: paymentObjId,
    sellerId: sellerObjId,
    partyId: partyObjId
  }).populate('invoiceId', 'invoiceNumber grandTotal dueAmount invoiceDate');

  if (!payment) {
    throw ApiError.notFound('Payment record not found for this Distributor.');
  }

  const seller = await Seller.findById(sellerObjId).lean();

  return { payment, party, seller };
}

