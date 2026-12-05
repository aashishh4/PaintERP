import mongoose from 'mongoose';
import { Invoice } from '../models/Invoice.js';
import { InventoryBatch } from '../models/InventoryBatch.js';
import { Party } from '../models/Party.js';
import { PartyLedger } from '../models/PartyLedger.js';
import { Product } from '../models/Product.js';
import { SalesReturn } from '../models/SalesReturn.js';
import { StockMovement } from '../models/StockMovement.js';
import { Voucher } from '../models/Voucher.js';
import { VoucherEntry } from '../models/VoucherEntry.js';
import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { generateNextInvoiceNumber } from '../services/invoiceNumberService.js';
import { calculateGST } from '../services/gstEngine.js';
import {
  autoPostInvoiceVoucher,
  postDoubleEntryVoucher
} from '../services/accountingEngine.js';
import {
  recordStockMovement,
  runWithOptionalTransaction
} from '../services/stockMovementService.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { streamInvoicePdf } from '../services/pdfInvoiceService.js';
import { createInvoiceForSeller } from '../services/invoiceService.js';
import { parseDateBound } from './ledgerController.js';

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export const getInvoices = async (req, res, next) => {
  try {
    const { status, paymentStatus, search, partyId, fromDate, toDate } = req.query;

    const query = { sellerId: req.sellerId };

    if (status) {
      query.status = status;
    }

    if (paymentStatus) {
      query.paymentStatus = paymentStatus;
    }

    if (partyId) {
      if (!mongoose.Types.ObjectId.isValid(partyId)) {
        throw ApiError.badRequest('Invalid partyId format.');
      }
      query.partyId = partyId;
    }

    if (fromDate || toDate) {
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

      query.invoiceDate = {};
      if (startBound) query.invoiceDate.$gte = startBound;
      if (endBound) query.invoiceDate.$lte = endBound;
    }

    if (search) {
      query.$or = [
        { invoiceNumber: { $regex: search, $options: 'i' } },
        { 'buyerDetails.name': { $regex: search, $options: 'i' } },
        { 'buyerDetails.gstin': { $regex: search, $options: 'i' } }
      ];
    }

    const invoices = await Invoice.find(query)
      .populate('partyId', 'name phone gstin')
      .sort({ invoiceDate: -1, createdAt: -1 });

    return ApiResponse.success(res, invoices, 'Invoices retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const getInvoiceById = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw ApiError.badRequest('Invalid invoice ID format.');
    }

    const invoice = await Invoice.findOne({
      _id: req.params.id,
      sellerId: req.sellerId
    })
      .populate('partyId')
      .populate('sellerId');

    if (!invoice) {
      throw ApiError.notFound('Tax Invoice not found');
    }

    return ApiResponse.success(res, invoice, 'Invoice details retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const createInvoice = async (req, res, next) => {
  try {
    const { invoice } = await createInvoiceForSeller({
      sellerId: req.sellerId,
      seller: req.seller,
      user: req.user,
      ipAddress: req.ip,
      payload: req.body
    });

    return ApiResponse.created(
      res,
      invoice,
      `Tax invoice ${invoice.invoiceNumber} generated successfully`
    );
  } catch (error) {
    next(error);
  }
};

export const cancelInvoice = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw ApiError.badRequest('Invalid invoice ID format.');
    }

    const reason = String(req.body?.reason || '').trim() || 'Invoice cancelled by authorized operator';

    const invoice = await Invoice.findOne({
      _id: req.params.id,
      sellerId: req.sellerId
    });

    if (!invoice) {
      throw ApiError.notFound('Invoice not found');
    }

    // 1. Prevent duplicate cancellation
    if (invoice.status === 'CANCELLED' || invoice.reversalVoucherId) {
      throw ApiError.conflict(`Invoice #${invoice.invoiceNumber} is already cancelled.`);
    }

    // 2. Prevent cancellation if active (non-reversed) Sales Returns exist
    const activeReturnCount = await SalesReturn.countDocuments({
      sellerId: req.sellerId,
      invoiceId: invoice._id,
      status: { $ne: 'REVERSED' }
    });
    if (activeReturnCount > 0) {
      throw ApiError.badRequest(
        `Cannot cancel invoice #${invoice.invoiceNumber} because ${activeReturnCount} active sales return(s) exist against it. Reverse the sales return(s) first.`
      );
    }

    // 3. Reverse the original accounting voucher with a separate balanced JOURNAL reversal voucher
    let reversalVoucher = await Voucher.findOne({
      sellerId: req.sellerId,
      'sourceEntity.entityType': 'InvoiceCancellation',
      'sourceEntity.entityId': invoice._id,
      status: 'POSTED'
    });

    if (!reversalVoucher) {
      const originalVoucher = invoice.voucherId
        ? await Voucher.findOne({ _id: invoice.voucherId, sellerId: req.sellerId }).lean()
        : await Voucher.findOne({
            sellerId: req.sellerId,
            'sourceEntity.entityType': 'Invoice',
            'sourceEntity.entityId': invoice._id,
            status: 'POSTED'
          }).lean();

      if (originalVoucher) {
        const originalEntries = await VoucherEntry.find({
          sellerId: req.sellerId,
          voucherId: originalVoucher._id
        }).lean();

        if (!originalEntries.length) {
          throw ApiError.internal(
            `Original accounting entries for invoice #${invoice.invoiceNumber} could not be found.`
          );
        }

        const reversedEntries = originalEntries.map((entry) => ({
          ledgerId: entry.ledgerId,
          entryType: entry.entryType === 'DR' ? 'CR' : 'DR',
          amount: round2(entry.amount),
          partyId: entry.partyId || null,
          narration: `Cancellation reversal of Sales Invoice ${invoice.invoiceNumber}: ${reason}`
        }));

        const { voucher } = await postDoubleEntryVoucher({
          sellerId: req.sellerId,
          branchId: originalVoucher.branchId || null,
          voucherType: 'JOURNAL',
          voucherDate: new Date(),
          referenceNumber: invoice.invoiceNumber,
          narration: `REVERSAL of Sales Invoice ${invoice.invoiceNumber} (${reason})`,
          entries: reversedEntries,
          sourceEntity: { entityType: 'InvoiceCancellation', entityId: invoice._id },
          createdBy: req.user?._id || null,
          fiscalYear: originalVoucher.fiscalYear || '26-27'
        });
        reversalVoucher = voucher;
      }
    }

    // 4. Restore seller-owned inventory batches ONLY for quantities actually deducted + log INVOICE_CANCEL_IN
    for (let idx = 0; idx < (invoice.items || []).length; idx += 1) {
      const item = invoice.items[idx];
      if (!item.batchId || !(Number(item.quantity) > 0)) continue;

      const updatedBatch = await InventoryBatch.findOneAndUpdate(
        { _id: item.batchId, sellerId: req.sellerId },
        {
          $inc: { availableQuantity: item.quantity },
          $set: { status: 'ACTIVE' }
        },
        { new: true }
      );

      if (updatedBatch) {
        const beforeQty = Math.max(0, round2(updatedBatch.availableQuantity - item.quantity));
        const damagedQty = Number(updatedBatch.damagedQuantity) || 0;
        await recordStockMovement({
          sellerId: req.sellerId,
          productId: item.productId,
          batchId: updatedBatch._id,
          batchNumber: updatedBatch.batchNumber,
          packSize: item.packSize || updatedBatch.packSize,
          shadeCode: item.shadeCode || updatedBatch.shadeCode || '',
          shadeName: item.shadeName || updatedBatch.shadeName || '',
          movementType: 'INVOICE_CANCEL_IN',
          quantity: item.quantity,
          availableQuantityBefore: beforeQty,
          availableQuantityAfter: round2(updatedBatch.availableQuantity),
          damagedQuantityBefore: damagedQty,
          damagedQuantityAfter: damagedQty,
          unitCost: Number(updatedBatch.unitCost || updatedBatch.costPrice || 0),
          referenceType: 'INVOICE_CANCEL',
          referenceId: invoice._id,
          referenceNumber: invoice.invoiceNumber,
          idempotencyKey: `INVOICE_CANCEL_IN:${invoice._id}:${item._id || idx}`,
          remarks: `Stock restored on cancellation of Invoice ${invoice.invoiceNumber}: ${reason}`,
          createdBy: req.user?._id || null
        });
      }
    }

    // 5. Reverse customer outstanding balance & record reconciled PartyLedger entry
    const party = await Party.findOne({ _id: invoice.partyId, sellerId: req.sellerId });
    if (party) {
      const dueAmt = round2(invoice.dueAmount || 0);
      const paidAmt = round2(invoice.paidAmount || 0);
      const advanceAmt = round2(invoice.advanceAdjustedAmount || 0);
      const settledAmt = round2(paidAmt + advanceAmt);
      const grandAmt = round2(invoice.grandTotal || 0);

      party.outstandingBalance = round2((party.outstandingBalance || 0) - dueAmt);
      await party.save();

      // Net PartyLedger impact: debit(settledAmt) - credit(grandAmt) = -dueAmt, exact inverse of original invoice!
      await PartyLedger.create({
        sellerId: req.sellerId,
        partyId: party._id,
        date: new Date(),
        entryType: 'CREDIT_NOTE',
        referenceNumber: reversalVoucher?.voucherNumber || `CN-${invoice.invoiceNumber}`,
        description: `Cancellation of Sales Invoice #${invoice.invoiceNumber} (${reason})`,
        debit: settledAmt,
        credit: grandAmt,
        runningBalance: party.outstandingBalance
      });
    }

    // 6. Preserve original invoice immutably with cancellation audit fields
    invoice.status = 'CANCELLED';
    invoice.reversalVoucherId = reversalVoucher?._id || null;
    invoice.reversalVoucherNumber = reversalVoucher?.voucherNumber || '';
    invoice.cancelledAt = new Date();
    invoice.cancelledBy = req.user?._id || null;
    invoice.cancellationReason = reason;
    await invoice.save();

    await logAuditEvent({
      sellerId: req.sellerId,
      userId: req.user?._id,
      userName: req.user?.name,
      userRole: req.user?.role,
      action: 'CANCEL',
      module: 'BILLING',
      entityType: 'Invoice',
      entityId: invoice._id.toString(),
      description: `Cancelled Sales Invoice ${invoice.invoiceNumber} (₹${invoice.grandTotal}, Reversal Voucher: ${invoice.reversalVoucherNumber || 'N/A'}). Reason: ${reason}`,
      ipAddress: req.ip
    });

    return ApiResponse.success(
      res,
      {
        invoice,
        reversalVoucher
      },
      `Invoice #${invoice.invoiceNumber} cancelled, stock restored, and accounting reversed`
    );
  } catch (error) {
    next(error);
  }
};

export const downloadInvoicePdf = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw ApiError.badRequest('Invalid invoice ID format.');
    }

    const invoice = await Invoice.findOne({
      _id: req.params.id,
      sellerId: req.sellerId
    })
      .populate('partyId')
      .populate('sellerId');

    if (!invoice) {
      throw ApiError.notFound('Tax Invoice not found');
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="Invoice-${invoice.invoiceNumber}.pdf"`
    );

    streamInvoicePdf(invoice, res);
  } catch (error) {
    next(error);
  }
};
