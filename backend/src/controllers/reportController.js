import { Invoice } from '../models/Invoice.js';
import { Purchase } from '../models/Purchase.js';
import { Party } from '../models/Party.js';
import { Product } from '../models/Product.js';
import { InventoryBatch } from '../models/InventoryBatch.js';
import { Payment } from '../models/Payment.js';
import { BankAccount } from '../models/BankAccount.js';
import { Seller } from '../models/Seller.js';
import { SELLER_TYPES } from '../constants/roles.js';
import { ApiResponse } from '../utils/apiResponse.js';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DEFAULT_REORDER_LEVEL = 5;
const CUSTOMER_PARTY_TYPES = [
  'CUSTOMER',
  'RETAILER',
  'PAINT_SHOP',
  'CONTRACTOR',
  'PAINTER',
  'OTHER',
];
const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function getIstDateParts(date = new Date()) {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    dayOfWeek: shifted.getUTCDay(),
    dateKey: shifted.toISOString().slice(0, 10),
  };
}

function getIstDayStartUtc(year, month, day) {
  return new Date(Date.UTC(year, month, day, 0, 0, 0, 0) - IST_OFFSET_MS);
}

function resolveBatchUnitValuation(batch, sellerType) {
  const directUnitCost = Number(batch.unitCost) || 0;
  if (directUnitCost > 0) {
    return directUnitCost;
  }
  const directCostPrice = Number(batch.costPrice) || 0;
  if (directCostPrice > 0) {
    return directCostPrice;
  }

  const product = batch.productId;
  if (product && Array.isArray(product.packSizes) && product.packSizes.length > 0) {
    const matchedPack =
      product.packSizes.find(
        (ps) => String(ps.size || '').trim().toLowerCase() === String(batch.packSize || '').trim().toLowerCase(),
      ) || product.packSizes[0];

    if (matchedPack) {
      if (sellerType === SELLER_TYPES.DISTRIBUTOR) {
        return (
          Number(matchedPack.distributorPrice) ||
          Number(matchedPack.dealerPrice) ||
          Number(matchedPack.retailPrice) ||
          Number(matchedPack.mrp) ||
          0
        );
      }
      if (sellerType === SELLER_TYPES.DEALER) {
        return (
          Number(matchedPack.dealerPrice) ||
          Number(matchedPack.retailPrice) ||
          Number(matchedPack.mrp) ||
          Number(matchedPack.distributorPrice) ||
          0
        );
      }
      return (
        Number(matchedPack.retailPrice) ||
        Number(matchedPack.mrp) ||
        Number(matchedPack.distributorPrice) ||
        0
      );
    }
  }

  return 0;
}

