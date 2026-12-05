import mongoose from 'mongoose';
import { Party } from '../models/Party.js';
import { Seller } from '../models/Seller.js';
import { SalesOrder } from '../models/SalesOrder.js';
import { Invoice } from '../models/Invoice.js';
import { Payment } from '../models/Payment.js';
import { PartyLedger } from '../models/PartyLedger.js';
import { ApiError } from '../utils/apiError.js';
import {
  parseDateBound,
  buildPartyStatement,
  getBalanceStatus,
  round2
} from '../controllers/ledgerController.js';
import { streamInvoicePdf } from './pdfInvoiceService.js';

/**
 * Idempotently resolves or provisions a tenant-local Party record inside Company books
 * representing the verified Distributor Seller.
 * @param {ObjectId|string} companySellerId
 * @param {Object} distributorSeller
 * @returns {Promise<Party>}
 */
export async function resolveOrCreateCompanyDistributorParty(companySellerId, distributorSeller) {
  if (!distributorSeller || !distributorSeller._id) {
    throw ApiError.badRequest('Valid distributor seller document is required');
  }

  const sellerObjId = new mongoose.Types.ObjectId(companySellerId);
  const distObjId = new mongoose.Types.ObjectId(distributorSeller._id);

  // 1. Look up by sellerId + linkedSellerId
  let party = await Party.findOne({
    sellerId: sellerObjId,
    linkedSellerId: distObjId
  });

  if (party) {
    let dirty = false;
    const targetStatus = distributorSeller.status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE';
    if (party.status !== targetStatus) {
      party.status = targetStatus;
      dirty = true;
    }
    if (distributorSeller.businessName && party.name !== distributorSeller.businessName) {
      party.name = distributorSeller.businessName;
      dirty = true;
    }
    if (dirty) {
      await party.save();
    }
    return party;
  }

  // 2. Look up by GSTIN if provided
  if (distributorSeller.gstin) {
    const cleanGstin = String(distributorSeller.gstin).trim().toUpperCase();
    party = await Party.findOne({
      sellerId: sellerObjId,
      gstin: cleanGstin,
      partyType: 'DISTRIBUTOR'
    });

    if (party) {
      party.linkedSellerId = distObjId;
      const targetStatus = distributorSeller.status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE';
      if (party.status !== targetStatus) {
        party.status = targetStatus;
      }
      await party.save();
      return party;
    }
  }

  // 3. Look up by exact name match if existing unlinked DISTRIBUTOR party exists
  if (distributorSeller.businessName) {
    party = await Party.findOne({
      sellerId: sellerObjId,
      name: distributorSeller.businessName.trim(),
      partyType: 'DISTRIBUTOR',
      linkedSellerId: null
    });

    if (party) {
      party.linkedSellerId = distObjId;
      if (distributorSeller.gstin && !party.gstin) {
        party.gstin = String(distributorSeller.gstin).trim().toUpperCase();
      }
      await party.save();
      return party;
    }
  }

  // 4. Provision new Party document under Company books
  return Party.create({
    sellerId: sellerObjId,
    linkedSellerId: distObjId,
    name: distributorSeller.businessName,
    tradeName: distributorSeller.tradeName || distributorSeller.businessName,
    partyType: 'DISTRIBUTOR',
    gstin: distributorSeller.gstin ? String(distributorSeller.gstin).trim().toUpperCase() : '',
    stateCode: distributorSeller.stateCode || '27',
    stateName: distributorSeller.stateName || 'Maharashtra',
    phone: distributorSeller.contact?.phone || '',
    email: distributorSeller.contact?.email || '',
    address: {
      street: distributorSeller.address?.street || '',
      city: distributorSeller.address?.city || '',
      state: distributorSeller.address?.state || distributorSeller.stateName || '',
      pincode: distributorSeller.address?.pincode || ''
    },
    creditLimit: 0,
    outstandingBalance: 0,
    status: distributorSeller.status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE'
  });
}

/**
 * Validates and retrieves the Company's Distributor party.
 * Throws 404 if not found or if party does not belong to company or is not a DISTRIBUTOR.
 */
