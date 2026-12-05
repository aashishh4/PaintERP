import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { Expense } from '../models/Expense.js';
import { Party } from '../models/Party.js';
import { VoucherEntry } from '../models/VoucherEntry.js';
import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { normalizePaymentMode } from '../constants/expenseCategories.js';
import {
  EXPENSE_ATTACHMENT_DIR,
  computeFileSha256,
  removeExpenseAttachmentFile
} from '../middleware/expenseAttachmentUpload.js';
import {
  generateNextExpenseNumber,
  listSellerExpenseCategories,
  postExpenseDoubleEntry,
  resolveOrCreateExpenseLedger,
  reverseExpenseDoubleEntry
} from '../services/expenseAccountingService.js';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

/**
 * Parses YYYY-MM-DD into IST day start/end UTC Date, or standard ISO string.
 */
function parseIstDateBound(raw, isEndOfDay = false) {
  if (!raw) return null;
  const str = String(raw).trim();
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]) - 1;
    const day = Number(dateOnlyMatch[3]);
    if (isEndOfDay) {
      return new Date(Date.UTC(year, month, day + 1, 0, 0, 0, 0) - IST_OFFSET_MS - 1);
    }
    return new Date(Date.UTC(year, month, day, 0, 0, 0, 0) - IST_OFFSET_MS);
  }
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Parses an expense date input. If YYYY-MM-DD, stores at 12:00 IST (06:30 UTC)
 * so the calendar date is unambiguous across IST Day Book, Ledger, and Expense queries.
 */
function parseExpenseDate(raw) {
  if (!raw) return new Date();
  const str = String(raw).trim();
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]) - 1;
    const day = Number(dateOnlyMatch[3]);
    const check = new Date(Date.UTC(year, month, day));
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== month ||
      check.getUTCDate() !== day
    ) {
      return null;
    }
    // 12:00:00 IST == 06:30:00 UTC
    return new Date(Date.UTC(year, month, day, 6, 30, 0, 0));
  }
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function getIstPeriodBounds(referenceDate = new Date()) {
  const istNow = new Date(referenceDate.getTime() + IST_OFFSET_MS);
  const year = istNow.getUTCFullYear();
  const month = istNow.getUTCMonth();
  const day = istNow.getUTCDate();

  const todayStart = new Date(Date.UTC(year, month, day, 0, 0, 0, 0) - IST_OFFSET_MS);
  const todayEnd = new Date(Date.UTC(year, month, day + 1, 0, 0, 0, 0) - IST_OFFSET_MS - 1);
  const monthStart = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0) - IST_OFFSET_MS);
  const monthEnd = new Date(Date.UTC(year, month + 1, 1, 0, 0, 0, 0) - IST_OFFSET_MS - 1);

  return { todayStart, todayEnd, monthStart, monthEnd };
}

/**
 * GET /api/v1/expenses/categories
 */
