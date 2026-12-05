import mongoose from 'mongoose';
import { Payment } from '../models/Payment.js';
import { Party } from '../models/Party.js';
import { Invoice } from '../models/Invoice.js';
import { PartyLedger } from '../models/PartyLedger.js';
import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { generateNextPaymentNumber } from '../services/invoiceNumberService.js';
import { autoPostPaymentVoucher } from '../services/accountingEngine.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { parseDateBound } from './ledgerController.js';

export const getPayments = async (req, res, next) => {
  try {
    const { paymentType, partyId, fromDate, toDate, search } = req.query;

    const query = { sellerId: req.sellerId };
    if (paymentType) {
      query.paymentType = paymentType;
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

      query.paymentDate = {};
      if (startBound) query.paymentDate.$gte = startBound;
      if (endBound) query.paymentDate.$lte = endBound;
    }

    if (search) {
      query.$or = [
        { voucherNumber: { $regex: search, $options: 'i' } },
        { referenceNumber: { $regex: search, $options: 'i' } }
      ];
    }

    const payments = await Payment.find(query)
      .populate('partyId', 'name gstin phone stateName')
      .populate('invoiceId', 'invoiceNumber grandTotal dueAmount')
      .sort({ paymentDate: -1, createdAt: -1 });

    return ApiResponse.success(res, payments, 'Payment records retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const recordPayment = async (req, res, next) => {
  let createdPaymentId = null;

  try {
    const {
      partyId,
      paymentType,
      amount,
      paymentMode,
      bankAccountId,
      referenceNumber,
      invoiceId,
      allocations,
      unallocatedAmount,
      paymentDate,
      clientRequestId,
      notes
    } = req.body;

    // 1. Duplicate submission protection
    const cleanClientReqId =
      clientRequestId && String(clientRequestId).trim()
        ? String(clientRequestId).trim()
        : undefined;

    if (cleanClientReqId) {
      const existing = await Payment.findOne({
        sellerId: req.sellerId,
        clientRequestId: cleanClientReqId
      }).lean();
      if (existing) {
        throw ApiError.conflict(
          `Duplicate payment submission blocked. Already recorded as ${existing.voucherNumber}.`
        );
      }
    }

    const numAmount = Math.round((Number(amount) || 0) * 100) / 100;
    if (!partyId || !numAmount || numAmount <= 0) {
      throw ApiError.badRequest('Valid party and payment amount (> 0) are required');
    }

    const party = await Party.findOne({
      _id: partyId,
      sellerId: req.sellerId
    });

    if (!party) {
      throw ApiError.notFound('Party account not found');
    }

    const type = paymentType || 'RECEIPT';
    const voucherNumber = await generateNextPaymentNumber(req.sellerId, type);

    let linkedInvoice = null;
    if (invoiceId) {
      linkedInvoice = await Invoice.findOne({
        _id: invoiceId,
        sellerId: req.sellerId
      });
    }

    const payment = await Payment.create({
      sellerId: req.sellerId,
      partyId: party._id,
      partyName: party.name,
      paymentType: type,
      voucherNumber,
      paymentDate: paymentDate || new Date(),
      amount: numAmount,
      paymentMode: paymentMode || 'UPI',
      bankAccountId: bankAccountId || null,
      referenceNumber: referenceNumber || '',
      invoiceId: linkedInvoice?._id,
      allocations: Array.isArray(allocations) ? allocations : [],
      unallocatedAmount: Number(unallocatedAmount) || 0,
      clientRequestId: cleanClientReqId,
      notes: notes || ''
    });
    createdPaymentId = payment._id;

    // Auto-post double-entry accounting voucher FIRST (throws on failure -> atomic rollback)
    const accountingVoucher = await autoPostPaymentVoucher(payment, req.user);
    payment.voucherId = accountingVoucher._id;
    await payment.save();

    // Update linked invoice only after accounting succeeded
    if (linkedInvoice) {
      linkedInvoice.paidAmount = Math.round(((linkedInvoice.paidAmount || 0) + numAmount) * 100) / 100;
      linkedInvoice.dueAmount = Math.round(Math.max(0, linkedInvoice.grandTotal - linkedInvoice.paidAmount) * 100) / 100;
      linkedInvoice.paymentStatus =
        linkedInvoice.dueAmount === 0
          ? 'PAID'
          : linkedInvoice.paidAmount > 0
          ? 'PARTIAL'
          : 'UNPAID';
      await linkedInvoice.save();
    }

    // Update Party Outstanding Balance
    if (type === 'RECEIPT') {
      party.outstandingBalance = Math.round(((party.outstandingBalance || 0) - numAmount) * 100) / 100;
    } else {
      party.outstandingBalance = Math.round(((party.outstandingBalance || 0) + numAmount) * 100) / 100;
    }
    await party.save();

    // Create PartyLedger Entry
    await PartyLedger.create({
      sellerId: req.sellerId,
      partyId: party._id,
      date: payment.paymentDate,
      entryType: 'PAYMENT',
      referenceNumber: voucherNumber,
      description: `${type === 'RECEIPT' ? 'Received from' : 'Paid to'} ${party.name} (${paymentMode || 'UPI'}${referenceNumber ? ' Ref: ' + referenceNumber : ''})`,
      debit: type === 'PAYMENT' ? numAmount : 0,
      credit: type === 'RECEIPT' ? numAmount : 0,
      runningBalance: party.outstandingBalance
    });

    // Audit log
    await logAuditEvent({
      sellerId: req.sellerId,
      userId: req.user?._id,
      userName: req.user?.name,
      userRole: req.user?.role,
      action: 'CREATE',
      module: 'ACCOUNTING',
      entityType: 'Payment',
      entityId: payment._id.toString(),
      description: `Recorded ${type} voucher ${voucherNumber} for ₹${numAmount} (${party.name}, GL: ${accountingVoucher.voucherNumber})`,
      ipAddress: req.ip
    });

    return ApiResponse.created(res, payment, `Payment voucher ${voucherNumber} recorded successfully`);
  } catch (error) {
    if (createdPaymentId) {
      await Payment.deleteOne({ _id: createdPaymentId }).catch(() => {});
    }
    next(error);
  }
};