export async function validateAndGetDistributorParty(companySellerId, partyId) {
  if (!partyId || !mongoose.Types.ObjectId.isValid(partyId)) {
    throw ApiError.badRequest('Invalid distributor partyId format.');
  }

  const party = await Party.findOne({
    _id: partyId,
    sellerId: companySellerId,
    partyType: 'DISTRIBUTOR'
  })
    .populate('linkedSellerId')
    .lean();

  if (!party) {
    throw ApiError.notFound('Distributor not found or access denied for this company account.');
  }

  return party;
}

/**
 * Lists all active Distributors linked to or provisioned in Company books.
 * Automatically synchronizes any approved Distributor Seller accounts.
 */
export async function getDistributor360List(companySellerId, query = {}) {
  const { search } = query;
  const sellerObjId = new mongoose.Types.ObjectId(companySellerId);

  // 1. Sync all active DISTRIBUTOR sellers into Company books
  const activeDistributorSellers = await Seller.find({
    sellerType: 'DISTRIBUTOR',
    status: 'ACTIVE'
  }).lean();

  for (const distSeller of activeDistributorSellers) {
    try {
      await resolveOrCreateCompanyDistributorParty(sellerObjId, distSeller);
    } catch (err) {
      // Continue sync even if individual party has duplicate gstin or minor conflict
    }
  }

  // 2. Fetch all Company parties with partyType = 'DISTRIBUTOR'
  const partyFilter = {
    sellerId: sellerObjId,
    partyType: 'DISTRIBUTOR',
    status: 'ACTIVE'
  };

  if (search && String(search).trim()) {
    const clean = String(search).trim();
    partyFilter.$or = [
      { name: { $regex: clean, $options: 'i' } },
      { tradeName: { $regex: clean, $options: 'i' } },
      { gstin: { $regex: clean, $options: 'i' } },
      { phone: { $regex: clean, $options: 'i' } },
      { 'address.city': { $regex: clean, $options: 'i' } }
    ];
  }

  const parties = await Party.find(partyFilter)
    .populate('linkedSellerId', 'businessName tradeName gstin pan contact address bankDetails status createdAt')
    .sort({ name: 1 })
    .lean();

  const partyIds = parties.map((p) => p._id);

  // 3. Batch aggregate active invoices and orders for performance
  const [invoiceAgg, orderAgg] = await Promise.all([
    Invoice.aggregate([
      {
        $match: {
          sellerId: sellerObjId,
          partyId: { $in: partyIds },
          status: 'ACTIVE'
        }
      },
      {
        $group: {
          _id: '$partyId',
          totalInvoices: { $sum: 1 },
          totalInvoicedAmount: { $sum: '$grandTotal' },
          totalPaid: { $sum: '$paidAmount' },
          totalDue: { $sum: '$dueAmount' }
        }
      }
    ]),
    SalesOrder.aggregate([
      {
        $match: {
          sellerId: sellerObjId,
          partyId: { $in: partyIds }
        }
      },
      {
        $group: {
          _id: '$partyId',
          totalOrders: { $sum: 1 },
          totalOrderAmount: { $sum: '$grandTotal' }
        }
      }
    ])
  ]);

  const invoiceMap = new Map();
  for (const inv of invoiceAgg) {
    invoiceMap.set(String(inv._id), inv);
  }

  const orderMap = new Map();
  for (const ord of orderAgg) {
    orderMap.set(String(ord._id), ord);
  }

  const distributors = parties.map((p) => {
    const pIdStr = String(p._id);
    const invStats = invoiceMap.get(pIdStr) || {};
    const ordStats = orderMap.get(pIdStr) || {};
    const linkedSeller = p.linkedSellerId || {};

    return {
      partyId: p._id,
      linkedSellerId: linkedSeller._id || null,
      name: p.name,
      tradeName: p.tradeName || p.name,
      partyType: p.partyType,
      gstin: p.gstin || linkedSeller.gstin || '',
      pan: linkedSeller.pan || (p.gstin && p.gstin.length >= 12 ? p.gstin.slice(2, 12) : ''),
      stateCode: p.stateCode || linkedSeller.stateCode || '27',
      stateName: p.stateName || linkedSeller.stateName || 'Maharashtra',
      city: p.address?.city || linkedSeller.address?.city || '',
      phone: p.phone || linkedSeller.contact?.phone || '',
      email: p.email || linkedSeller.contact?.email || '',
      creditLimit: Number(p.creditLimit) || 0,
      outstandingBalance: round2(p.outstandingBalance || 0),
      balanceType: getBalanceStatus(p.outstandingBalance),
      totalOrders: ordStats.totalOrders || 0,
      totalOrderAmount: round2(ordStats.totalOrderAmount || 0),
      totalInvoices: invStats.totalInvoices || 0,
      totalInvoicedAmount: round2(invStats.totalInvoicedAmount || 0),
      totalPaidAmount: round2(invStats.totalPaid || 0),
      totalDueAmount: round2(invStats.totalDue || 0),
      status: p.status,
      createdAt: p.createdAt
    };
  });

  return {
    totalCount: distributors.length,
    distributors
  };
}

