import mongoose from 'mongoose';
import { Quotation } from '../models/Quotation.js';
import { SalesOrder } from '../models/SalesOrder.js';
import { SalesReturn } from '../models/SalesReturn.js';
import { Invoice } from '../models/Invoice.js';
import { Party } from '../models/Party.js';
import { InventoryBatch } from '../models/InventoryBatch.js';
import { PartyLedger } from '../models/PartyLedger.js';
import { VoucherEntry } from '../models/VoucherEntry.js';
import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { recordStockMovement } from '../services/stockMovementService.js';
import {
  SALES_RETURN_REASON_CATEGORIES,
  applySalesReturnInventory,
  computeSalesReturnEligibility,
  findSellerBatch,
  generateNextSalesReturnNumber,
  parseIstDateBound,
  parseReturnDate,
  postReturnReversalVoucher,
  postSalesReturnCreditNoteVoucher,
  round2
} from '../services/returnsService.js';

/**
 * 1. Quotations
 */
export const getQuotations = async (req, res, next) => {
  try {
    const { status, search } = req.query;
    const query = { sellerId: req.sellerId };
    if (status) query.status = status;
    if (search) query['customerDetails.name'] = { $regex: search, $options: 'i' };

    const quotations = await Quotation.find(query)
      .populate('partyId', 'name gstin phone')
      .sort({ date: -1, createdAt: -1 });

    return ApiResponse.success(res, quotations, 'Quotations retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const createQuotation = async (req, res, next) => {
  try {
    const { partyId, validUntil, items, notes } = req.body;

    if (!partyId || !items || items.length === 0) {
      throw ApiError.badRequest('Party and line items are required for quotation');
    }

    const party = await Party.findOne({ _id: partyId, sellerId: req.sellerId });
    if (!party) throw ApiError.notFound('Customer not found');

    const count = await Quotation.countDocuments({ sellerId: req.sellerId });
    const quotationNumber = `QT/${req.seller?.invoiceSettings?.financialYear || '26-27'}/${String(count + 1).padStart(4, '0')}`;

    let totalTaxable = 0;
    let totalTax = 0;
    const formattedItems = [];

    for (const it of items) {
      const qty = parseFloat(it.quantity) || 1;
      const price = parseFloat(it.unitPrice) || 0;
      const discount = parseFloat(it.discountPercent) || 0;
      const gstRate = parseFloat(it.gstRate) || 18;

      const gross = qty * price;
      const discAmt = (gross * discount) / 100;
      const taxable = gross - discAmt;
      const tax = (taxable * gstRate) / 100;
      const lineTotal = taxable + tax;

      totalTaxable += taxable;
      totalTax += tax;

      formattedItems.push({
        productId: it.productId,
        productName: it.productName || 'Paint Product',
        packSize: it.packSize || '1L',
        shadeCode: it.shadeCode || '',
        shadeName: it.shadeName || '',
        quantity: qty,
        unitPrice: price,
        discountPercent: discount,
        discountAmount: Math.round(discAmt * 100) / 100,
        taxableAmount: Math.round(taxable * 100) / 100,
        gstRate,
        totalAmount: Math.round(lineTotal * 100) / 100
      });
    }

    const grandTotal = Math.round((totalTaxable + totalTax) * 100) / 100;

    const quotation = await Quotation.create({
      sellerId: req.sellerId,
      quotationNumber,
      partyId: party._id,
      customerDetails: {
        name: party.name,
        tradeName: party.tradeName || '',
        gstin: party.gstin || '',
        phone: party.phone || '',
        address: party.address || {}
      },
      date: new Date(),
      validUntil: validUntil ? new Date(validUntil) : new Date(Date.now() + 15 * 86400000),
      items: formattedItems,
      totalTaxableAmount: Math.round(totalTaxable * 100) / 100,
      totalTax: Math.round(totalTax * 100) / 100,
      grandTotal,
      notes: notes || '',
      status: 'SENT'
    });

    await logAuditEvent({
      sellerId: req.sellerId,
      userId: req.user?._id,
      userName: req.user?.name,
      userRole: req.user?.role,
      action: 'CREATE',
      module: 'BILLING',
      entityType: 'Quotation',
      entityId: quotation._id.toString(),
      description: `Created Quotation ${quotationNumber} for ₹${grandTotal} (${party.name})`,
      ipAddress: req.ip
    });

    return ApiResponse.created(res, quotation, `Quotation ${quotationNumber} created successfully`);
  } catch (error) {
    next(error);
  }
};

export const convertQuotationToOrder = async (req, res, next) => {
  try {
    const quotation = await Quotation.findOne({ _id: req.params.id, sellerId: req.sellerId });
    if (!quotation) throw ApiError.notFound('Quotation not found');

    const count = await SalesOrder.countDocuments({ sellerId: req.sellerId });
    const orderNumber = `SO/${req.seller?.invoiceSettings?.financialYear || '26-27'}/${String(count + 1).padStart(4, '0')}`;

    const order = await SalesOrder.create({
      sellerId: req.sellerId,
      orderNumber,
      quotationId: quotation._id,
      partyId: quotation.partyId,
      customerDetails: quotation.customerDetails,
      orderDate: new Date(),
      expectedDeliveryDate: new Date(Date.now() + 3 * 86400000),
      items: quotation.items,
      totalTaxableAmount: quotation.totalTaxableAmount,
      totalTax: quotation.totalTax,
      grandTotal: quotation.grandTotal,
      advancePaid: 0,
      status: 'CONFIRMED'
    });

    quotation.status = 'CONVERTED';
    await quotation.save();

    return ApiResponse.created(res, order, `Quotation converted to Sales Order ${orderNumber}`);
  } catch (error) {
    next(error);
  }
};

/**
 * 2. Sales Orders
 */
export const getSalesOrders = async (req, res, next) => {
  try {
    const { status, search, partyId, fromDate, toDate } = req.query;
    const query = { sellerId: req.sellerId };
    if (status) query.status = status;
    if (search) query['customerDetails.name'] = { $regex: search, $options: 'i' };

    if (partyId) {
      if (!mongoose.Types.ObjectId.isValid(partyId)) {
        throw ApiError.badRequest('Invalid partyId format.');
      }
      query.partyId = partyId;
    }

    if (fromDate || toDate) {
      const startBound = parseIstDateBound(fromDate, false);
      const endBound = parseIstDateBound(toDate, true);

      if (fromDate && !startBound) {
        throw ApiError.badRequest('Invalid fromDate format. Use YYYY-MM-DD.');
      }
      if (toDate && !endBound) {
        throw ApiError.badRequest('Invalid toDate format. Use YYYY-MM-DD.');
      }
      if (startBound && endBound && startBound > endBound) {
        throw ApiError.badRequest('fromDate cannot be later than toDate.');
      }

      query.orderDate = {};
      if (startBound) query.orderDate.$gte = startBound;
      if (endBound) query.orderDate.$lte = endBound;
    }

    const orders = await SalesOrder.find(query)
      .populate('partyId', 'name gstin phone')
      .sort({ orderDate: -1, createdAt: -1 });

    return ApiResponse.success(res, orders, 'Sales orders retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const createSalesOrder = async (req, res, next) => {
  try {
    const { partyId, items, expectedDeliveryDate, advancePaid = 0, notes } = req.body;

    if (!partyId || !items || items.length === 0) {
      throw ApiError.badRequest('Party and items are required');
    }

    const party = await Party.findOne({ _id: partyId, sellerId: req.sellerId });
    if (!party) throw ApiError.notFound('Customer not found');

    const count = await SalesOrder.countDocuments({ sellerId: req.sellerId });
    const orderNumber = `SO/${req.seller?.invoiceSettings?.financialYear || '26-27'}/${String(count + 1).padStart(4, '0')}`;

    let totalTaxable = 0;
    let totalTax = 0;
    const formattedItems = [];

    for (const it of items) {
      const qty = parseFloat(it.quantity) || 1;
      const price = parseFloat(it.unitPrice) || 0;
      const gstRate = parseFloat(it.gstRate) || 18;
      const taxable = qty * price;
      const tax = (taxable * gstRate) / 100;
      const lineTotal = taxable + tax;

      totalTaxable += taxable;
      totalTax += tax;

      formattedItems.push({
        productId: it.productId,
        productName: it.productName || 'Paint Product',
        packSize: it.packSize || '1L',
        shadeCode: it.shadeCode || '',
        shadeName: it.shadeName || '',
        quantity: qty,
        unitPrice: price,
        taxableAmount: Math.round(taxable * 100) / 100,
        gstRate,
        totalAmount: Math.round(lineTotal * 100) / 100
      });
    }

    const grandTotal = Math.round((totalTaxable + totalTax) * 100) / 100;

    const order = await SalesOrder.create({
      sellerId: req.sellerId,
      orderNumber,
      partyId: party._id,
      customerDetails: {
        name: party.name,
        tradeName: party.tradeName || '',
        gstin: party.gstin || '',
        phone: party.phone || '',
        address: party.address || {}
      },
      orderDate: new Date(),
      expectedDeliveryDate: expectedDeliveryDate ? new Date(expectedDeliveryDate) : new Date(Date.now() + 3 * 86400000),
      items: formattedItems,
      totalTaxableAmount: Math.round(totalTaxable * 100) / 100,
      totalTax: Math.round(totalTax * 100) / 100,
      grandTotal,
      advancePaid: parseFloat(advancePaid) || 0,
      notes: notes || '',
      status: 'CONFIRMED'
    });

    return ApiResponse.created(res, order, `Sales order ${orderNumber} created successfully`);
  } catch (error) {
    next(error);
  }
};

/**
 * 3. Sales Returns (with cumulative returnable validation, sellable/damaged inventory handling,
 *    Credit Note double-entry voucher, PartyLedger sync, and controlled reversal)
 */
export const getSalesReturns = async (req, res, next) => {
  try {
    const { search, status, partyId, fromDate, toDate } = req.query;

    const startBound = parseIstDateBound(fromDate, false);
    const endBound = parseIstDateBound(toDate, true);
    if (fromDate && !startBound) {
      throw ApiError.badRequest('Invalid fromDate format. Use YYYY-MM-DD.');
    }
    if (toDate && !endBound) {
      throw ApiError.badRequest('Invalid toDate format. Use YYYY-MM-DD.');
    }
    if (startBound && endBound && startBound > endBound) {
      throw ApiError.badRequest('fromDate cannot be later than toDate.');
    }

    const query = { sellerId: req.sellerId };
    if (status && String(status).toUpperCase() !== 'ALL') {
      query.status = String(status).toUpperCase();
    }
    if (partyId && mongoose.Types.ObjectId.isValid(partyId)) {
      query.partyId = partyId;
    }
    if (startBound || endBound) {
      query.returnDate = {};
      if (startBound) query.returnDate.$gte = startBound;
      if (endBound) query.returnDate.$lte = endBound;
    }
    if (search && String(search).trim()) {
      const clean = String(search).trim();
      query.$or = [
        { returnNumber: { $regex: clean, $options: 'i' } },
        { invoiceNumber: { $regex: clean, $options: 'i' } },
        { partyName: { $regex: clean, $options: 'i' } },
        { reason: { $regex: clean, $options: 'i' } }
      ];
    }

    const returns = await SalesReturn.find(query)
      .populate('invoiceId', 'invoiceNumber invoiceDate grandTotal isInterState')
      .populate('partyId', 'name gstin phone partyType')
      .populate('voucherId', 'voucherNumber voucherType totalDebit totalCredit status')
      .sort({ returnDate: -1, createdAt: -1 })
      .lean();

    let totalReturnValue = 0;
    let totalTaxReversed = 0;
    let postedCount = 0;
    let reversedCount = 0;

    for (const sr of returns) {
      if (sr.status === 'REVERSED') {
        reversedCount += 1;
      } else {
        postedCount += 1;
        totalReturnValue = round2(totalReturnValue + (Number(sr.grandTotal) || 0));
        totalTaxReversed = round2(totalTaxReversed + (Number(sr.taxTotal) || 0));
      }
    }

    return ApiResponse.success(
      res,
      {
        summary: {
          totalReturnValue,
          totalTaxReversed,
          postedCount,
          reversedCount,
          count: returns.length
        },
        returns
      },
      'Sales returns retrieved successfully'
    );
  } catch (error) {
    next(error);
  }
};

export const getEligibleSalesInvoices = async (req, res, next) => {
  try {
    const { search, partyId, limit = 30 } = req.query;
    const query = { sellerId: req.sellerId, status: 'ACTIVE' };

    if (partyId && mongoose.Types.ObjectId.isValid(partyId)) {
      query.partyId = partyId;
    }
    if (search && String(search).trim()) {
      const clean = String(search).trim();
      query.$or = [
        { invoiceNumber: { $regex: clean, $options: 'i' } },
        { 'buyerDetails.name': { $regex: clean, $options: 'i' } },
        { 'buyerDetails.phone': { $regex: clean, $options: 'i' } }
      ];
    }

    const invoices = await Invoice.find(query)
      .sort({ invoiceDate: -1, createdAt: -1 })
      .limit(Math.min(100, Math.max(1, Number(limit) || 30)))
      .lean();

    const results = [];
    for (const inv of invoices) {
      const eligibility = await computeSalesReturnEligibility(req.sellerId, inv);
      results.push(eligibility);
    }

    return ApiResponse.success(res, results, 'Eligible sales invoices retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const getEligibleSalesInvoiceDetail = async (req, res, next) => {
  try {
    const { invoiceId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(invoiceId)) {
      throw ApiError.badRequest('Invalid invoice ID format.');
    }

    const invoice = await Invoice.findOne({
      _id: invoiceId,
      sellerId: req.sellerId
    }).lean();

    if (!invoice) {
      throw ApiError.notFound('Original Sales Invoice not found');
    }
    if (invoice.status === 'CANCELLED') {
      throw ApiError.badRequest('Cannot process a sales return against a cancelled invoice.');
    }

    const eligibility = await computeSalesReturnEligibility(req.sellerId, invoice);
    return ApiResponse.success(res, eligibility, 'Invoice return eligibility retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const getSalesReturnById = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw ApiError.badRequest('Invalid sales return ID format.');
    }

    const salesReturn = await SalesReturn.findOne({
      _id: req.params.id,
      sellerId: req.sellerId
    })
      .populate('invoiceId', 'invoiceNumber invoiceDate grandTotal isInterState')
      .populate('partyId', 'name gstin phone partyType outstandingBalance')
      .populate('voucherId', 'voucherNumber voucherType voucherDate totalDebit totalCredit status')
      .populate('reversalVoucherId', 'voucherNumber voucherType voucherDate totalDebit totalCredit status')
      .populate('createdBy', 'name email role')
      .populate('reversedBy', 'name email role')
      .lean();

    if (!salesReturn) {
      throw ApiError.notFound('Sales return record not found');
    }

    const voucherIds = [];
    if (salesReturn.voucherId?._id) voucherIds.push(salesReturn.voucherId._id);
    if (salesReturn.reversalVoucherId?._id) voucherIds.push(salesReturn.reversalVoucherId._id);

    const allEntries = voucherIds.length
      ? await VoucherEntry.find({
          sellerId: req.sellerId,
          voucherId: { $in: voucherIds }
        })
          .populate('ledgerId', 'name')
          .populate('partyId', 'name partyType')
          .sort({ createdAt: 1 })
          .lean()
      : [];

    const voucherEntries = salesReturn.voucherId?._id
      ? allEntries.filter((e) => String(e.voucherId) === String(salesReturn.voucherId._id))
      : [];
    const reversalEntries = salesReturn.reversalVoucherId?._id
      ? allEntries.filter((e) => String(e.voucherId) === String(salesReturn.reversalVoucherId._id))
      : [];

    return ApiResponse.success(
      res,
      { salesReturn, voucherEntries, reversalEntries },
      'Sales return details retrieved successfully'
    );
  } catch (error) {
    next(error);
  }
};

export const createSalesReturn = async (req, res, next) => {
  try {
    const {
      invoiceId,
      partyId,
      items,
      reasonCategory = 'OTHER',
      reason,
      returnDate,
      stockCondition,
      goodsAccepted = true,
      clientRequestId
    } = req.body;

    // 1. Duplicate submission protection
    const cleanClientReqId =
      clientRequestId && String(clientRequestId).trim()
        ? String(clientRequestId).trim()
        : undefined;

    if (cleanClientReqId) {
      const existing = await SalesReturn.findOne({
        sellerId: req.sellerId,
        clientRequestId: cleanClientReqId
      }).lean();
      if (existing) {
        throw ApiError.conflict(
          `Duplicate sales return submission blocked. Already recorded as ${existing.returnNumber}.`
        );
      }
    }

    if (!invoiceId || !mongoose.Types.ObjectId.isValid(invoiceId)) {
      throw ApiError.badRequest('A valid original Sales Invoice ID is required.');
    }
    if (!Array.isArray(items) || items.length === 0) {
      throw ApiError.badRequest('At least one returned product item is required.');
    }

    const parsedDate = parseReturnDate(returnDate);
    if (!parsedDate) {
      throw ApiError.badRequest('Invalid returnDate format. Use YYYY-MM-DD.');
    }

    const cleanReasonCategory = String(reasonCategory || 'OTHER').trim().toUpperCase();
    if (!SALES_RETURN_REASON_CATEGORIES.includes(cleanReasonCategory)) {
      throw ApiError.badRequest(
        `Invalid return reason category. Choose one of: ${SALES_RETURN_REASON_CATEGORIES.join(', ')}`
      );
    }

    const defaultCondition = stockCondition
      ? String(stockCondition).trim().toUpperCase()
      : cleanReasonCategory === 'DAMAGED' || cleanReasonCategory === 'DEFECTIVE'
      ? 'DAMAGED'
      : 'SELLABLE';

    if (!['SELLABLE', 'DAMAGED'].includes(defaultCondition)) {
      throw ApiError.badRequest('stockCondition must be SELLABLE or DAMAGED.');
    }

    // 2. Strict tenant-scoped original Invoice & Customer verification
    const invoice = await Invoice.findOne({ _id: invoiceId, sellerId: req.sellerId });
    if (!invoice) {
      throw ApiError.notFound('Original Sales Invoice not found in your organization.');
    }
    if (invoice.status === 'CANCELLED') {
      throw ApiError.badRequest('Cannot create a sales return for a cancelled invoice.');
    }
    if (partyId && String(partyId) !== String(invoice.partyId)) {
      throw ApiError.badRequest('Selected customer does not match the original Sales Invoice customer.');
    }

    const party = await Party.findOne({ _id: invoice.partyId, sellerId: req.sellerId });
    if (!party) {
      throw ApiError.notFound('Customer record not found in your organization.');
    }

    // 3. Validate every return item against original invoice & cumulative previously returned quantities
    const eligibility = await computeSalesReturnEligibility(req.sellerId, invoice);
    const requestedQtyByLine = new Map();

    const formattedItems = [];
    let subTotal = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;
    let totalReturningUnits = 0;

    for (const rawItem of items) {
      const returnQty = Number(rawItem.returnedQuantity ?? rawItem.quantity);
      if (!Number.isFinite(returnQty) || returnQty <= 0 || !Number.isInteger(returnQty)) {
        throw ApiError.badRequest('Returned quantity must be a positive whole number.');
      }

      const matched = eligibility.items.find((el) => {
        if (rawItem.invoiceItemId && String(el.invoiceItemId) === String(rawItem.invoiceItemId)) {
          return true;
        }
        return (
          String(el.productId) === String(rawItem.productId) &&
          (!rawItem.packSize || el.packSize === rawItem.packSize) &&
          (!rawItem.batchNumber ||
            String(el.batchNumber || '').toUpperCase() === String(rawItem.batchNumber || '').toUpperCase())
        );
      });

      if (!matched) {
        throw ApiError.badRequest(
          `Item "${rawItem.productName || rawItem.productId}" was not found on original invoice ${invoice.invoiceNumber}.`
        );
      }

      const lineKey = String(matched.invoiceItemId);
      const alreadyRequestedInThisCall = requestedQtyByLine.get(lineKey) || 0;
      const cumulativeRequested = alreadyRequestedInThisCall + returnQty;

      if (cumulativeRequested > matched.remainingReturnableQuantity) {
        throw ApiError.badRequest(
          `Cannot return ${cumulativeRequested} units of "${matched.productName} (${matched.packSize})". Sold: ${matched.soldQuantity}, Previously returned: ${matched.previouslyReturnedQuantity}, Remaining returnable: ${matched.remainingReturnableQuantity}.`
        );
      }
      requestedQtyByLine.set(lineKey, cumulativeRequested);

      const itemCondition = rawItem.stockCondition
        ? String(rawItem.stockCondition).trim().toUpperCase()
        : defaultCondition;
      if (!['SELLABLE', 'DAMAGED'].includes(itemCondition)) {
        throw ApiError.badRequest('Item stockCondition must be SELLABLE or DAMAGED.');
      }

      // Compute taxable & GST strictly from original invoice unitPrice, discountPercent & GST treatment
      const gross = round2(returnQty * matched.unitPrice);
      const discAmt = round2((gross * (matched.discountPercent || 0)) / 100);
      const taxable = round2(gross - discAmt);

      let cgstAmt = 0;
      let sgstAmt = 0;
      let igstAmt = 0;

      if (invoice.isInterState) {
        const igstRate = matched.igstRate || matched.gstRate || 0;
        igstAmt = round2((taxable * igstRate) / 100);
      } else {
        const cgstRate = matched.cgstRate || (matched.gstRate || 0) / 2;
        const sgstRate = matched.sgstRate || (matched.gstRate || 0) / 2;
        cgstAmt = round2((taxable * cgstRate) / 100);
        sgstAmt = round2((taxable * sgstRate) / 100);
      }

      const itemTax = round2(cgstAmt + sgstAmt + igstAmt);
      const itemTotal = round2(taxable + itemTax);

      subTotal = round2(subTotal + taxable);
      totalCgst = round2(totalCgst + cgstAmt);
      totalSgst = round2(totalSgst + sgstAmt);
      totalIgst = round2(totalIgst + igstAmt);
      totalReturningUnits += returnQty;

      formattedItems.push({
        invoiceItemId: matched.invoiceItemId,
        productId: matched.productId,
        productName: matched.productName,
        packSize: matched.packSize,
        shadeCode: matched.shadeCode,
        shadeName: matched.shadeName,
        hsnCode: matched.hsnCode,
        batchId: matched.batchId,
        batchNumber: matched.batchNumber || 'STANDARD',
        returnedQuantity: returnQty,
        unitPrice: matched.unitPrice,
        discountPercent: matched.discountPercent,
        discountAmount: discAmt,
        taxableAmount: taxable,
        gstRate: matched.gstRate,
        cgstRate: invoice.isInterState ? 0 : matched.cgstRate || matched.gstRate / 2,
        cgstAmount: cgstAmt,
        sgstRate: invoice.isInterState ? 0 : matched.sgstRate || matched.gstRate / 2,
        sgstAmount: sgstAmt,
        igstRate: invoice.isInterState ? matched.igstRate || matched.gstRate : 0,
        igstAmount: igstAmt,
        taxAmount: itemTax,
        totalAmount: itemTotal,
        stockCondition: itemCondition,
        inventoryAdjustedQty: 0
      });
    }

    const taxTotal = round2(totalCgst + totalSgst + totalIgst);
    const rawGrandTotal = round2(subTotal + taxTotal);
    const grandTotal = Math.round(rawGrandTotal);
    const roundOff = round2(grandTotal - rawGrandTotal);

    const returnType =
      totalReturningUnits === eligibility.totalRemainingReturnableQty &&
      eligibility.totalPreviouslyReturnedQty === 0
        ? 'FULL'
        : 'PARTIAL';

    const returnNumber = await generateNextSalesReturnNumber(req.sellerId, parsedDate);
    const cleanReason =
      String(reason || '').trim() || cleanReasonCategory.replace(/_/g, ' ');

    const shouldAcceptGoods = goodsAccepted !== false && String(goodsAccepted) !== 'false';

    // 4. Create SalesReturn document first so voucher links exact sourceEntity.entityId
    const salesReturn = await SalesReturn.create({
      sellerId: req.sellerId,
      branchId: req.user?.branchId || null,
      returnNumber,
      invoiceId: invoice._id,
      invoiceNumber: invoice.invoiceNumber,
      partyId: party._id,
      partyName: party.name,
      returnDate: parsedDate,
      returnType,
      reasonCategory: cleanReasonCategory,
      reason: cleanReason,
      stockCondition: defaultCondition,
      goodsAccepted: false,
      inventoryRestocked: false,
      isInterState: Boolean(invoice.isInterState),
      items: formattedItems,
      subTotal,
      cgstAmount: totalCgst,
      sgstAmount: totalSgst,
      igstAmount: totalIgst,
      taxTotal,
      roundOff,
      grandTotal,
      status: 'POSTED',
      clientRequestId: cleanClientReqId,
      createdBy: req.user?._id || null
    });

    // 5. Post balanced double-entry CREDIT_NOTE voucher (rollback SalesReturn on failure)
    let voucherResult;
    try {
      voucherResult = await postSalesReturnCreditNoteVoucher({
        salesReturn,
        party,
        invoice,
        user: req.user
      });
    } catch (accountingError) {
      await SalesReturn.deleteOne({ _id: salesReturn._id });
      throw accountingError;
    }

    salesReturn.voucherId = voucherResult.voucher._id;
    salesReturn.voucherNumber = voucherResult.voucher.voucherNumber;

    // 6. Adjust inventory ONLY after valid return posting AND physical goods acceptance
    if (shouldAcceptGoods) {
      await applySalesReturnInventory(req.sellerId, salesReturn, req.user?._id);
    }
    await salesReturn.save();

    // 7. Reconcile customer outstanding balance & PartyLedger (NO Math.max(0,...) clamp!)
    party.outstandingBalance = round2((party.outstandingBalance || 0) - grandTotal);
    await party.save();

    await PartyLedger.create({
      sellerId: req.sellerId,
      partyId: party._id,
      date: parsedDate,
      entryType: 'CREDIT_NOTE',
      referenceNumber: returnNumber,
      description: `Sales Return (${returnType}) against Invoice #${invoice.invoiceNumber} — ${cleanReason}`,
      debit: 0,
      credit: grandTotal,
      runningBalance: party.outstandingBalance
    });

    await logAuditEvent({
      sellerId: req.sellerId,
      userId: req.user?._id,
      userName: req.user?.name,
      userRole: req.user?.role,
      action: 'CREATE',
      module: 'BILLING',
      entityType: 'SalesReturn',
      entityId: salesReturn._id.toString(),
      description: `Recorded ${returnType} Sales Return ${returnNumber} (₹${grandTotal}, Credit Note: ${salesReturn.voucherNumber}, Goods Accepted: ${shouldAcceptGoods}, Condition: ${defaultCondition})`,
      ipAddress: req.ip
    });

    const populated = await SalesReturn.findById(salesReturn._id)
      .populate('invoiceId', 'invoiceNumber invoiceDate grandTotal')
      .populate('partyId', 'name gstin phone outstandingBalance')
      .populate('voucherId', 'voucherNumber voucherType totalDebit totalCredit status')
      .lean();

    const voucherEntries = await VoucherEntry.find({
      sellerId: req.sellerId,
      voucherId: voucherResult.voucher._id
    })
      .populate('ledgerId', 'name')
      .lean();

    return ApiResponse.created(
      res,
      { salesReturn: populated, voucher: voucherResult.voucher, voucherEntries },
      `Sales return ${returnNumber} recorded and Credit Note ${salesReturn.voucherNumber} posted`
    );
  } catch (error) {
    next(error);
  }
};

export const acceptSalesReturnGoods = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw ApiError.badRequest('Invalid sales return ID format.');
    }

    const salesReturn = await SalesReturn.findOne({
      _id: req.params.id,
      sellerId: req.sellerId
    });
    if (!salesReturn) {
      throw ApiError.notFound('Sales return record not found');
    }
    if (salesReturn.status === 'REVERSED') {
      throw ApiError.badRequest('Cannot accept goods for a reversed sales return.');
    }
    if (salesReturn.inventoryRestocked) {
      throw ApiError.conflict('Returned goods have already been accepted into inventory.');
    }

    if (req.body?.stockCondition) {
      const cond = String(req.body.stockCondition).trim().toUpperCase();
      if (!['SELLABLE', 'DAMAGED'].includes(cond)) {
        throw ApiError.badRequest('stockCondition must be SELLABLE or DAMAGED.');
      }
      salesReturn.stockCondition = cond;
      for (const item of salesReturn.items) {
        item.stockCondition = cond;
      }
    }

    await applySalesReturnInventory(req.sellerId, salesReturn, req.user?._id);
    await salesReturn.save();

    await logAuditEvent({
      sellerId: req.sellerId,
      userId: req.user?._id,
      userName: req.user?.name,
      userRole: req.user?.role,
      action: 'UPDATE',
      module: 'INVENTORY',
      entityType: 'SalesReturn',
      entityId: salesReturn._id.toString(),
      description: `Accepted physical goods for Sales Return ${salesReturn.returnNumber} (${salesReturn.stockCondition})`,
      ipAddress: req.ip
    });

    return ApiResponse.success(
      res,
      salesReturn,
      `Goods accepted into ${salesReturn.stockCondition.toLowerCase()} inventory for ${salesReturn.returnNumber}`
    );
  } catch (error) {
    next(error);
  }
};

export const rejectSalesReturnMutation = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw ApiError.badRequest('Invalid sales return ID format.');
    }
    const existing = await SalesReturn.findOne({ _id: req.params.id, sellerId: req.sellerId }).lean();
    if (!existing) {
      throw ApiError.notFound('Sales return record not found');
    }
    throw ApiError.badRequest(
      'Posted sales returns cannot be edited or deleted directly. Use controlled reversal to preserve GST, ledger, and inventory integrity.'
    );
  } catch (error) {
    next(error);
  }
};

