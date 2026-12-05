import mongoose from 'mongoose';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { PurchaseReturn } from '../models/PurchaseReturn.js';
import { Purchase } from '../models/Purchase.js';
import { Party } from '../models/Party.js';
import { PartyLedger } from '../models/PartyLedger.js';
import { Product } from '../models/Product.js';
import { InventoryBatch } from '../models/InventoryBatch.js';
import { VoucherEntry } from '../models/VoucherEntry.js';
import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { autoPostPurchaseVoucher } from '../services/accountingEngine.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { recordStockMovement } from '../services/stockMovementService.js';
import {
  RETURN_REASON_CATEGORIES,
  computePurchaseReturnEligibility,
  findSellerBatch,
  generateNextPurchaseReturnNumber,
  parseIstDateBound,
  parseReturnDate,
  postPurchaseReturnDebitNoteVoucher,
  postReturnReversalVoucher,
  round2
} from '../services/returnsService.js';

/**
 * 1. PURCHASE ORDERS
 */
export const getPurchaseOrders = async (req, res, next) => {
  try {
    const orders = await PurchaseOrder.find({ sellerId: req.sellerId })
      .populate('supplierId', 'name phone gstin')
      .sort({ createdAt: -1 });

    return ApiResponse.success(res, orders, 'Purchase orders retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const createPurchaseOrder = async (req, res, next) => {
  try {
    const { supplierId, expectedDeliveryDate, items, termsAndConditions, remarks } = req.body;

    if (!supplierId || !items || !Array.isArray(items) || items.length === 0) {
      throw ApiError.badRequest('Supplier and at least one item are required');
    }

    const supplier = await Party.findOne({ _id: supplierId, sellerId: req.sellerId });
    if (!supplier) {
      throw ApiError.notFound('Supplier party record not found');
    }

    // Generate PO Number: PO-YYYYMMDD-XXXX
    const today = new Date();
    const dateStr = today.toISOString().slice(0, 10).replace(/-/g, '');
    const count = await PurchaseOrder.countDocuments({ sellerId: req.sellerId });
    const poNumber = `PO-${dateStr}-${String(count + 1).padStart(4, '0')}`;

    let subtotal = 0;
    let totalTax = 0;
    const isInterState = supplier.stateCode && req.seller?.stateCode && supplier.stateCode !== req.seller.stateCode;

    const processedItems = items.map((item) => {
      const qty = Number(item.quantity) || 1;
      const price = Number(item.unitPrice) || 0;
      const rate = Number(item.gstRate) || 18;
      const taxable = Math.round(qty * price * 100) / 100;

      let cgst = 0;
      let sgst = 0;
      let igst = 0;

      if (isInterState) {
        igst = Math.round((taxable * rate) / 100 * 100) / 100;
      } else {
        cgst = Math.round((taxable * (rate / 2)) / 100 * 100) / 100;
        sgst = Math.round((taxable * (rate / 2)) / 100 * 100) / 100;
      }

      const total = Math.round((taxable + cgst + sgst + igst) * 100) / 100;
      subtotal += taxable;
      totalTax += (cgst + sgst + igst);

      return {
        productId: item.productId,
        productName: item.productName || 'Paint Material',
        packSize: item.packSize || '1 Ltr',
        quantity: qty,
        receivedQuantity: 0,
        unitPrice: price,
        taxableAmount: taxable,
        gstRate: rate,
        cgstAmount: cgst,
        sgstAmount: sgst,
        igstAmount: igst,
        totalAmount: total
      };
    });

    subtotal = Math.round(subtotal * 100) / 100;
    totalTax = Math.round(totalTax * 100) / 100;
    const grandTotal = Math.round((subtotal + totalTax) * 100) / 100;

    const order = await PurchaseOrder.create({
      sellerId: req.sellerId,
      branchId: req.user?.branchId || null,
      poNumber,
      supplierId: supplier._id,
      supplierName: supplier.name,
      orderDate: new Date(),
      expectedDeliveryDate: expectedDeliveryDate ? new Date(expectedDeliveryDate) : null,
      status: 'CONFIRMED',
      items: processedItems,
      subtotal,
      totalTax,
      grandTotal,
      termsAndConditions: termsAndConditions || undefined,
      remarks: remarks || '',
      createdBy: req.user?._id || null
    });

    logAuditEvent({
      sellerId: req.sellerId,
      branchId: req.user?.branchId,
      userId: req.user?._id,
      userName: req.user?.name,
      action: 'CREATE',
      module: 'PURCHASE',
      targetId: order._id,
      description: `Created Purchase Order ${poNumber} for ${supplier.name} totaling ₹${grandTotal}`
    });

    return ApiResponse.created(res, order, 'Purchase Order created successfully');
  } catch (error) {
    next(error);
  }
};

export const convertPoToPurchase = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { supplierInvoiceNumber, godownId } = req.body;

    const po = await PurchaseOrder.findOne({ _id: id, sellerId: req.sellerId });
    if (!po) {
      throw ApiError.notFound('Purchase Order not found');
    }
    if (po.status === 'COMPLETED') {
      throw ApiError.badRequest('This Purchase Order has already been fully converted');
    }

    // Auto-generate Purchase Number
    const today = new Date();
    const dateStr = today.toISOString().slice(0, 10).replace(/-/g, '');
    const pCount = await Purchase.countDocuments({ sellerId: req.sellerId });
    const purchaseNumber = `PUR-${dateStr}-${String(pCount + 1).padStart(4, '0')}`;

    // Create Purchase items with generated batch numbers
    const purchaseItems = po.items.map((item, idx) => ({
      productId: item.productId,
      productName: item.productName,
      packSize: item.packSize,
      batchNumber: `BAT-${dateStr}-${String(idx + 1).padStart(3, '0')}`,
      mfgDate: new Date(),
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      taxableAmount: item.taxableAmount,
      gstRate: item.gstRate,
      cgstAmount: item.cgstAmount,
      sgstAmount: item.sgstAmount,
      igstAmount: item.igstAmount,
      totalAmount: item.totalAmount
    }));

    // Find supplier details
    const supplier = await Party.findById(po.supplierId);
    const supplierName = po.supplierName || supplier?.businessName || supplier?.name || 'Supplier';

    const purchase = await Purchase.create({
      sellerId: req.sellerId,
      branchId: po.branchId,
      purchaseNumber,
      supplierId: po.supplierId,
      supplierName,
      supplierInvoiceNumber: supplierInvoiceNumber || po.poNumber,
      purchaseDate: new Date(),
      items: purchaseItems,
      subTotal: po.subtotal ?? po.subTotal ?? 0,
      taxTotal: po.totalTax ?? po.taxTotal ?? 0,
      grandTotal: po.grandTotal,
      paidAmount: 0,
      balanceAmount: po.grandTotal,
      paymentStatus: 'UNPAID',
      notes: `Generated from Purchase Order ${po.poNumber}`,
      createdBy: req.user?._id || null
    });

    // Populate inventory batches & record immutable PURCHASE_IN movements
    for (const item of purchaseItems) {
      const createdBatch = await InventoryBatch.create({
        sellerId: req.sellerId,
        branchId: po.branchId,
        productId: item.productId,
        packSize: item.packSize || '1 Ltr',
        batchNumber: item.batchNumber,
        unitCost: item.unitPrice,
        quantity: item.quantity,
        availableQuantity: item.quantity,
        godownId: godownId || null,
        status: 'ACTIVE'
      });

      await recordStockMovement({
        sellerId: req.sellerId,
        productId: createdBatch.productId,
        batchId: createdBatch._id,
        batchNumber: createdBatch.batchNumber,
        packSize: createdBatch.packSize,
        shadeCode: createdBatch.shadeCode || '',
        shadeName: createdBatch.shadeName || '',
        movementType: 'PURCHASE_IN',
        quantity: item.quantity,
        availableQuantityBefore: 0,
        availableQuantityAfter: Number(createdBatch.availableQuantity) || 0,
        damagedQuantityBefore: 0,
        damagedQuantityAfter: 0,
        unitCost: Number(createdBatch.unitCost || item.unitPrice || 0),
        referenceType: 'PURCHASE',
        referenceId: purchase._id,
        referenceNumber: purchaseNumber,
        idempotencyKey: `PURCHASE_IN:${purchase._id}:${createdBatch._id}`,
        remarks: `Inward stock from PO ${po.poNumber} (${purchaseNumber})`,
        createdBy: req.user?._id || null
      });
    }

    // Update Supplier Balance & Ledger
    if (supplier) {
      supplier.outstandingBalance = (supplier.outstandingBalance || 0) - po.grandTotal;
      supplier.currentBalance = (supplier.currentBalance || 0) + po.grandTotal;
      await supplier.save();

      await PartyLedger.create({
        sellerId: req.sellerId,
        partyId: supplier._id,
        date: new Date(),
        entryType: 'PURCHASE',
        referenceNumber: purchaseNumber,
        description: `Inward Purchase ${purchaseNumber} from PO ${po.poNumber}`,
        debit: 0,
        credit: po.grandTotal,
        runningBalance: supplier.outstandingBalance
      });
    }

    // Auto-post double-entry accounting voucher
    try {
      await autoPostPurchaseVoucher(purchase, req.user);
    } catch (vErr) {
      console.error('[PurchaseLifecycle] Failed to auto-post voucher:', vErr.message);
    }

    // Mark PO completed
    po.status = 'COMPLETED';
    po.convertedPurchaseId = purchase._id;
    await po.save();

    logAuditEvent({
      sellerId: req.sellerId,
      branchId: req.user?.branchId,
      userId: req.user?._id,
      userName: req.user?.name,
      action: 'UPDATE',
      module: 'PURCHASE',
      targetId: po._id,
      description: `Converted Purchase Order ${po.poNumber} to Purchase Invoice ${purchaseNumber}`
    });

    return ApiResponse.success(res, { purchase, po }, 'Purchase Order successfully converted to Purchase Bill & GRN');
  } catch (error) {
    next(error);
  }
};