/**
 * Returns consolidated Distributor 360° KPI summary, metrics, and recent activity.
 */
export async function getDistributor360Summary(companySellerId, partyId, options = {}) {
  const party = await validateAndGetDistributorParty(companySellerId, partyId);
  const sellerObjId = new mongoose.Types.ObjectId(companySellerId);
  const partyObjId = new mongoose.Types.ObjectId(party._id);

  const { fromDate, toDate } = options;
  const startBound = parseDateBound(fromDate, false);
  const endBound = parseDateBound(toDate, true);

  if (fromDate && !startBound) {
    throw ApiError.badRequest('Invalid fromDate format. Use YYYY-MM-DD.');
  }
  if (toDate && !endBound) {
    throw ApiError.badRequest('Invalid toDate format. Use YYYY-MM-DD.');
  }
  if (startBound && endBound && startBound > endBound) {
    throw ApiError.badRequest('fromDate cannot be later than toDate.');
  }

  // 1. Sales Orders Query
  const orderQuery = { sellerId: sellerObjId, partyId: partyObjId };
  if (startBound || endBound) {
    orderQuery.orderDate = {};
    if (startBound) orderQuery.orderDate.$gte = startBound;
    if (endBound) orderQuery.orderDate.$lte = endBound;
  }

  const orders = await SalesOrder.find(orderQuery)
    .sort({ orderDate: -1, createdAt: -1 })
    .lean();

  let ordersTotalAmount = 0;
  let pendingOrdersCount = 0;
  let confirmedOrdersCount = 0;
  let dispatchedOrdersCount = 0;
  let closedOrdersCount = 0;
  let cancelledOrdersCount = 0;
  let totalOrderedUnits = 0;
  let totalDispatchedUnits = 0;

  for (const o of orders) {
    ordersTotalAmount = round2(ordersTotalAmount + (Number(o.grandTotal) || 0));

    if (o.status === 'PENDING') pendingOrdersCount++;
    else if (o.status === 'CONFIRMED') confirmedOrdersCount++;
    else if (o.status === 'DISPATCHED') dispatchedOrdersCount++;
    else if (o.status === 'CLOSED') closedOrdersCount++;
    else if (o.status === 'CANCELLED') cancelledOrdersCount++;

    if (o.status !== 'CANCELLED') {
      const orderLinesQty = (o.items || []).reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);
      totalOrderedUnits += orderLinesQty;

      if (o.status === 'DISPATCHED' || o.status === 'CLOSED' || o.convertedInvoiceId) {
        totalDispatchedUnits += orderLinesQty;
      }
    }
  }

  const pendingDispatchUnits = Math.max(0, totalOrderedUnits - totalDispatchedUnits);
  const fulfillmentRate =
    totalOrderedUnits > 0 ? round2((totalDispatchedUnits / totalOrderedUnits) * 100) : 100;

  // 2. Invoices Query (Active tax invoices only)
  const invoiceQuery = {
    sellerId: sellerObjId,
    partyId: partyObjId,
    status: 'ACTIVE'
  };
  if (startBound || endBound) {
    invoiceQuery.invoiceDate = {};
    if (startBound) invoiceQuery.invoiceDate.$gte = startBound;
    if (endBound) invoiceQuery.invoiceDate.$lte = endBound;
  }

  const invoices = await Invoice.find(invoiceQuery)
    .sort({ invoiceDate: -1, createdAt: -1 })
    .lean();

  let invoicesTaxableAmount = 0;
  let invoicesCgst = 0;
  let invoicesSgst = 0;
  let invoicesIgst = 0;
  let invoicesTotalTax = 0;
  let invoicesGrandTotal = 0;
  let invoicesPaidAmount = 0;
  let invoicesDueAmount = 0;
  let paidInvoicesCount = 0;
  let partialInvoicesCount = 0;
  let unpaidInvoicesCount = 0;

  for (const inv of invoices) {
    invoicesTaxableAmount = round2(invoicesTaxableAmount + (Number(inv.totalTaxableAmount) || 0));
    invoicesCgst = round2(invoicesCgst + (Number(inv.totalCgst) || 0));
    invoicesSgst = round2(invoicesSgst + (Number(inv.totalSgst) || 0));
    invoicesIgst = round2(invoicesIgst + (Number(inv.totalIgst) || 0));
    invoicesTotalTax = round2(invoicesTotalTax + (Number(inv.totalTax) || 0));
    invoicesGrandTotal = round2(invoicesGrandTotal + (Number(inv.grandTotal) || 0));
    invoicesPaidAmount = round2(invoicesPaidAmount + (Number(inv.paidAmount) || 0));
    invoicesDueAmount = round2(invoicesDueAmount + (Number(inv.dueAmount) || 0));

    if (inv.paymentStatus === 'PAID') paidInvoicesCount++;
    else if (inv.paymentStatus === 'PARTIAL') partialInvoicesCount++;
    else unpaidInvoicesCount++;
  }

  // 3. Payments Query
  const paymentQuery = { sellerId: sellerObjId, partyId: partyObjId };
  if (startBound || endBound) {
    paymentQuery.paymentDate = {};
    if (startBound) paymentQuery.paymentDate.$gte = startBound;
    if (endBound) paymentQuery.paymentDate.$lte = endBound;
  }

  const payments = await Payment.find(paymentQuery)
    .sort({ paymentDate: -1, createdAt: -1 })
    .lean();

  let paymentsTotalAmount = 0;
  const paymentModeMap = {};

  for (const pay of payments) {
    const amt = Number(pay.amount) || 0;
    paymentsTotalAmount = round2(paymentsTotalAmount + amt);
    const mode = pay.paymentMode || 'OTHER';
    paymentModeMap[mode] = round2((paymentModeMap[mode] || 0) + amt);
  }

  // 4. Authoritative Outstanding & Credit Checks
  const authoritativeOutstanding = round2(party.outstandingBalance || 0);
  const creditLimit = Number(party.creditLimit) || 0;
  const creditLimitRemaining = Math.max(0, round2(creditLimit - Math.max(0, authoritativeOutstanding)));

  // 5. Recent 5 Orders and Recent 5 Invoices
  const recentOrders = orders.slice(0, 5).map((o) => ({
    _id: o._id,
    orderNumber: o.orderNumber,
    orderDate: o.orderDate,
    expectedDeliveryDate: o.expectedDeliveryDate,
    status: o.status,
    grandTotal: round2(o.grandTotal || 0),
    advancePaid: round2(o.advancePaid || 0),
    itemsCount: (o.items || []).length,
    convertedInvoiceId: o.convertedInvoiceId
  }));

  const recentInvoices = invoices.slice(0, 5).map((inv) => ({
    _id: inv._id,
    invoiceNumber: inv.invoiceNumber,
    invoiceDate: inv.invoiceDate,
    grandTotal: round2(inv.grandTotal || 0),
    paidAmount: round2(inv.paidAmount || 0),
    dueAmount: round2(inv.dueAmount || 0),
    paymentStatus: inv.paymentStatus,
    isInterState: inv.isInterState,
    itemsCount: (inv.items || []).length
  }));

  const linkedSeller = party.linkedSellerId || {};

  return {
    distributor: {
      partyId: party._id,
      linkedSellerId: linkedSeller._id || null,
      name: party.name,
      tradeName: party.tradeName || party.name,
      partyType: party.partyType,
      gstin: party.gstin || linkedSeller.gstin || '',
      pan: linkedSeller.pan || (party.gstin && party.gstin.length >= 12 ? party.gstin.slice(2, 12) : ''),
      stateCode: party.stateCode || linkedSeller.stateCode || '27',
      stateName: party.stateName || linkedSeller.stateName || 'Maharashtra',
      city: party.address?.city || linkedSeller.address?.city || '',
      phone: party.phone || linkedSeller.contact?.phone || '',
      email: party.email || linkedSeller.contact?.email || '',
      address: party.address || linkedSeller.address || {},
      bankDetails: linkedSeller.bankDetails || null,
      creditLimit,
      creditPeriodDays: party.creditPeriodDays ?? 30,
      creditStatus: party.creditStatus || 'ACTIVE',
      creditStatusReason: party.creditStatusReason || '',
      outstandingBalance: authoritativeOutstanding,
      balanceType: getBalanceStatus(authoritativeOutstanding),
      status: party.status,
      createdAt: party.createdAt
    },
    filter: {
      fromDate: fromDate || null,
      toDate: toDate || null
    },
    orders: {
      totalCount: orders.length,
      totalAmount: ordersTotalAmount,
      pendingCount: pendingOrdersCount,
      confirmedCount: confirmedOrdersCount,
      dispatchedCount: dispatchedOrdersCount,
      closedCount: closedOrdersCount,
      cancelledCount: cancelledOrdersCount
    },
    dispatch: {
      totalDispatchedOrders: dispatchedOrdersCount + closedOrdersCount,
      totalOrderedUnits,
      totalDispatchedUnits,
      pendingDispatchUnits,
      fulfillmentRate
    },
    invoices: {
      totalCount: invoices.length,
      totalTaxableAmount: invoicesTaxableAmount,
      totalCgst: invoicesCgst,
      totalSgst: invoicesSgst,
      totalIgst: invoicesIgst,
      totalTax: invoicesTotalTax,
      grandTotal: invoicesGrandTotal,
      paidAmount: invoicesPaidAmount,
      dueAmount: invoicesDueAmount,
      paidInvoicesCount,
      partialInvoicesCount,
      unpaidInvoicesCount
    },
    payments: {
      totalReceipts: payments.length,
      totalPaidAmount: paymentsTotalAmount,
      byMode: paymentModeMap,
      recentPayments: payments.slice(0, 5).map((p) => ({
        _id: p._id,
        voucherNumber: p.voucherNumber,
        amount: round2(p.amount || 0),
        paymentMode: p.paymentMode,
        paymentDate: p.paymentDate,
        referenceNumber: p.referenceNumber || '',
        invoiceId: p.invoiceId || null
      }))
    },
    accounting: {
      authoritativeOutstanding,
      balanceType: getBalanceStatus(authoritativeOutstanding),
      creditLimit,
      creditLimitRemaining
    },
    recentOrders,
    recentInvoices
  };
}