export const getDashboardSummary = async (req, res, next) => {
  try {
    const sellerId = req.sellerId;
    const sellerType = req.seller?.sellerType || null;
    const isDistributor = sellerType === SELLER_TYPES.DISTRIBUTOR;

    // Exact IST (Asia/Kolkata) calendar boundaries
    const now = new Date();
    const istNow = getIstDateParts(now);
    const startOfToday = getIstDayStartUtc(istNow.year, istNow.month, istNow.day);
    const endOfToday = getIstDayStartUtc(istNow.year, istNow.month, istNow.day + 1);
    const startOfMonth = getIstDayStartUtc(istNow.year, istNow.month, 1);
    const sevenDaysStart = getIstDayStartUtc(istNow.year, istNow.month, istNow.day - 6);

    // 1. Active Sales Aggregates (All time, Today IST, This Month IST) — CANCELLED excluded
    const [salesAllTime, salesToday, salesMonth] = await Promise.all([
      Invoice.aggregate([
        { $match: { sellerId, status: 'ACTIVE' } },
        {
          $group: {
            _id: null,
            totalSales: { $sum: '$grandTotal' },
            totalTaxable: { $sum: '$totalTaxableAmount' },
            totalTax: { $sum: '$totalTax' },
            count: { $sum: 1 },
            paidAmount: { $sum: '$paidAmount' },
            dueAmount: { $sum: '$dueAmount' }
          }
        }
      ]),
      Invoice.aggregate([
        {
          $match: {
            sellerId,
            status: 'ACTIVE',
            invoiceDate: { $gte: startOfToday, $lt: endOfToday }
          }
        },
        { $group: { _id: null, total: { $sum: '$grandTotal' }, count: { $sum: 1 } } }
      ]),
      Invoice.aggregate([
        { $match: { sellerId, status: 'ACTIVE', invoiceDate: { $gte: startOfMonth } } },
        { $group: { _id: null, total: { $sum: '$grandTotal' }, count: { $sum: 1 } } }
      ])
    ]);

    // 2. Purchases Aggregates (All time, Today IST, This Month IST)
    const [purchasesAllTime, purchasesToday, purchasesMonth] = await Promise.all([
      Purchase.aggregate([
        { $match: { sellerId } },
        { $group: { _id: null, totalPurchases: { $sum: '$grandTotal' }, count: { $sum: 1 } } }
      ]),
      Purchase.aggregate([
        { $match: { sellerId, purchaseDate: { $gte: startOfToday, $lt: endOfToday } } },
        { $group: { _id: null, total: { $sum: '$grandTotal' }, count: { $sum: 1 } } }
      ]),
      Purchase.aggregate([
        { $match: { sellerId, purchaseDate: { $gte: startOfMonth } } },
        { $group: { _id: null, total: { $sum: '$grandTotal' }, count: { $sum: 1 } } }
      ])
    ]);

    // 3. Parties: Receivables, Payables, Customers, Suppliers & Assigned Dealers (Distributor only)
    const [parties, assignedDealersCount] = await Promise.all([
      Party.find({ sellerId, status: 'ACTIVE' }).select('partyType outstandingBalance').lean(),
      isDistributor
        ? Seller.countDocuments({
            sellerType: SELLER_TYPES.DEALER,
            parentDistributorId: sellerId,
            status: 'ACTIVE'
          })
        : Promise.resolve(null)
    ]);

    let totalReceivables = 0;
    let totalPayables = 0;
    let totalCustomers = 0;
    let totalSuppliers = 0;

    parties.forEach((p) => {
      const bal = Number(p.outstandingBalance) || 0;
      if (bal > 0) {
        totalReceivables += bal;
      } else if (bal < 0) {
        totalPayables += Math.abs(bal);
      }

      if (p.partyType === 'SUPPLIER') {
        totalSuppliers += 1;
      } else if (CUSTOMER_PARTY_TYPES.includes(p.partyType)) {
        totalCustomers += 1;
      }
    });

    // 4. Cash, Bank, and UPI Balances
    const [bankAccounts, cashPayments, cashInvoiceAgg, upiAgg, upiInvoiceAgg] = await Promise.all([
      BankAccount.find({ sellerId, status: 'ACTIVE' }).select('currentBalance').lean(),
      Payment.aggregate([
        { $match: { sellerId, paymentMode: 'CASH' } },
        {
          $group: {
            _id: '$paymentType',
            total: { $sum: '$amount' }
          }
        }
      ]),
      Invoice.aggregate([
        { $match: { sellerId, status: 'ACTIVE', paymentMode: 'CASH' } },
        { $group: { _id: null, total: { $sum: '$paidAmount' } } }
      ]),
      Payment.aggregate([
        { $match: { sellerId, paymentMode: 'UPI', paymentType: 'RECEIPT' } },
        { $group: { _id: null, total: { $sum: '$amount' } } }
      ]),
      Invoice.aggregate([
        { $match: { sellerId, status: 'ACTIVE', paymentMode: 'UPI' } },
        { $group: { _id: null, total: { $sum: '$paidAmount' } } }
      ])
    ]);

    const bankBalance = bankAccounts.reduce((sum, b) => sum + (Number(b.currentBalance) || 0), 0);

    let cashReceipts = 0;
    let cashDisbursements = 0;
    cashPayments.forEach((cp) => {
      if (cp._id === 'RECEIPT') cashReceipts += cp.total;
      if (cp._id === 'PAYMENT') cashDisbursements += cp.total;
    });

    const cashFromInvoices = cashInvoiceAgg[0]?.total || 0;
    const cashInHand = Math.max(0, cashReceipts + cashFromInvoices - cashDisbursements);
    const upiCollections = (upiAgg[0]?.total || 0) + (upiInvoiceAgg[0]?.total || 0);

    // 5. Inventory Stock Units, Valuation & Low Stock Items (single pass over tenant batches, no double counting)
    const [totalProducts, batches] = await Promise.all([
      Product.countDocuments({ sellerId, status: 'ACTIVE' }),
      InventoryBatch.find({ sellerId, status: { $ne: 'EXPIRED' } })
        .populate('productId', 'name brand category packSizes')
        .lean()
    ]);

    let availableStockUnits = 0;
    let availableStockValue = 0;
    const lowStockCandidates = [];

    batches.forEach((batch) => {
      const qty = Math.max(0, Number(batch.availableQuantity) || 0);
      availableStockUnits += qty;
      if (qty > 0) {
        const unitVal = resolveBatchUnitValuation(batch, sellerType);
        availableStockValue += qty * unitVal;
      }
      if (qty <= DEFAULT_REORDER_LEVEL) {
        lowStockCandidates.push({
          _id: batch._id,
          productId: batch.productId?._id || batch.productId || null,
          productName: batch.productId?.name || 'Paint Item',
          brand: batch.productId?.brand || '',
          packSize: batch.packSize || '',
          batchNumber: batch.batchNumber || '',
          availableQuantity: qty,
          reorderLevel: DEFAULT_REORDER_LEVEL,
          status: qty === 0 ? 'OUT_OF_STOCK' : 'LOW_STOCK'
        });
      }
    });

    lowStockCandidates.sort((a, b) => a.availableQuantity - b.availableQuantity);
    const lowStockCount = lowStockCandidates.length;
    const lowStockItems = lowStockCandidates.slice(0, 5);

    // 6. Last 7 Days Sales Trend grouped strictly in Asia/Kolkata (IST)
    const salesTrendAgg = await Invoice.aggregate([
      { $match: { sellerId, status: 'ACTIVE', invoiceDate: { $gte: sevenDaysStart } } },
      {
        $group: {
          _id: {
            $dateToString: {
              format: '%Y-%m-%d',
              date: '$invoiceDate',
              timezone: 'Asia/Kolkata'
            }
          },
          totalSales: { $sum: '$grandTotal' },
          count: { $sum: 1 }
        }
      },
      { $sort: { _id: 1 } }
    ]);

    const salesChart = [];
    for (let i = 6; i >= 0; i--) {
      const dayDate = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const parts = getIstDateParts(dayDate);
      const found = salesTrendAgg.find((s) => s._id === parts.dateKey);
      salesChart.push({
        date: parts.dateKey,
        day: DAYS_SHORT[parts.dayOfWeek],
        amount: found ? Number(found.totalSales.toFixed(2)) : 0,
        count: found ? found.count : 0
      });
    }

    // 7. Top Customers, Top Products, Recent Active Invoices & Recent Payment Transactions
    const [topCustomersAgg, topProductsAgg, recentInvoices, recentTransactions] = await Promise.all([
      Invoice.aggregate([
        { $match: { sellerId, status: 'ACTIVE' } },
        {
          $group: {
            _id: '$partyId',
            totalAmount: { $sum: '$grandTotal' },
            invoiceCount: { $sum: 1 },
            customerName: { $first: '$buyerDetails.name' }
          }
        },
        { $sort: { totalAmount: -1 } },
        { $limit: 5 }
      ]),
      Invoice.aggregate([
        { $match: { sellerId, status: 'ACTIVE' } },
        { $unwind: '$items' },
        {
          $group: {
            _id: '$items.productId',
            name: { $first: '$items.productName' },
            totalQty: { $sum: '$items.quantity' },
            totalRevenue: { $sum: '$items.totalAmount' }
          }
        },
        { $sort: { totalQty: -1 } },
        { $limit: 5 }
      ]),
      Invoice.find({ sellerId, status: 'ACTIVE' })
        .sort({ invoiceDate: -1, createdAt: -1 })
        .limit(5)
        .select('invoiceNumber invoiceDate grandTotal paidAmount dueAmount paymentStatus status createdAt buyerDetails')
        .lean(),
      Payment.find({ sellerId })
        .sort({ paymentDate: -1, createdAt: -1 })
        .limit(5)
        .select('voucherNumber partyName paymentType amount paymentMode paymentDate createdAt')
        .lean()
    ]);

    const roundedStockValue = Number(availableStockValue.toFixed(2));
    const roundedReceivables = Number(totalReceivables.toFixed(2));
    const roundedPayables = Number(totalPayables.toFixed(2));

    const metricsPayload = {
      todaySales: Number((salesToday[0]?.total || 0).toFixed(2)),
      todayPurchases: Number((purchasesToday[0]?.total || 0).toFixed(2)),
      monthlySales: Number((salesMonth[0]?.total || 0).toFixed(2)),
      monthlyPurchases: Number((purchasesMonth[0]?.total || 0).toFixed(2)),
      totalSales: Number((salesAllTime[0]?.totalSales || 0).toFixed(2)),
      totalPurchases: Number((purchasesAllTime[0]?.totalPurchases || 0).toFixed(2)),
      totalReceivables: roundedReceivables,
      totalPayables: roundedPayables,
      cashInHand: Number(cashInHand.toFixed(2)),
      bankBalance: Number(bankBalance.toFixed(2)),
      upiCollections: Number(upiCollections.toFixed(2)),
      totalProducts,
      availableStockUnits,
      availableStockValue: roundedStockValue,
      lowStockCount,
      totalCustomers,
      totalSuppliers,
      ...(isDistributor ? { totalDealers: assignedDealersCount ?? 0 } : {})
    };

    return ApiResponse.success(
      res,
      {
        sellerType,
        timezone: 'Asia/Kolkata',
        metrics: metricsPayload,
        // Top-level convenient accessors & backwards-compatible aliases
        availableStockUnits,
        availableStockValue: roundedStockValue,
        ...(isDistributor ? { totalDealers: assignedDealersCount ?? 0 } : {}),
        totalCustomers,
        totalSuppliers,
        lowStockItems,
        sales: {
          totalAmount: metricsPayload.totalSales,
          totalTaxable: salesAllTime[0]?.totalTaxable || 0,
          totalTax: salesAllTime[0]?.totalTax || 0,
          count: salesAllTime[0]?.count || 0
        },
        purchases: {
          totalAmount: metricsPayload.totalPurchases,
          count: purchasesAllTime[0]?.count || 0
        },
        financials: {
          totalReceivables: roundedReceivables,
          totalPayables: roundedPayables
        },
        inventory: {
          totalProducts,
          availableStockUnits,
          availableStockValue: roundedStockValue,
          lowStockCount
        },
        salesChart,
        topCustomers: topCustomersAgg,
        topProducts: topProductsAgg,
        recentInvoices,
        recentTransactions
      },
      'Dashboard metrics retrieved successfully'
    );
  } catch (error) {
    next(error);
  }
};