export const getExpenseCategories = async (req, res, next) => {
  try {
    const categories = await listSellerExpenseCategories(req.sellerId);
    return ApiResponse.success(res, categories, 'Expense categories retrieved successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/expenses
 * Supports search, category, paymentStatus, paymentMode, status, fromDate, toDate (IST).
 * Returns seller-scoped summary metrics (Total, Today, This Month) and filtered expense list.
 */
export const getExpenses = async (req, res, next) => {
  try {
    const {
      category,
      paymentStatus,
      paymentMode,
      status,
      search,
      fromDate,
      toDate
    } = req.query;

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

    if (category && String(category).toUpperCase() !== 'ALL') {
      const cleanCat = String(category).trim();
      const upperCode = cleanCat.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');
      query.$and = query.$and || [];
      query.$and.push({
        $or: [
          { categoryCode: upperCode },
          { categoryLabel: { $regex: `^${cleanCat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } }
        ]
      });
    }

    if (paymentStatus && String(paymentStatus).toUpperCase() !== 'ALL') {
      query.paymentStatus = String(paymentStatus).toUpperCase();
    }

    if (paymentMode && String(paymentMode).toUpperCase() !== 'ALL') {
      const normalized = normalizePaymentMode(paymentMode);
      if (normalized) {
        query.paymentMode = normalized;
      }
    }

    if (status && String(status).toUpperCase() !== 'ALL') {
      query.status = String(status).toUpperCase();
    }

    if (startBound || endBound) {
      query.expenseDate = {};
      if (startBound) query.expenseDate.$gte = startBound;
      if (endBound) query.expenseDate.$lte = endBound;
    }

    if (search && String(search).trim()) {
      const clean = String(search).trim();
      query.$and = query.$and || [];
      query.$and.push({
        $or: [
          { title: { $regex: clean, $options: 'i' } },
          { expenseNumber: { $regex: clean, $options: 'i' } },
          { categoryLabel: { $regex: clean, $options: 'i' } },
          { payeeName: { $regex: clean, $options: 'i' } },
          { referenceNumber: { $regex: clean, $options: 'i' } },
          { notes: { $regex: clean, $options: 'i' } }
        ]
      });
    }

    const { todayStart, todayEnd, monthStart, monthEnd } = getIstPeriodBounds();
    const sellerObjectId = new mongoose.Types.ObjectId(req.sellerId);

    const [expenses, summaryAgg] = await Promise.all([
      Expense.find(query)
        .populate('partyId', 'name partyType phone')
        .populate('expenseLedgerId', 'name')
        .populate('createdBy', 'name role')
        .sort({ expenseDate: -1, createdAt: -1 })
        .lean(),
      Expense.aggregate([
        { $match: { sellerId: sellerObjectId } },
        {
          $group: {
            _id: null,
            totalExpenses: {
              $sum: { $cond: [{ $eq: ['$status', 'POSTED'] }, '$amount', 0] }
            },
            totalPaid: {
              $sum: { $cond: [{ $eq: ['$status', 'POSTED'] }, '$paidAmount', 0] }
            },
            totalOutstanding: {
              $sum: { $cond: [{ $eq: ['$status', 'POSTED'] }, '$outstandingAmount', 0] }
            },
            postedCount: {
              $sum: { $cond: [{ $eq: ['$status', 'POSTED'] }, 1, 0] }
            },
            reversedCount: {
              $sum: { $cond: [{ $eq: ['$status', 'REVERSED'] }, 1, 0] }
            },
            todayExpenses: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ['$status', 'POSTED'] },
                      { $gte: ['$expenseDate', todayStart] },
                      { $lte: ['$expenseDate', todayEnd] }
                    ]
                  },
                  '$amount',
                  0
                ]
              }
            },
            monthlyExpenses: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ['$status', 'POSTED'] },
                      { $gte: ['$expenseDate', monthStart] },
                      { $lte: ['$expenseDate', monthEnd] }
                    ]
                  },
                  '$amount',
                  0
                ]
              }
            }
          }
        }
      ])
    ]);

    const agg = summaryAgg[0] || {};
    let filteredTotal = 0;
    let filteredPaid = 0;
    let filteredOutstanding = 0;
    let filteredPostedCount = 0;

    for (const exp of expenses) {
      if (exp.status === 'POSTED') {
        filteredTotal = round2(filteredTotal + (exp.amount || 0));
        filteredPaid = round2(filteredPaid + (exp.paidAmount || 0));
        filteredOutstanding = round2(filteredOutstanding + (exp.outstandingAmount || 0));
        filteredPostedCount += 1;
      }
    }

    return ApiResponse.success(
      res,
      {
        sellerType: req.seller?.sellerType || null,
        filters: {
          category: category || 'ALL',
          paymentStatus: paymentStatus || 'ALL',
          paymentMode: paymentMode || 'ALL',
          status: status || 'ALL',
          fromDate: fromDate || null,
          toDate: toDate || null
        },
        summary: {
          totalExpenses: round2(agg.totalExpenses || 0),
          todayExpenses: round2(agg.todayExpenses || 0),
          monthlyExpenses: round2(agg.monthlyExpenses || 0),
          totalPaid: round2(agg.totalPaid || 0),
          totalOutstanding: round2(agg.totalOutstanding || 0),
          count: agg.postedCount || 0,
          reversedCount: agg.reversedCount || 0,
          filteredTotal,
          filteredPaid,
          filteredOutstanding,
          filteredCount: filteredPostedCount
        },
        expenses
      },
      'Expenses retrieved successfully'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/expenses/:id
 */
export const getExpenseById = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw ApiError.badRequest('Invalid expense ID format.');
    }

    const expense = await Expense.findOne({
      _id: req.params.id,
      sellerId: req.sellerId
    })
      .populate('partyId', 'name partyType phone gstin stateName outstandingBalance')
      .populate('expenseLedgerId', 'name groupId currentBalance')
      .populate('voucherId', 'voucherNumber voucherType voucherDate totalDebit totalCredit status narration')
      .populate('reversalVoucherId', 'voucherNumber voucherType voucherDate totalDebit totalCredit status narration')
      .populate('createdBy', 'name email role')
      .populate('reversedBy', 'name email role')
      .lean();

    if (!expense) {
      throw ApiError.notFound('Expense record not found');
    }

    const voucherIds = [];
    if (expense.voucherId?._id) voucherIds.push(expense.voucherId._id);
    if (expense.reversalVoucherId?._id) voucherIds.push(expense.reversalVoucherId._id);

    const allEntries = voucherIds.length
      ? await VoucherEntry.find({
          sellerId: req.sellerId,
          voucherId: { $in: voucherIds }
        })
          .populate('ledgerId', 'name groupId')
          .populate('partyId', 'name partyType')
          .sort({ createdAt: 1 })
          .lean()
      : [];

    const voucherEntries = expense.voucherId?._id
      ? allEntries.filter((e) => String(e.voucherId) === String(expense.voucherId._id))
      : [];

    const reversalEntries = expense.reversalVoucherId?._id
      ? allEntries.filter((e) => String(e.voucherId) === String(expense.reversalVoucherId._id))
      : [];

    return ApiResponse.success(
      res,
      {
        expense,
        voucherEntries,
        reversalEntries,
        attachmentUrl: expense.attachment?.storedName
          ? `/api/v1/expenses/${expense._id}/attachment`
          : null
      },
      'Expense details retrieved successfully'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/expenses
 * Creates an Expense and posts ONE balanced double-entry accounting voucher.
 * Never trusts sellerId from frontend — strictly uses req.sellerId.
 */
export const createExpense = async (req, res, next) => {
  const uploadedFilePath = req.file?.path || null;

  try {
    const {
      expenseDate,
      category,
      categoryCode,
      expenseLedgerId,
      title,
      amount,
      paymentMode,
      paidAmount,
      partyId,
      payeeName,
      referenceNumber,
      notes,
      branchId,
      clientRequestId
    } = req.body;

    // 1. Prevent accidental duplicate posting via optional idempotency key
    const cleanClientReqId =
      clientRequestId && String(clientRequestId).trim()
        ? String(clientRequestId).trim()
        : undefined;

    if (cleanClientReqId) {
      const existingByReq = await Expense.findOne({
        sellerId: req.sellerId,
        clientRequestId: cleanClientReqId
      }).lean();
      if (existingByReq) {
        if (uploadedFilePath) {
          await removeExpenseAttachmentFile(uploadedFilePath);
        }
        throw ApiError.conflict(
          `This expense request was already recorded as ${existingByReq.expenseNumber}.`
        );
      }
    }

    // 2. Validate required fields & numeric amounts
    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) {
      throw ApiError.badRequest('Expense title / description is required.');
    }

    const numAmount = round2(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      throw ApiError.badRequest('Expense amount must be a positive number greater than 0.');
    }

    const parsedDate = parseExpenseDate(expenseDate);
    if (!parsedDate) {
      throw ApiError.badRequest('Invalid expense date. Use YYYY-MM-DD format.');
    }

    const normalizedMode = normalizePaymentMode(paymentMode || 'CASH');
    if (!normalizedMode) {
      throw ApiError.badRequest('Payment mode must be one of: CASH, UPI, BANK, CHEQUE.');
    }

    const hasExplicitPaidAmount =
      paidAmount !== undefined && paidAmount !== null && String(paidAmount).trim() !== '';
    const numPaid = hasExplicitPaidAmount ? round2(paidAmount) : numAmount;

    if (!Number.isFinite(numPaid) || numPaid < 0) {
      throw ApiError.badRequest('Paid amount cannot be negative.');
    }
    if (numPaid > numAmount) {
      throw ApiError.badRequest('Paid amount cannot exceed the total expense amount.');
    }

    const numOutstanding = round2(numAmount - numPaid);
    const paymentStatus =
      numOutstanding === 0 ? 'PAID' : numPaid > 0 ? 'PARTIAL' : 'UNPAID';

    // 3. Resolve expense category & AccountLedger (tenant-scoped)
    const categoryInput = categoryCode || category;
    if (!categoryInput && !expenseLedgerId) {
      throw ApiError.badRequest('Expense category is required.');
    }

    const resolvedCategory = await resolveOrCreateExpenseLedger(
      req.sellerId,
      categoryInput,
      expenseLedgerId || null
    );

    // 4. Optional Supplier / Payee Party verification (strict tenant isolation)
    let linkedParty = null;
    if (partyId && String(partyId).trim()) {
      if (!mongoose.Types.ObjectId.isValid(partyId)) {
        throw ApiError.badRequest('Invalid supplier / payee party ID.');
      }
      linkedParty = await Party.findOne({
        _id: partyId,
        sellerId: req.sellerId
      });
      if (!linkedParty) {
        throw ApiError.notFound('Selected supplier / payee party was not found in your organization.');
      }
    }

    const resolvedPayeeName = linkedParty
      ? linkedParty.name
      : String(payeeName || '').trim();

    // 5. Optional receipt attachment metadata
    let attachment = null;
    if (req.file) {
      const sha256 = await computeFileSha256(req.file.path);
      attachment = {
        originalName: req.file.originalname || path.basename(req.file.path),
        storedName: path.basename(req.file.path),
        mimeType: req.file.mimetype || 'application/octet-stream',
        size: req.file.size || 0,
        sha256
      };
    }

    // 6. Generate sequential expense number & persist Expense
    const expenseNumber = await generateNextExpenseNumber(req.sellerId, parsedDate);

    const expense = await Expense.create({
      sellerId: req.sellerId,
      branchId: branchId && mongoose.Types.ObjectId.isValid(branchId) ? branchId : null,
      expenseNumber,
      expenseDate: parsedDate,
      categoryCode: resolvedCategory.categoryCode,
      categoryLabel: resolvedCategory.categoryLabel,
      accountGroupName: resolvedCategory.accountGroupName,
      expenseLedgerId: resolvedCategory.ledger._id,
      title: cleanTitle,
      amount: numAmount,
      paymentMode: normalizedMode,
      paidAmount: numPaid,
      outstandingAmount: numOutstanding,
      paymentStatus,
      partyId: linkedParty?._id || null,
      payeeName: resolvedPayeeName,
      referenceNumber: String(referenceNumber || '').trim(),
      notes: String(notes || '').trim(),
      attachment,
      status: 'POSTED',
      clientRequestId: cleanClientReqId,
      createdBy: req.user?._id || null
    });

    // 7. Post ONE balanced double-entry voucher & reconcile PartyLedger (rollback Expense on failure)
    let postedResult;
    try {
      postedResult = await postExpenseDoubleEntry({
        expense,
        party: linkedParty,
        user: req.user
      });
    } catch (accountingError) {
      await Expense.deleteOne({ _id: expense._id });
      throw accountingError;
    }

    expense.voucherId = postedResult.voucher._id;
    expense.voucherNumber = postedResult.voucher.voucherNumber;
    await expense.save();

    // 8. Audit trail
    await logAuditEvent({
      sellerId: req.sellerId,
      userId: req.user?._id,
      userName: req.user?.name,
      userRole: req.user?.role,
      action: 'CREATE',
      module: 'ACCOUNTING',
      entityType: 'Expense',
      entityId: expense._id.toString(),
      description: `Recorded expense ${expense.expenseNumber} [${expense.categoryLabel}] ₹${expense.amount} (Paid: ₹${expense.paidAmount}, Outstanding: ₹${expense.outstandingAmount}, Voucher: ${expense.voucherNumber})`,
      ipAddress: req.ip
    });

    const populatedExpense = await Expense.findById(expense._id)
      .populate('partyId', 'name partyType phone')
      .populate('expenseLedgerId', 'name')
      .populate('voucherId', 'voucherNumber voucherType voucherDate totalDebit totalCredit status')
      .lean();

    const populatedEntries = await VoucherEntry.find({
      sellerId: req.sellerId,
      voucherId: postedResult.voucher._id
    })
      .populate('ledgerId', 'name')
      .lean();

    return ApiResponse.created(
      res,
      {
        expense: populatedExpense,
        voucher: postedResult.voucher,
        voucherEntries: populatedEntries
      },
      `Expense ${expense.expenseNumber} recorded and posted to accounting (${expense.voucherNumber})`
    );
  } catch (error) {
    if (uploadedFilePath) {
      try {
        await removeExpenseAttachmentFile(uploadedFilePath);
      } catch {
        // Ignore file cleanup failure
      }
    }
    next(error);
  }
};

/**
 * PUT /api/v1/expenses/:id
 * Accounting integrity rule: posted expenses are immutable; corrections must go through reversal.
 */
export const updateExpense = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw ApiError.badRequest('Invalid expense ID format.');
    }

    const expense = await Expense.findOne({
      _id: req.params.id,
      sellerId: req.sellerId
    }).lean();

    if (!expense) {
      throw ApiError.notFound('Expense record not found');
    }

    throw ApiError.badRequest(
      'Posted expenses cannot be edited directly to preserve double-entry accounting integrity. Please reverse this expense and record a corrected entry.'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/v1/expenses/:id/reverse
 * Controlled accounting reversal: posts a balanced reversal voucher, reverses PartyLedger if linked,
 * and marks the expense as REVERSED without deleting any posted voucher.
 */
export const reverseExpense = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw ApiError.badRequest('Invalid expense ID format.');
    }

    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 3) {
      throw ApiError.badRequest('Please provide a brief reversal reason (at least 3 characters).');
    }

    const expense = await Expense.findOne({
      _id: req.params.id,
      sellerId: req.sellerId
    });

    if (!expense) {
      throw ApiError.notFound('Expense record not found');
    }

    if (expense.status === 'REVERSED' || expense.reversalVoucherId) {
      throw ApiError.conflict(`Expense ${expense.expenseNumber} has already been reversed.`);
    }

    const { reversalVoucher } = await reverseExpenseDoubleEntry({
      expense,
      user: req.user,
      reason
    });

    expense.status = 'REVERSED';
    expense.reversalVoucherId = reversalVoucher._id;
    expense.reversalVoucherNumber = reversalVoucher.voucherNumber;
    expense.reversedBy = req.user?._id || null;
    expense.reversedAt = new Date();
    expense.reversalReason = reason;
    await expense.save();

    await logAuditEvent({
      sellerId: req.sellerId,
      userId: req.user?._id,
      userName: req.user?.name,
      userRole: req.user?.role,
      action: 'CANCEL',
      module: 'ACCOUNTING',
      entityType: 'Expense',
      entityId: expense._id.toString(),
      description: `Reversed expense ${expense.expenseNumber} (₹${expense.amount}) via voucher ${reversalVoucher.voucherNumber}. Reason: ${reason}`,
      ipAddress: req.ip
    });

    const populatedExpense = await Expense.findById(expense._id)
      .populate('partyId', 'name partyType phone')
      .populate('expenseLedgerId', 'name')
      .populate('voucherId', 'voucherNumber voucherType voucherDate totalDebit totalCredit status')
      .populate('reversalVoucherId', 'voucherNumber voucherType voucherDate totalDebit totalCredit status')
      .populate('reversedBy', 'name email role')
      .lean();

    const reversalEntries = await VoucherEntry.find({
      sellerId: req.sellerId,
      voucherId: reversalVoucher._id
    })
      .populate('ledgerId', 'name')
      .lean();

    return ApiResponse.success(
      res,
      {
        expense: populatedExpense,
        reversalVoucher,
        reversalEntries
      },
      `Expense ${expense.expenseNumber} reversed cleanly via voucher ${reversalVoucher.voucherNumber}`
    );
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/v1/expenses/:id/attachment
 * Authenticated, tenant-isolated download of an expense bill / receipt attachment.
 */
export const downloadExpenseAttachment = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      throw ApiError.badRequest('Invalid expense ID format.');
    }

    const expense = await Expense.findOne({
      _id: req.params.id,
      sellerId: req.sellerId
    }).lean();

    if (!expense || !expense.attachment?.storedName) {
      throw ApiError.notFound('Receipt attachment not found for this expense.');
    }

    const safeFileName = path.basename(expense.attachment.storedName);
    const fullPath = path.join(EXPENSE_ATTACHMENT_DIR, safeFileName);
    if (!fs.existsSync(fullPath)) {
      throw ApiError.notFound('Stored receipt file could not be located on the server.');
    }

    res.setHeader('Content-Type', expense.attachment.mimeType || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${(expense.attachment.originalName || safeFileName).replace(/"/g, '')}"`
    );
    return res.sendFile(fullPath);
  } catch (error) {
    next(error);
  }
};