/**
 * 2. PURCHASE RETURNS (DEBIT NOTES)
 */
export const getPurchaseReturns = async (req, res, next) => {
  try {
    const { search, status, supplierId, fromDate, toDate } = req.query;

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
    if (supplierId && mongoose.Types.ObjectId.isValid(supplierId)) {
      query.supplierId = supplierId;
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
        { purchaseNumber: { $regex: clean, $options: 'i' } },
        { supplierInvoiceNumber: { $regex: clean, $options: 'i' } },
        { supplierName: { $regex: clean, $options: 'i' } },
        { reason: { $regex: clean, $options: 'i' } }
      ];
    }

    const returns = await PurchaseReturn.find(query)
      .populate('supplierId', 'name phone gstin partyType')
      .populate('purchaseId', 'purchaseNumber supplierInvoiceNumber purchaseDate grandTotal')
      .populate('debitNoteVoucherId', 'voucherNumber voucherType totalDebit totalCredit status')
      .sort({ returnDate: -1, createdAt: -1 })
      .lean();

    let totalReturnValue = 0;
    let totalTaxReversed = 0;
    let postedCount = 0;
    let reversedCount = 0;

    for (const pr of returns) {
      if (pr.status === 'REVERSED') {
        reversedCount += 1;
      } else {
        postedCount += 1;
        totalReturnValue = round2(totalReturnValue + (Number(pr.totalAmount) || 0));
        totalTaxReversed = round2(
          totalTaxReversed +
            (Number(pr.cgstAmount) || 0) +
            (Number(pr.sgstAmount) || 0) +
            (Number(pr.igstAmount) || 0)
        );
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
      'Purchase returns retrieved successfully'
    );
  } catch (error) {
    next(error);
  }
};