/**
 * Returns aggregated Product, Shade, and Pack Size-wise purchase history for a Distributor.
 */
export async function getDistributor360Products(companySellerId, partyId, options = {}) {
  const party = await validateAndGetDistributorParty(companySellerId, partyId);
  const sellerObjId = new mongoose.Types.ObjectId(companySellerId);
  const partyObjId = new mongoose.Types.ObjectId(party._id);

  const { fromDate, toDate, search, sortBy = 'quantity' } = options;
  const startBound = parseDateBound(fromDate, false);
  const endBound = parseDateBound(toDate, true);

  if (fromDate && !startBound) {
    throw ApiError.badRequest('Invalid fromDate format. Use YYYY-MM-DD.');
  }
  if (toDate && !endBound) {
    throw ApiError.badRequest('Invalid toDate format. Use YYYY-MM-DD.');
  }
  if (startBound && endBound && startBound > endBound) {
    throw ApiError.badRequest('fromDate cannot be later than toDate.');
  }

  const invoiceQuery = {
    sellerId: sellerObjId,
    partyId: partyObjId,
    status: 'ACTIVE'
  };
  if (startBound || endBound) {
    invoiceQuery.invoiceDate = {};
    if (startBound) invoiceQuery.invoiceDate.$gte = startBound;
    if (endBound) invoiceQuery.invoiceDate.$lte = endBound;
  }

  const invoices = await Invoice.find(invoiceQuery)
    .select('invoiceNumber invoiceDate items isInterState')
    .sort({ invoiceDate: -1 })
    .lean();

  const variantMap = new Map();
  const distinctProductIds = new Set();

  for (const inv of invoices) {
    const invDate = inv.invoiceDate;
    const invNumber = inv.invoiceNumber;

    for (const item of inv.items || []) {
      const prodIdStr = String(item.productId);
      distinctProductIds.add(prodIdStr);

      const shadeCode = String(item.shadeCode || '').trim();
      const shadeName = String(item.shadeName || '').trim();
      const packSize = String(item.packSize || '').trim();
      const key = `${prodIdStr}_${shadeCode}_${packSize}`;

      const qty = Number(item.quantity) || 0;
      const taxable = Number(item.taxableAmount) || 0;
      const cgst = Number(item.cgstAmount) || 0;
      const sgst = Number(item.sgstAmount) || 0;
      const igst = Number(item.igstAmount) || 0;
      const total = Number(item.totalAmount) || 0;

      if (!variantMap.has(key)) {
        variantMap.set(key, {
          productId: item.productId,
          productName: item.productName || 'Paint Item',
          shadeCode,
          shadeName,
          packSize,
          hsnCode: item.hsnCode || '3209',
          totalQuantity: 0,
          totalTaxableAmount: 0,
          totalCgst: 0,
          totalSgst: 0,
          totalIgst: 0,
          totalAmount: 0,
          invoicesCount: 0,
          invoiceNumbers: new Set(),
          lastInvoiceDate: invDate,
          lastInvoiceNumber: invNumber,
          lastBatchNumber: item.batchNumber || ''
        });
      }

      const rec = variantMap.get(key);
      rec.totalQuantity += qty;
      rec.totalTaxableAmount = round2(rec.totalTaxableAmount + taxable);
      rec.totalCgst = round2(rec.totalCgst + cgst);
      rec.totalSgst = round2(rec.totalSgst + sgst);
      rec.totalIgst = round2(rec.totalIgst + igst);
      rec.totalAmount = round2(rec.totalAmount + total);
      rec.invoiceNumbers.add(invNumber);

      if (!rec.lastInvoiceDate || new Date(invDate) > new Date(rec.lastInvoiceDate)) {
        rec.lastInvoiceDate = invDate;
        rec.lastInvoiceNumber = invNumber;
        if (item.batchNumber) rec.lastBatchNumber = item.batchNumber;
      }
    }
  }

  let aggregatedList = Array.from(variantMap.values()).map((v) => {
    const avgRate = v.totalQuantity > 0 ? round2(v.totalTaxableAmount / v.totalQuantity) : 0;
    return {
      productId: v.productId,
      productName: v.productName,
      shadeCode: v.shadeCode,
      shadeName: v.shadeName,
      packSize: v.packSize,
      hsnCode: v.hsnCode,
      totalQuantity: v.totalQuantity,
      averageUnitPrice: avgRate,
      totalTaxableAmount: v.totalTaxableAmount,
      totalCgst: v.totalCgst,
      totalSgst: v.totalSgst,
      totalIgst: v.totalIgst,
      totalTax: round2(v.totalCgst + v.totalSgst + v.totalIgst),
      totalAmount: v.totalAmount,
      invoicesCount: v.invoiceNumbers.size,
      lastInvoiceDate: v.lastInvoiceDate,
      lastInvoiceNumber: v.lastInvoiceNumber,
      lastBatchNumber: v.lastBatchNumber
    };
  });

  // Filter by search string if provided
  if (search && String(search).trim()) {
    const q = String(search).trim().toLowerCase();
    aggregatedList = aggregatedList.filter(
      (it) =>
        it.productName.toLowerCase().includes(q) ||
        it.shadeCode.toLowerCase().includes(q) ||
        it.shadeName.toLowerCase().includes(q) ||
        it.packSize.toLowerCase().includes(q)
    );
  }

  // Sort
  if (sortBy === 'amount') {
    aggregatedList.sort((a, b) => b.totalAmount - a.totalAmount);
  } else if (sortBy === 'name') {
    aggregatedList.sort((a, b) => a.productName.localeCompare(b.productName));
  } else {
    // Default by quantity
    aggregatedList.sort((a, b) => b.totalQuantity - a.totalQuantity);
  }

  let overallUnits = 0;
  let overallTaxable = 0;
  let overallTax = 0;
  let overallSpend = 0;

  for (const it of aggregatedList) {
    overallUnits += it.totalQuantity;
    overallTaxable = round2(overallTaxable + it.totalTaxableAmount);
    overallTax = round2(overallTax + it.totalTax);
    overallSpend = round2(overallSpend + it.totalAmount);
  }

  return {
    distributor: {
      partyId: party._id,
      name: party.name,
      tradeName: party.tradeName || party.name,
      gstin: party.gstin || ''
    },
    filter: {
      fromDate: fromDate || null,
      toDate: toDate || null,
      search: search || null,
      sortBy
    },
    summary: {
      totalDistinctProducts: distinctProductIds.size,
      totalDistinctVariants: aggregatedList.length,
      totalUnitsPurchased: overallUnits,
      totalTaxableValue: overallTaxable,
      totalTax: overallTax,
      totalSpend: overallSpend
    },
    products: aggregatedList
  };
}