export const reverseSalesReturn = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw ApiError.badRequest('Invalid sales return ID format.');
    }

    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 3) {
      throw ApiError.badRequest('Please provide a reversal reason (at least 3 characters).');
    }

    const salesReturn = await SalesReturn.findOne({
      _id: req.params.id,
      sellerId: req.sellerId
    });
    if (!salesReturn) {
      throw ApiError.notFound('Sales return record not found');
    }
    if (salesReturn.status === 'REVERSED' || salesReturn.reversalVoucherId) {
      throw ApiError.conflict(`Sales return ${salesReturn.returnNumber} has already been reversed.`);
    }
    if (!salesReturn.voucherId) {
      throw ApiError.badRequest('Cannot reverse a sales return without a posted Credit Note voucher.');
    }

    // 1. Validate inventory can be cleanly un-restocked BEFORE posting reversal
    const batchUpdates = [];
    if (salesReturn.inventoryRestocked) {
      for (const item of salesReturn.items) {
        const qty = Number(item.inventoryAdjustedQty || item.returnedQuantity) || 0;
        if (qty <= 0) continue;
        const batch = await findSellerBatch(req.sellerId, {
          batchId: item.batchId,
          productId: item.productId,
          packSize: item.packSize,
          batchNumber: item.batchNumber
        });
        if (!batch) continue;

        const condition = item.stockCondition || salesReturn.stockCondition || 'SELLABLE';
        if (condition === 'DAMAGED') {
          if ((batch.damagedQuantity || 0) < qty) {
            throw ApiError.badRequest(
              `Cannot reverse: damaged stock for ${item.productName} (${batch.batchNumber}) is already cleared.`
            );
          }
          batchUpdates.push({ batch, item, condition, qty });
        } else {
          if ((batch.availableQuantity || 0) < qty) {
            throw ApiError.badRequest(
              `Cannot reverse: returned stock of ${item.productName} (${batch.batchNumber}) has already been sold/consumed (available: ${batch.availableQuantity}, required: ${qty}).`
            );
          }
          batchUpdates.push({ batch, item, condition, qty });
        }
      }
    }

    // 2. Atomically apply batch stock rollback BEFORE posting reversal voucher (prevents negative stock on concurrency)
    const rolledBackBatches = [];
    try {
      for (const { batch, item, condition, qty } of batchUpdates) {
        if (condition === 'DAMAGED') {
          const updated = await InventoryBatch.findOneAndUpdate(
            {
              _id: batch._id,
              sellerId: req.sellerId,
              damagedQuantity: { $gte: qty }
            },
            { $inc: { damagedQuantity: -qty } },
            { new: true }
          );
          if (!updated) {
            throw ApiError.badRequest(
              `Cannot reverse: damaged stock for ${item.productName} (${batch.batchNumber}) is no longer sufficient.`
            );
          }
          rolledBackBatches.push({
            batch: updated,
            item,
            condition,
            qty,
            beforeAvail: Number(updated.availableQuantity) || 0,
            afterAvail: Number(updated.availableQuantity) || 0,
            beforeDamaged: round2((Number(updated.damagedQuantity) || 0) + qty),
            afterDamaged: Number(updated.damagedQuantity) || 0
          });
        } else {
          const updated = await InventoryBatch.findOneAndUpdate(
            {
              _id: batch._id,
              sellerId: req.sellerId,
              availableQuantity: { $gte: qty }
            },
            { $inc: { availableQuantity: -qty } },
            { new: true }
          );
          if (!updated) {
            throw ApiError.badRequest(
              `Cannot reverse: returned stock of ${item.productName} (${batch.batchNumber}) has already been consumed.`
            );
          }
          if (updated.availableQuantity <= 0 && updated.status !== 'DEPLETED') {
            updated.status = 'DEPLETED';
            await updated.save();
          }
          rolledBackBatches.push({
            batch: updated,
            item,
            condition,
            qty,
            beforeAvail: round2((Number(updated.availableQuantity) || 0) + qty),
            afterAvail: Number(updated.availableQuantity) || 0,
            beforeDamaged: Number(updated.damagedQuantity) || 0,
            afterDamaged: Number(updated.damagedQuantity) || 0
          });
        }
      }
    } catch (rollbackErr) {
      // Compensate any partial batch decrements
      for (const rb of rolledBackBatches) {
        if (rb.condition === 'DAMAGED') {
          await InventoryBatch.updateOne(
            { _id: rb.batch._id, sellerId: req.sellerId },
            { $inc: { damagedQuantity: rb.qty } }
          );
        } else {
          await InventoryBatch.updateOne(
            { _id: rb.batch._id, sellerId: req.sellerId },
            { $inc: { availableQuantity: rb.qty }, $set: { status: 'ACTIVE' } }
          );
        }
      }
      throw rollbackErr;
    }

    // 3. Post balanced JOURNAL reversal voucher (restore batch stock on accounting failure)
    let reversalVoucher;
    try {
      const voucherOut = await postReturnReversalVoucher({
        sellerId: req.sellerId,
        branchId: salesReturn.branchId,
        originalVoucherId: salesReturn.voucherId,
        referenceNumber: salesReturn.returnNumber,
        narration: `REVERSAL of Sales Return ${salesReturn.returnNumber} — ${reason}`,
        sourceEntity: { entityType: 'SalesReturnReversal', entityId: salesReturn._id },
        user: req.user
      });
      reversalVoucher = voucherOut.voucher;
    } catch (voucherErr) {
      for (const rb of rolledBackBatches) {
        if (rb.condition === 'DAMAGED') {
          await InventoryBatch.updateOne(
            { _id: rb.batch._id, sellerId: req.sellerId },
            { $inc: { damagedQuantity: rb.qty } }
          );
        } else {
          await InventoryBatch.updateOne(
            { _id: rb.batch._id, sellerId: req.sellerId },
            { $inc: { availableQuantity: rb.qty }, $set: { status: 'ACTIVE' } }
          );
        }
      }
      throw voucherErr;
    }

    // 3b. Record immutable StockMovement entries for each rolled-back item
    for (const rb of rolledBackBatches) {
      await recordStockMovement({
        sellerId: req.sellerId,
        productId: rb.batch.productId,
        batchId: rb.batch._id,
        batchNumber: rb.batch.batchNumber,
        packSize: rb.batch.packSize,
        shadeCode: rb.item.shadeCode || rb.batch.shadeCode || '',
        shadeName: rb.item.shadeName || rb.batch.shadeName || '',
        movementType: rb.condition === 'DAMAGED' ? 'DAMAGE_OUT' : 'OTHER_REVERSAL',
        quantity: rb.qty,
        availableQuantityBefore: rb.beforeAvail,
        availableQuantityAfter: rb.afterAvail,
        damagedQuantityBefore: rb.beforeDamaged,
        damagedQuantityAfter: rb.afterDamaged,
        unitCost: Number(rb.batch.unitCost || rb.item.unitCost || 0),
        referenceType: 'SALES_RETURN_REVERSAL',
        referenceId: salesReturn._id,
        referenceNumber: reversalVoucher.voucherNumber,
        idempotencyKey: `SR_REV:${salesReturn._id}:${rb.item._id || rb.item.productId}`,
        remarks: `Reversal of Sales Return ${salesReturn.returnNumber} (${rb.condition}) — ${reason}`,
        createdBy: req.user?._id || null
      });
    }

    // 4. Reverse Party balance & PartyLedger
    const party = await Party.findOne({ _id: salesReturn.partyId, sellerId: req.sellerId });
    if (party) {
      party.outstandingBalance = round2((party.outstandingBalance || 0) + salesReturn.grandTotal);
      await party.save();

      await PartyLedger.create({
        sellerId: req.sellerId,
        partyId: party._id,
        date: new Date(),
        entryType: 'SALES_RETURN_REVERSAL',
        referenceNumber: reversalVoucher.voucherNumber,
        description: `Reversal of Sales Return ${salesReturn.returnNumber} — ${reason}`,
        debit: salesReturn.grandTotal,
        credit: 0,
        runningBalance: party.outstandingBalance
      });
    }

    salesReturn.status = 'REVERSED';
    salesReturn.reversalVoucherId = reversalVoucher._id;
    salesReturn.reversalVoucherNumber = reversalVoucher.voucherNumber;
    salesReturn.reversedBy = req.user?._id || null;
    salesReturn.reversedAt = new Date();
    salesReturn.reversalReason = reason;
    await salesReturn.save();

    await logAuditEvent({
      sellerId: req.sellerId,
      userId: req.user?._id,
      userName: req.user?.name,
      userRole: req.user?.role,
      action: 'CANCEL',
      module: 'BILLING',
      entityType: 'SalesReturn',
      entityId: salesReturn._id.toString(),
      description: `Reversed Sales Return ${salesReturn.returnNumber} (₹${salesReturn.grandTotal}) via ${reversalVoucher.voucherNumber}. Reason: ${reason}`,
      ipAddress: req.ip
    });

    const reversalEntries = await VoucherEntry.find({
      sellerId: req.sellerId,
      voucherId: reversalVoucher._id
    })
      .populate('ledgerId', 'name')
      .lean();

    return ApiResponse.success(
      res,
      { salesReturn, reversalVoucher, reversalEntries },
      `Sales return ${salesReturn.returnNumber} reversed cleanly via voucher ${reversalVoucher.voucherNumber}`
    );
  } catch (error) {
    next(error);
  }
};