export const getEligiblePurchases = async (req, res, next) => {
  try {
    const { search, supplierId, limit = 30 } = req.query;
    const query = { sellerId: req.sellerId };

    if (supplierId && mongoose.Types.ObjectId.isValid(supplierId)) {
      query.supplierId = supplierId;
    }
    if (search && String(search).trim()) {
      const clean = String(search).trim();
      query.$or = [
        { purchaseNumber: { $regex: clean, $options: 'i' } },
        { supplierInvoiceNumber: { $regex: clean, $options: 'i' } },
        { supplierName: { $regex: clean, $options: 'i' } }
      ];
    }

    const purchases = await Purchase.find(query)
      .sort({ purchaseDate: -1, createdAt: -1 })
      .limit(Math.min(100, Math.max(1, Number(limit) || 30)))
      .lean();

    const results = [];
    for (const pur of purchases) {
      const eligibility = await computePurchaseReturnEligibility(req.sellerId, pur);
      results.push(eligibility);
    }

    return ApiResponse.success(res, results, 'Eligible purchases retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const getEligiblePurchaseDetail = async (req, res, next) => {
  try {
    const { purchaseId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(purchaseId)) {
      throw ApiError.badRequest('Invalid purchase ID format.');
    }

    const purchase = await Purchase.findOne({
      _id: purchaseId,
      sellerId: req.sellerId
    }).lean();

    if (!purchase) {
      throw ApiError.notFound('Original purchase invoice not found');
    }

    const eligibility = await computePurchaseReturnEligibility(req.sellerId, purchase);
    return ApiResponse.success(res, eligibility, 'Purchase return eligibility retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const getPurchaseReturnById = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw ApiError.badRequest('Invalid purchase return ID format.');
    }

    const purchaseReturn = await PurchaseReturn.findOne({
      _id: req.params.id,
      sellerId: req.sellerId
    })
      .populate('supplierId', 'name phone gstin partyType outstandingBalance')
      .populate('purchaseId', 'purchaseNumber supplierInvoiceNumber purchaseDate grandTotal')
      .populate('debitNoteVoucherId', 'voucherNumber voucherType voucherDate totalDebit totalCredit status')
      .populate('reversalVoucherId', 'voucherNumber voucherType voucherDate totalDebit totalCredit status')
      .populate('createdBy', 'name email role')
      .populate('reversedBy', 'name email role')
      .lean();

    if (!purchaseReturn) {
      throw ApiError.notFound('Purchase return record not found');
    }

    const voucherIds = [];
    if (purchaseReturn.debitNoteVoucherId?._id) voucherIds.push(purchaseReturn.debitNoteVoucherId._id);
    if (purchaseReturn.reversalVoucherId?._id) voucherIds.push(purchaseReturn.reversalVoucherId._id);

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

    const voucherEntries = purchaseReturn.debitNoteVoucherId?._id
      ? allEntries.filter(
          (e) => String(e.voucherId) === String(purchaseReturn.debitNoteVoucherId._id)
        )
      : [];
    const reversalEntries = purchaseReturn.reversalVoucherId?._id
      ? allEntries.filter(
          (e) => String(e.voucherId) === String(purchaseReturn.reversalVoucherId._id)
        )
      : [];

    return ApiResponse.success(
      res,
      { purchaseReturn, voucherEntries, reversalEntries },
      'Purchase return details retrieved successfully'
    );
  } catch (error) {
    next(error);
  }
};

export const createPurchaseReturn = async (req, res, next) => {
  try {
    const {
      purchaseId,
      supplierId,
      reasonCategory = 'OTHER',
      reason,
      returnDate,
      items,
      clientRequestId
    } = req.body;

    // 1. Duplicate submission protection
    const cleanClientReqId =
      clientRequestId && String(clientRequestId).trim()
        ? String(clientRequestId).trim()
        : undefined;

    if (cleanClientReqId) {
      const existing = await PurchaseReturn.findOne({
        sellerId: req.sellerId,
        clientRequestId: cleanClientReqId
      }).lean();
      if (existing) {
        throw ApiError.conflict(
          `Duplicate purchase return submission blocked. Already recorded as ${existing.returnNumber}.`
        );
      }
    }

    if (!purchaseId || !mongoose.Types.ObjectId.isValid(purchaseId)) {
      throw ApiError.badRequest('A valid original Purchase / GRN ID is required.');
    }
    if (!Array.isArray(items) || items.length === 0) {
      throw ApiError.badRequest('At least one returned purchase item is required.');
    }

    const parsedDate = parseReturnDate(returnDate);
    if (!parsedDate) {
      throw ApiError.badRequest('Invalid returnDate format. Use YYYY-MM-DD.');
    }

    const cleanReasonCategory = String(reasonCategory || 'OTHER').trim().toUpperCase();
    if (!RETURN_REASON_CATEGORIES.includes(cleanReasonCategory)) {
      throw ApiError.badRequest(
        `Invalid return reason category. Choose one of: ${RETURN_REASON_CATEGORIES.join(', ')}`
      );
    }

    // 2. Strict tenant-scoped original Purchase & Supplier verification
    const purchase = await Purchase.findOne({ _id: purchaseId, sellerId: req.sellerId });
    if (!purchase) {
      throw ApiError.notFound('Original purchase invoice not found in your organization.');
    }
    if (supplierId && String(supplierId) !== String(purchase.supplierId)) {
      throw ApiError.badRequest('Selected supplier does not match the original Purchase bill supplier.');
    }

    const supplier = await Party.findOne({ _id: purchase.supplierId, sellerId: req.sellerId });
    if (!supplier) {
      throw ApiError.notFound('Supplier record not found in your organization.');
    }

    // 3. Validate EVERY item against cumulative prior returns AND live batch available stock
    const eligibility = await computePurchaseReturnEligibility(req.sellerId, purchase);
    const requestedQtyByLine = new Map();

    let taxableAmount = 0;
    let cgstAmount = 0;
    let sgstAmount = 0;
    let igstAmount = 0;
    let totalReturningUnits = 0;

    const processedItems = [];
    const batchDeductions = [];

    for (const retItem of items) {
      const returnQty = Number(retItem.quantity ?? retItem.returnedQuantity);
      if (!Number.isFinite(returnQty) || returnQty <= 0 || !Number.isInteger(returnQty)) {
        throw ApiError.badRequest('Return quantity must be a positive whole number.');
      }

      const matched = eligibility.items.find((el) => {
        if (retItem.purchaseItemId && String(el.purchaseItemId) === String(retItem.purchaseItemId)) {
          return true;
        }
        return (
          String(el.productId) === String(retItem.productId) &&
          String(el.batchNumber || '').toUpperCase() === String(retItem.batchNumber || '').toUpperCase() &&
          (!retItem.packSize || el.packSize === retItem.packSize)
        );
      });

      if (!matched) {
        throw ApiError.badRequest(
          `Item with batch "${retItem.batchNumber || ''}" was not found on original purchase bill ${purchase.purchaseNumber}.`
        );
      }

      const lineKey = String(matched.purchaseItemId);
      const cumulativeRequested = (requestedQtyByLine.get(lineKey) || 0) + returnQty;

      if (cumulativeRequested > matched.remainingReturnableQuantity) {
        throw ApiError.badRequest(
          `Cannot return ${cumulativeRequested} units of "${matched.productName} (${matched.batchNumber})". Purchased: ${matched.purchasedQuantity}, Previously returned: ${matched.previouslyReturnedQuantity}, Remaining returnable: ${matched.remainingReturnableQuantity}.`
        );
      }

      if (cumulativeRequested > matched.batchAvailableQuantity) {
        throw ApiError.badRequest(
          `Insufficient eligible batch stock for "${matched.productName} (${matched.batchNumber})". Available stock: ${matched.batchAvailableQuantity}, Requested return: ${cumulativeRequested}.`
        );
      }

      requestedQtyByLine.set(lineKey, cumulativeRequested);

      const batchDoc = await findSellerBatch(req.sellerId, {
        batchId: matched.batchId,
        productId: matched.productId,
        packSize: matched.packSize,
        batchNumber: matched.batchNumber
      });
      if (!batchDoc || batchDoc.availableQuantity < cumulativeRequested) {
        throw ApiError.badRequest(
          `Active inventory batch "${matched.batchNumber}" does not have sufficient stock (${batchDoc?.availableQuantity || 0}) to return ${cumulativeRequested} units.`
        );
      }
      batchDeductions.push({ batchDoc, qty: returnQty });

      const lineTaxable = round2(returnQty * matched.unitPrice);
      const rate = Number(matched.gstRate) || 0;
      let lineCgst = 0;
      let lineSgst = 0;
      let lineIgst = 0;

      if (matched.isInterState) {
        lineIgst = round2((lineTaxable * rate) / 100);
      } else {
        lineCgst = round2((lineTaxable * (rate / 2)) / 100);
        lineSgst = round2((lineTaxable * (rate / 2)) / 100);
      }

      const lineTotal = round2(lineTaxable + lineCgst + lineSgst + lineIgst);

      taxableAmount = round2(taxableAmount + lineTaxable);
      cgstAmount = round2(cgstAmount + lineCgst);
      sgstAmount = round2(sgstAmount + lineSgst);
      igstAmount = round2(igstAmount + lineIgst);
      totalReturningUnits += returnQty;

      processedItems.push({
        purchaseItemId: matched.purchaseItemId,
        productId: matched.productId,
        productName: matched.productName,
        packSize: matched.packSize,
        batchId: batchDoc._id,
        batchNumber: matched.batchNumber,
        quantity: returnQty,
        unitPrice: matched.unitPrice,
        unitCost: Number(batchDoc.unitCost || batchDoc.costPrice || matched.unitPrice),
        taxableAmount: lineTaxable,
        gstRate: rate,
        cgstAmount: lineCgst,
        sgstAmount: lineSgst,
        igstAmount: lineIgst,
        totalAmount: lineTotal
      });
    }

    const rawTotal = round2(taxableAmount + cgstAmount + sgstAmount + igstAmount);
    const totalAmount = Math.round(rawTotal);
    const roundOff = round2(totalAmount - rawTotal);

    const totalRemainingFromPurchase = eligibility.items.reduce(
      (sum, i) => sum + i.remainingReturnableQuantity,
      0
    );
    const returnType =
      totalReturningUnits === totalRemainingFromPurchase &&
      eligibility.totalPreviouslyReturnedQty === 0
        ? 'FULL'
        : 'PARTIAL';

    const returnNumber = await generateNextPurchaseReturnNumber(req.sellerId, parsedDate);
    const cleanReason =
      String(reason || '').trim() || cleanReasonCategory.replace(/_/g, ' ');

    // 4. Atomically deduct returned stock from active InventoryBatches BEFORE posting voucher
    //    (prevents concurrent overselling & negative stock; fully rolled back on any downstream failure)
    const appliedDeductions = [];
    try {
      for (let idx = 0; idx < batchDeductions.length; idx += 1) {
        const { batchDoc, qty } = batchDeductions[idx];
        const updatedBatch = await InventoryBatch.findOneAndUpdate(
          {
            _id: batchDoc._id,
            sellerId: req.sellerId,
            availableQuantity: { $gte: qty }
          },
          { $inc: { availableQuantity: -qty } },
          { new: true }
        );
        if (!updatedBatch) {
          throw ApiError.badRequest(
            `Insufficient live batch stock for "${batchDoc.batchNumber}" while reserving ${qty} units for purchase return.`
          );
        }
        const afterAvail = Number(updatedBatch.availableQuantity) || 0;
        const beforeAvail = round2(afterAvail + qty);
        updatedBatch.quantity = Math.max(
          afterAvail,
          round2((Number(updatedBatch.quantity) || 0) - qty)
        );
        updatedBatch.status = afterAvail === 0 ? 'DEPLETED' : 'ACTIVE';
        await updatedBatch.save();

        appliedDeductions.push({
          idx,
          batch: updatedBatch,
          qty,
          beforeAvail,
          afterAvail,
          beforeDamaged: Number(updatedBatch.damagedQuantity) || 0,
          afterDamaged: Number(updatedBatch.damagedQuantity) || 0
        });
      }
    } catch (deductErr) {
      for (const d of appliedDeductions) {
        await InventoryBatch.updateOne(
          { _id: d.batch._id, sellerId: req.sellerId },
          { $inc: { availableQuantity: d.qty, quantity: d.qty }, $set: { status: 'ACTIVE' } }
        );
      }
      throw deductErr;
    }

    // 5. Persist PurchaseReturn & post ONE balanced DEBIT_NOTE double-entry voucher (rollback stock on error)
    let purchaseReturn;
    let voucherResult;
    try {
      purchaseReturn = await PurchaseReturn.create({
        sellerId: req.sellerId,
        branchId: purchase.branchId || req.user?.branchId || null,
        returnNumber,
        purchaseId: purchase._id,
        purchaseNumber: purchase.purchaseNumber,
        supplierInvoiceNumber: purchase.supplierInvoiceNumber || '',
        supplierId: supplier._id,
        supplierName: supplier.name,
        returnDate: parsedDate,
        returnType,
        reasonCategory: cleanReasonCategory,
        reason: cleanReason,
        isInterState: eligibility.isInterState,
        items: processedItems,
        taxableAmount,
        cgstAmount,
        sgstAmount,
        igstAmount,
        roundOff,
        totalAmount,
        status: 'POSTED',
        clientRequestId: cleanClientReqId,
        createdBy: req.user?._id || null
      });

      voucherResult = await postPurchaseReturnDebitNoteVoucher({
        purchaseReturn,
        supplier,
        purchase,
        user: req.user
      });

      purchaseReturn.debitNoteVoucherId = voucherResult.voucher._id;
      purchaseReturn.debitNoteVoucherNumber = voucherResult.voucher.voucherNumber;
      await purchaseReturn.save();
    } catch (persistOrAccountingError) {
      if (purchaseReturn?._id) {
        await PurchaseReturn.deleteOne({ _id: purchaseReturn._id });
      }
      for (const d of appliedDeductions) {
        await InventoryBatch.updateOne(
          { _id: d.batch._id, sellerId: req.sellerId },
          { $inc: { availableQuantity: d.qty, quantity: d.qty }, $set: { status: 'ACTIVE' } }
        );
      }
      throw persistOrAccountingError;
    }

    // 6. Record immutable PURCHASE_RETURN_OUT StockMovement for each returned item
    for (const d of appliedDeductions) {
      const savedItem = purchaseReturn.items[d.idx];
      await recordStockMovement({
        sellerId: req.sellerId,
        productId: d.batch.productId,
        batchId: d.batch._id,
        batchNumber: d.batch.batchNumber,
        packSize: d.batch.packSize,
        shadeCode: d.batch.shadeCode || '',
        shadeName: d.batch.shadeName || '',
        movementType: 'PURCHASE_RETURN_OUT',
        quantity: d.qty,
        availableQuantityBefore: d.beforeAvail,
        availableQuantityAfter: d.afterAvail,
        damagedQuantityBefore: d.beforeDamaged,
        damagedQuantityAfter: d.afterDamaged,
        unitCost: Number(d.batch.unitCost || savedItem?.unitCost || 0),
        referenceType: 'PURCHASE_RETURN',
        referenceId: purchaseReturn._id,
        referenceNumber: purchaseReturn.returnNumber,
        idempotencyKey: `PR_OUT:${purchaseReturn._id}:${savedItem?._id || d.idx}`,
        remarks: `Purchase return ${purchaseReturn.returnNumber} to ${supplier.name} — ${cleanReason}`,
        createdBy: req.user?._id || null
      });
    }

    // 7. Reconcile Supplier outstanding balance & PartyLedger (DEBIT_NOTE reduces payable)
    supplier.outstandingBalance = round2((supplier.outstandingBalance || 0) + totalAmount);
    await supplier.save();

    await PartyLedger.create({
      sellerId: req.sellerId,
      partyId: supplier._id,
      date: parsedDate,
      entryType: 'DEBIT_NOTE',
      referenceNumber: returnNumber,
      description: `Purchase Return (${returnType}) / Debit Note ${returnNumber} against ${purchase.purchaseNumber} — ${cleanReason}`,
      debit: totalAmount,
      credit: 0,
      runningBalance: supplier.outstandingBalance
    });

    await logAuditEvent({
      sellerId: req.sellerId,
      userId: req.user?._id,
      userName: req.user?.name,
      userRole: req.user?.role,
      action: 'CREATE',
      module: 'PURCHASE',
      entityType: 'PurchaseReturn',
      entityId: purchaseReturn._id.toString(),
      description: `Created ${returnType} Purchase Return ${returnNumber} (₹${totalAmount}, Debit Note: ${purchaseReturn.debitNoteVoucherNumber})`,
      ipAddress: req.ip
    });

    const populated = await PurchaseReturn.findById(purchaseReturn._id)
      .populate('supplierId', 'name phone gstin outstandingBalance')
      .populate('purchaseId', 'purchaseNumber supplierInvoiceNumber grandTotal')
      .populate('debitNoteVoucherId', 'voucherNumber voucherType totalDebit totalCredit status')
      .lean();

    const voucherEntries = await VoucherEntry.find({
      sellerId: req.sellerId,
      voucherId: voucherResult.voucher._id
    })
      .populate('ledgerId', 'name')
      .lean();

    return ApiResponse.created(
      res,
      { purchaseReturn: populated, voucher: voucherResult.voucher, voucherEntries },
      `Purchase return ${returnNumber} recorded and Debit Note ${purchaseReturn.debitNoteVoucherNumber} posted`
    );
  } catch (error) {
    next(error);
  }
};

export const rejectPurchaseReturnMutation = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw ApiError.badRequest('Invalid purchase return ID format.');
    }
    const existing = await PurchaseReturn.findOne({
      _id: req.params.id,
      sellerId: req.sellerId
    }).lean();
    if (!existing) {
      throw ApiError.notFound('Purchase return record not found');
    }
    throw ApiError.badRequest(
      'Posted purchase returns cannot be edited or deleted directly. Use controlled reversal to preserve GST, supplier ledger, and batch stock integrity.'
    );
  } catch (error) {
    next(error);
  }
};