export const getGSTSummary = async (req, res, next) => {
  try {
    const sellerId = req.sellerId;

    const summary = await Invoice.aggregate([
      { $match: { sellerId, status: 'ACTIVE' } },
      {
        $group: {
          _id: null,
          totalTaxableValue: { $sum: '$totalTaxableAmount' },
          totalCGST: { $sum: '$totalCgst' },
          totalSGST: { $sum: '$totalSgst' },
          totalIGST: { $sum: '$totalIgst' },
          totalTax: { $sum: '$totalTax' },
          grandTotal: { $sum: '$grandTotal' },
          b2bCount: {
            $sum: {
              $cond: [{ $ne: ['$buyerDetails.gstin', ''] }, 1, 0]
            }
          },
          b2cCount: {
            $sum: {
              $cond: [{ $eq: ['$buyerDetails.gstin', ''] }, 1, 0]
            }
          }
        }
      }
    ]);

    const result = summary[0] || {
      totalTaxableValue: 0,
      totalCGST: 0,
      totalSGST: 0,
      totalIGST: 0,
      totalTax: 0,
      grandTotal: 0,
      b2bCount: 0,
      b2cCount: 0
    };

    return ApiResponse.success(res, result, 'GST return summary calculated successfully');
  } catch (error) {
    next(error);
  }
};