/**
 * Returns detailed Distributor Ledger statement for the selected date range.
 * Reuses buildPartyStatement for 100% accounting accuracy.
 */
export async function getDistributor360Ledger(companySellerId, partyId, options = {}) {
  const party = await validateAndGetDistributorParty(companySellerId, partyId);
  const sellerObjId = new mongoose.Types.ObjectId(companySellerId);
  const partyObjId = new mongoose.Types.ObjectId(party._id);

  const { fromDate, toDate } = options;
  const startBound = parseDateBound(fromDate, false);
  const endBound = parseDateBound(toDate, true);

  if (fromDate && !startBound) {
    throw ApiError.badRequest('Invalid fromDate format. Use YYYY-MM-DD.');
  }
  if (toDate && !endBound) {
    throw ApiError.badRequest('Invalid toDate format. Use YYYY-MM-DD.');
  }
  if (startBound && endBound && startBound > endBound) {
    throw ApiError.badRequest('fromDate cannot be later than toDate.');
  }

  const allEntries = await PartyLedger.find({
    sellerId: sellerObjId,
    partyId: partyObjId
  })
    .sort({ date: 1, createdAt: 1 })
    .lean();

  const statement = buildPartyStatement(party, allEntries, startBound, endBound);

  return {
    party: {
      id: party._id,
      name: party.name,
      tradeName: party.tradeName || '',
      partyType: party.partyType,
      gstin: party.gstin || '',
      stateName: party.stateName || '',
      phone: party.phone || '',
      creditLimit: party.creditLimit || 0,
      outstandingBalance: round2(party.outstandingBalance || 0)
    },
    summary: {
      openingBalance: statement.openingBalance,
      openingBalanceType: getBalanceStatus(statement.openingBalance),
      totalDebit: statement.totalDebit,
      totalCredit: statement.totalCredit,
      closingBalance: statement.closingBalance,
      closingBalanceType: statement.balanceType,
      entryCount: statement.entryCount,
      fromDate: fromDate || null,
      toDate: toDate || null
    },
    entries: statement.entries
  };
}

/**
 * Streams the GST Tax Invoice PDF for an invoice belonging to this Distributor.
 */
export async function streamDistributorInvoicePdf(companySellerId, partyId, invoiceId, res) {
  const party = await validateAndGetDistributorParty(companySellerId, partyId);

  if (!invoiceId || !mongoose.Types.ObjectId.isValid(invoiceId)) {
    throw ApiError.badRequest('Invalid invoice ID format.');
  }

  const invoice = await Invoice.findOne({
    _id: invoiceId,
    sellerId: companySellerId,
    partyId: party._id
  })
    .populate('partyId')
    .populate('sellerId');

  if (!invoice) {
    throw ApiError.notFound('Tax Invoice not found for this distributor.');
  }

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="Invoice-${invoice.invoiceNumber}.pdf"`);

  streamInvoicePdf(invoice, res);
}