export const reversePurchaseReturn = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw ApiError.badRequest('Invalid purchase return ID format.');
    }

    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 3) {
      throw ApiError.badRequest('Please provide a reversal reason (at least 3 characters).');
    }

    const purchaseReturn = await PurchaseReturn.findOne({
      _id: req.params.id,
      sellerId: req.sellerId
    });
    if (!purchaseReturn) {
      throw ApiError.notFound('Purchase return record not found');
    }
    if (purchaseReturn.status === 'REVERSED' || purchaseReturn.reversalVoucherId) {
      throw ApiError.conflict(`Purchase return ${purchaseReturn.returnNumber} has already been reversed.`);
    }
    if (!purchaseReturn.debitNoteVoucherId) {
      throw ApiError.badRequest('Cannot reverse a purchase return without a posted Debit Note voucher.');
    }

    // 1. Post balanced JOURNAL reversal voucher
    const { voucher: reversalVoucher } = await postReturnReversalVoucher({
      sellerId: req.sellerId,
      branchId: purchaseReturn.branchId,
      originalVoucherId: purchaseReturn.debitNoteVoucherId,
      referenceNumber: purchaseReturn.returnNumber,
      narration: `REVERSAL of Purchase Return ${purchaseReturn.returnNumber} — ${reason}`,
      sourceEntity: { entityType: 'PurchaseReturnReversal', entityId: purchaseReturn._id },
      user: req.user
    });

    // 2. Restore batch stock & record immutable OTHER_REVERSAL StockMovement
    for (const item of purchaseReturn.items) {
      const qty = Number(item.quantity) || 0;
      if (qty <= 0) continue;
      const batchDoc = await findSellerBatch(req.sellerId, {
        batchId: item.batchId,
        productId: item.productId,
        packSize: item.packSize,
        batchNumber: item.batchNumber
      });
      if (batchDoc) {
        const beforeAvail = Number(batchDoc.availableQuantity) || 0;
        const beforeDamaged = Number(batchDoc.damagedQuantity) || 0;
        batchDoc.availableQuantity = round2(beforeAvail + qty);
        batchDoc.quantity = round2((Number(batchDoc.quantity) || 0) + qty);
        batchDoc.status = 'ACTIVE';
        await batchDoc.save();

        await recordStockMovement({
          sellerId: req.sellerId,
          productId: batchDoc.productId,
          batchId: batchDoc._id,
          batchNumber: batchDoc.batchNumber,
          packSize: batchDoc.packSize,
          shadeCode: batchDoc.shadeCode || '',
          shadeName: batchDoc.shadeName || '',
          movementType: 'OTHER_REVERSAL',
          quantity: qty,
          availableQuantityBefore: beforeAvail,
          availableQuantityAfter: Number(batchDoc.availableQuantity) || 0,
          damagedQuantityBefore: beforeDamaged,
          damagedQuantityAfter: Number(batchDoc.damagedQuantity) || 0,
          unitCost: Number(batchDoc.unitCost || item.unitCost || 0),
          referenceType: 'PURCHASE_RETURN_REVERSAL',
          referenceId: purchaseReturn._id,
          referenceNumber: reversalVoucher.voucherNumber,
          idempotencyKey: `PR_REV:${purchaseReturn._id}:${item._id || item.productId}`,
          remarks: `Reversal of Purchase Return ${purchaseReturn.returnNumber} — ${reason}`,
          createdBy: req.user?._id || null
        });
      }
    }

    // 3. Reverse Supplier balance & PartyLedger
    const supplier = await Party.findOne({
      _id: purchaseReturn.supplierId,
      sellerId: req.sellerId
    });
    if (supplier) {
      supplier.outstandingBalance = round2(
        (supplier.outstandingBalance || 0) - purchaseReturn.totalAmount
      );
      await supplier.save();

      await PartyLedger.create({
        sellerId: req.sellerId,
        partyId: supplier._id,
        date: new Date(),
        entryType: 'PURCHASE_RETURN_REVERSAL',
        referenceNumber: reversalVoucher.voucherNumber,
        description: `Reversal of Purchase Return ${purchaseReturn.returnNumber} — ${reason}`,
        debit: 0,
        credit: purchaseReturn.totalAmount,
        runningBalance: supplier.outstandingBalance
      });
    }

    purchaseReturn.status = 'REVERSED';
    purchaseReturn.reversalVoucherId = reversalVoucher._id;
    purchaseReturn.reversalVoucherNumber = reversalVoucher.voucherNumber;
    purchaseReturn.reversedBy = req.user?._id || null;
    purchaseReturn.reversedAt = new Date();
    purchaseReturn.reversalReason = reason;
    await purchaseReturn.save();

    await logAuditEvent({
      sellerId: req.sellerId,
      userId: req.user?._id,
      userName: req.user?.name,
      userRole: req.user?.role,
      action: 'CANCEL',
      module: 'PURCHASE',
      entityType: 'PurchaseReturn',
      entityId: purchaseReturn._id.toString(),
      description: `Reversed Purchase Return ${purchaseReturn.returnNumber} (₹${purchaseReturn.totalAmount}) via ${reversalVoucher.voucherNumber}. Reason: ${reason}`,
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
      { purchaseReturn, reversalVoucher, reversalEntries },
      `Purchase return ${purchaseReturn.returnNumber} reversed cleanly via voucher ${reversalVoucher.voucherNumber}`
    );
  } catch (error) {
    next(error);
  }
};
