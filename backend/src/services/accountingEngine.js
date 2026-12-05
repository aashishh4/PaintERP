import mongoose from 'mongoose';
import { Voucher } from '../models/Voucher.js';
import { VoucherEntry } from '../models/VoucherEntry.js';
import { AccountLedger } from '../models/AccountLedger.js';
import { AccountGroup } from '../models/AccountGroup.js';
import { BankAccount } from '../models/BankAccount.js';
import { Party } from '../models/Party.js';
import { ApiError } from '../utils/apiError.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { seedDefaultChartOfAccounts, getOrCreatePartyLedger } from './chartOfAccountsService.js';

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

const BANK_PAYMENT_MODES = new Set([
  'UPI',
  'BANK',
  'BANK_TRANSFER',
  'NEFT',
  'RTGS',
  'IMPS',
  'CARD',
  'CHEQUE'
]);

/**
 * Resolves the exact Cash or Bank AccountLedger for a given paymentMode.
 * - CASH -> Cash ledger under Cash-in-Hand.
 * - UPI / BANK_TRANSFER / NEFT / RTGS / IMPS / CARD / CHEQUE -> Selected BankAccount ledger,
 *   active seller BankAccount ledger, existing Bank Accounts ledger, or auto-created Bank Account
 *   under the Bank Accounts group.
 * - NEVER silently falls back to Cash for non-Cash payment modes.
 * - Throws an actionable ApiError if the required account configuration is missing or invalid.
 */
export const resolveSettlementAccountLedger = async (
  sellerId,
  { paymentMode = 'CASH', bankAccountId = null, bankLedgerId = null } = {}
) => {
  await seedDefaultChartOfAccounts(sellerId);

  const normalizedMode = String(paymentMode || 'CASH').trim().toUpperCase();

  if (normalizedMode === 'CASH') {
    const cashLedger = await AccountLedger.findOne({
      sellerId,
      name: 'Cash',
      status: 'ACTIVE'
    }).populate('groupId');

    if (!cashLedger) {
      throw ApiError.badRequest(
        'Cash account ledger is missing or inactive in Chart of Accounts. Please configure a Cash ledger under Cash-in-Hand.'
      );
    }
    return { ledger: cashLedger, bankAccount: null, mode: 'CASH' };
  }

  if (!BANK_PAYMENT_MODES.has(normalizedMode)) {
    throw ApiError.badRequest(
      `Unsupported payment mode "${paymentMode}". Use CASH, UPI, BANK_TRANSFER, NEFT, RTGS, IMPS, CARD, or CHEQUE.`
    );
  }

  // 1. Explicit BankAccount ID supplied
  if (bankAccountId) {
    if (!mongoose.Types.ObjectId.isValid(bankAccountId)) {
      throw ApiError.badRequest('Invalid bankAccountId format.');
    }
    const bankAcc = await BankAccount.findOne({
      _id: bankAccountId,
      sellerId,
      isActive: true
    });
    if (!bankAcc) {
      throw ApiError.badRequest(
        'Selected Bank Account was not found or is inactive in your organization.'
      );
    }
    if (!bankAcc.ledgerId) {
      throw ApiError.badRequest(
        `Bank Account "${bankAcc.accountName}" is not linked to a Chart of Accounts ledger. Please link a Bank Accounts ledger before posting ${normalizedMode} transactions.`
      );
    }
    const linkedLedger = await AccountLedger.findOne({
      _id: bankAcc.ledgerId,
      sellerId,
      status: 'ACTIVE'
    }).populate('groupId');
    if (!linkedLedger) {
      throw ApiError.badRequest(
        `Linked ledger for Bank Account "${bankAcc.accountName}" is missing or inactive.`
      );
    }
    return { ledger: linkedLedger, bankAccount: bankAcc, mode: normalizedMode };
  }

  // 2. Explicit Bank AccountLedger ID supplied
  if (bankLedgerId) {
    if (!mongoose.Types.ObjectId.isValid(bankLedgerId)) {
      throw ApiError.badRequest('Invalid bankLedgerId format.');
    }
    const ledger = await AccountLedger.findOne({
      _id: bankLedgerId,
      sellerId,
      status: 'ACTIVE'
    }).populate('groupId');
    if (!ledger || ledger.groupId?.name !== 'Bank Accounts') {
      throw ApiError.badRequest(
        'Selected bank ledger was not found under Bank Accounts in your organization.'
      );
    }
    const bankAcc = await BankAccount.findOne({
      sellerId,
      ledgerId: ledger._id,
      isActive: true
    });
    return { ledger, bankAccount: bankAcc || null, mode: normalizedMode };
  }

  // 3. Seller's primary active BankAccount with linked ledger
  const primaryBankAcc = await BankAccount.findOne({
    sellerId,
    isActive: true,
    ledgerId: { $ne: null }
  }).sort({ createdAt: 1 });

  if (primaryBankAcc?.ledgerId) {
    const linkedLedger = await AccountLedger.findOne({
      _id: primaryBankAcc.ledgerId,
      sellerId,
      status: 'ACTIVE'
    }).populate('groupId');
    if (linkedLedger) {
      return { ledger: linkedLedger, bankAccount: primaryBankAcc, mode: normalizedMode };
    }
  }

  // 4. Existing active ledger under Bank Accounts group
  const bankGroup = await AccountGroup.findOne({ sellerId, name: 'Bank Accounts' });
  if (!bankGroup) {
    throw ApiError.badRequest(
      `Bank Accounts group is not configured in Chart of Accounts. Please configure a Bank Account before recording ${normalizedMode} payments (never falls back to Cash).`
    );
  }

  let bankLedger = await AccountLedger.findOne({
    sellerId,
    groupId: bankGroup._id,
    status: 'ACTIVE'
  })
    .populate('groupId')
    .sort({ isDefault: -1, createdAt: 1 });

  // 5. Auto-provision default Bank Account ledger under Bank Accounts group if none exists yet
  if (!bankLedger) {
    const created = await AccountLedger.create({
      sellerId,
      groupId: bankGroup._id,
      name: 'Bank Account',
      code: 'BANK_MAIN',
      openingBalance: 0,
      openingBalanceType: 'DR',
      currentBalance: 0,
      isDefault: true,
      status: 'ACTIVE'
    });
    bankLedger = await AccountLedger.findById(created._id).populate('groupId');
  }

  return { ledger: bankLedger, bankAccount: null, mode: normalizedMode };
};

/**
 * Generate a sequential voucher number (collision-safe max sequence per seller/type/FY)
 */
export const generateNextVoucherNumber = async (sellerId, voucherType, fiscalYear = '26-27') => {
  const typePrefixMap = {
    SALES: 'SAL',
    PURCHASE: 'PUR',
    PAYMENT: 'PAY',
    RECEIPT: 'RCT',
    CONTRA: 'CON',
    JOURNAL: 'JRN',
    DEBIT_NOTE: 'DBN',
    CREDIT_NOTE: 'CRN',
    PAYROLL: 'PAYR',
    STOCK_JOURNAL: 'STJ'
  };

  const prefix = typePrefixMap[voucherType] || 'VCH';
  const regexPrefix = `^${prefix}/${fiscalYear}/`;
  const last = await Voucher.findOne({
    sellerId,
    voucherType,
    fiscalYear,
    voucherNumber: { $regex: regexPrefix }
  })
    .sort({ voucherNumber: -1 })
    .select('voucherNumber')
    .lean();

  let nextSeq = 1;
  if (last?.voucherNumber) {
    const tail = Number(last.voucherNumber.split('/').pop());
    if (!Number.isNaN(tail) && tail >= 1) {
      nextSeq = tail + 1;
    }
  }
  const paddedSeq = String(nextSeq).padStart(4, '0');
  return `${prefix}/${fiscalYear}/${paddedSeq}`;
};

/**
 * Post a balanced double-entry voucher
 */
export const postDoubleEntryVoucher = async ({
  sellerId,
  branchId = null,
  voucherType,
  voucherNumber,
  voucherDate = new Date(),
  referenceNumber = '',
  narration = '',
  entries = [],
  sourceEntity = { entityType: '', entityId: null },
  createdBy = null,
  fiscalYear = '26-27'
}) => {
  if (!entries || entries.length < 2) {
    throw ApiError.badRequest('A voucher must contain at least two entries (Debit and Credit)');
  }

  // Calculate and balance DR vs CR
  let totalDebit = 0;
  let totalCredit = 0;

  for (const entry of entries) {
    const amt = parseFloat(entry.amount);
    if (isNaN(amt) || amt <= 0) {
      throw ApiError.badRequest('Entry amount must be a positive number');
    }
    if (entry.entryType === 'DR') {
      totalDebit += amt;
    } else if (entry.entryType === 'CR') {
      totalCredit += amt;
    } else {
      throw ApiError.badRequest('Entry type must be DR or CR');
    }
  }

  totalDebit = Math.round(totalDebit * 100) / 100;
  totalCredit = Math.round(totalCredit * 100) / 100;

  if (Math.abs(totalDebit - totalCredit) > 0.05) {
    throw ApiError.badRequest(
      `Voucher is not balanced! Total Debit (₹${totalDebit.toFixed(2)}) must equal Total Credit (₹${totalCredit.toFixed(2)})`
    );
  }

  // Auto-generate voucher number if not supplied
  const cleanVoucherNumber =
    voucherNumber || (await generateNextVoucherNumber(sellerId, voucherType, fiscalYear));

  // Create primary Voucher document
  const voucher = await Voucher.create({
    sellerId,
    branchId,
    voucherNumber: cleanVoucherNumber,
    voucherType,
    voucherDate,
    referenceNumber,
    narration,
    totalDebit,
    totalCredit,
    status: 'POSTED',
    fiscalYear,
    sourceEntity,
    createdBy
  });

  // Create entries and update ledger balances
  const createdEntries = [];
  for (const entry of entries) {
    const entryDoc = await VoucherEntry.create({
      sellerId,
      voucherId: voucher._id,
      ledgerId: entry.ledgerId,
      entryType: entry.entryType,
      amount: entry.amount,
      partyId: entry.partyId || null,
      narration: entry.narration || narration
    });
    createdEntries.push(entryDoc);

    // Update current balance on the AccountLedger
    const ledger = await AccountLedger.findById(entry.ledgerId).populate('groupId');
    if (ledger) {
      const nature = ledger.groupId?.nature || 'ASSET';
      const isDebitNormal = nature === 'ASSET' || nature === 'EXPENSE';

      let delta = entry.amount;
      if (isDebitNormal) {
        delta = entry.entryType === 'DR' ? delta : -delta;
      } else {
        delta = entry.entryType === 'CR' ? delta : -delta;
      }

      ledger.currentBalance = round2((ledger.currentBalance || 0) + delta);
      await ledger.save();

      // Keep linked BankAccount.currentBalance synchronized with its AccountLedger
      if (ledger.groupId?.name === 'Bank Accounts') {
        await BankAccount.updateOne(
          { sellerId, ledgerId: ledger._id },
          { $set: { currentBalance: ledger.currentBalance } }
        );
      }
    }
  }

  return { voucher, entries: createdEntries };
};

/**
 * Auto-post double-entry voucher from Sales Invoice.
 * - Idempotent on sourceEntity { entityType: 'Invoice', entityId: invoice._id } (never duplicates on retry).
 * - When paidAmount > 0:
 *     DR Cash / Selected Bank Account = paidAmount
 *     DR Customer Receivable Ledger   = dueAmount (if dueAmount > 0)
 * - Credits Sales Account (taxable) + Output CGST/SGST/IGST + Round Off.
 * - Never silently swallows accounting failures.
 */
export const autoPostInvoiceVoucher = async (invoice, user = null) => {
  const sellerId = invoice.sellerId;

  // Idempotency check: prevent duplicate vouchers on retry
  const existingVoucher = await Voucher.findOne({
    sellerId,
    'sourceEntity.entityType': 'Invoice',
    'sourceEntity.entityId': invoice._id,
    status: 'POSTED'
  });
  if (existingVoucher) {
    return existingVoucher;
  }

  await seedDefaultChartOfAccounts(sellerId);

  const party = invoice.partyId
    ? await Party.findOne({ _id: invoice.partyId, sellerId })
    : null;

  const salesLedger = await AccountLedger.findOne({ sellerId, name: 'Sales Account' });
  const outputCgstLedger = await AccountLedger.findOne({ sellerId, name: 'Output CGST' });
  const outputSgstLedger = await AccountLedger.findOne({ sellerId, name: 'Output SGST' });
  const outputIgstLedger = await AccountLedger.findOne({ sellerId, name: 'Output IGST' });
  const roundOffLedger = await AccountLedger.findOne({
    sellerId,
    name: { $in: ['Round Off Account', 'Round Off'] }
  });

  if (!salesLedger) {
    throw ApiError.badRequest(
      'Sales Account ledger is missing in Chart of Accounts. Cannot post invoice voucher.'
    );
  }

  const grandTotal = round2(invoice.grandTotal);
  const paidAmount = round2(invoice.paidAmount || 0);
  const advanceAdjustedAmount = round2(invoice.advanceAdjustedAmount || 0);
  const dueAmount = round2(
    invoice.dueAmount !== undefined
      ? invoice.dueAmount
      : Math.max(0, grandTotal - paidAmount - advanceAdjustedAmount)
  );

  if (
    paidAmount < 0 ||
    advanceAdjustedAmount < 0 ||
    dueAmount < 0 ||
    Math.abs(round2(paidAmount + advanceAdjustedAmount + dueAmount) - grandTotal) > 0.05
  ) {
    throw ApiError.badRequest(
      `Invoice payment split mismatch: paid (₹${paidAmount}) + advanceAdjusted (₹${advanceAdjustedAmount}) + due (₹${dueAmount}) does not equal grand total (₹${grandTotal}).`
    );
  }

  const entries = [];

  // DR Advance from Customers liability when pre-invoice customer advance is adjusted
  if (advanceAdjustedAmount > 0) {
    let advanceLedger = null;
    if (invoice.advanceLedgerId) {
      advanceLedger = await AccountLedger.findOne({
        _id: invoice.advanceLedgerId,
        sellerId,
        status: 'ACTIVE'
      });
    }
    if (!advanceLedger) {
      advanceLedger = await AccountLedger.findOne({
        sellerId,
        $or: [{ code: 'CUST_ADVANCES' }, { name: 'Advance from Customers' }],
        status: 'ACTIVE'
      });
    }
    if (!advanceLedger) {
      throw ApiError.badRequest(
        'Advance from Customers liability ledger is missing or inactive in Chart of Accounts.'
      );
    }
    entries.push({
      ledgerId: advanceLedger._id,
      entryType: 'DR',
      amount: advanceAdjustedAmount,
      partyId: party?._id || null,
      narration: `Customer advance adjusted against Sales Invoice ${invoice.invoiceNumber}`
    });
  }

  // DR Cash / Bank Account for immediate paidAmount
  if (paidAmount > 0) {
    const { ledger: settlementLedger, mode } = await resolveSettlementAccountLedger(sellerId, {
      paymentMode: invoice.paymentMode === 'CREDIT' ? 'CASH' : invoice.paymentMode || 'CASH',
      bankAccountId: invoice.bankAccountId || null
    });
    entries.push({
      ledgerId: settlementLedger._id,
      entryType: 'DR',
      amount: paidAmount,
      narration: `Immediate ${mode} receipt on Sales Invoice ${invoice.invoiceNumber}`
    });
  }

  // DR Customer Receivable strictly for remaining dueAmount
  if (dueAmount > 0) {
    if (!party) {
      throw ApiError.badRequest(
        'Customer party is required to record receivable due balance on invoice.'
      );
    }
    const partyLedger = await getOrCreatePartyLedger(sellerId, party);
    entries.push({
      ledgerId: partyLedger._id,
      entryType: 'DR',
      amount: dueAmount,
      partyId: party._id,
      narration: `Receivable balance on Sales Invoice ${invoice.invoiceNumber}`
    });
  }

  // CR Sales Account for Total Taxable Amount
  entries.push({
    ledgerId: salesLedger._id,
    entryType: 'CR',
    amount: round2(invoice.totalTaxableAmount),
    narration: `Taxable sales on ${invoice.invoiceNumber}`
  });

  // CR Output GST Ledgers
  if (round2(invoice.totalCgst) > 0) {
    if (!outputCgstLedger) {
      throw ApiError.badRequest('Output CGST ledger is missing in Chart of Accounts.');
    }
    entries.push({
      ledgerId: outputCgstLedger._id,
      entryType: 'CR',
      amount: round2(invoice.totalCgst),
      narration: `Output CGST on ${invoice.invoiceNumber}`
    });
  }
  if (round2(invoice.totalSgst) > 0) {
    if (!outputSgstLedger) {
      throw ApiError.badRequest('Output SGST ledger is missing in Chart of Accounts.');
    }
    entries.push({
      ledgerId: outputSgstLedger._id,
      entryType: 'CR',
      amount: round2(invoice.totalSgst),
      narration: `Output SGST on ${invoice.invoiceNumber}`
    });
  }
  if (round2(invoice.totalIgst) > 0) {
    if (!outputIgstLedger) {
      throw ApiError.badRequest('Output IGST ledger is missing in Chart of Accounts.');
    }
    entries.push({
      ledgerId: outputIgstLedger._id,
      entryType: 'CR',
      amount: round2(invoice.totalIgst),
      narration: `Output IGST on ${invoice.invoiceNumber}`
    });
  }

  // Handle Round Off
  if (invoice.roundOff && Math.abs(round2(invoice.roundOff)) > 0) {
    if (!roundOffLedger) {
      throw ApiError.badRequest('Round Off Account ledger is missing in Chart of Accounts.');
    }
    entries.push({
      ledgerId: roundOffLedger._id,
      entryType: invoice.roundOff > 0 ? 'CR' : 'DR',
      amount: round2(Math.abs(invoice.roundOff)),
      narration: `Round off on ${invoice.invoiceNumber}`
    });
  }

  const { voucher } = await postDoubleEntryVoucher({
    sellerId,
    voucherType: 'SALES',
    voucherDate: invoice.invoiceDate || new Date(),
    referenceNumber: invoice.invoiceNumber,
    narration: `GST Sales Tax Invoice ${invoice.invoiceNumber}`,
    entries,
    sourceEntity: { entityType: 'Invoice', entityId: invoice._id },
    createdBy: user?._id || null
  });

  return voucher;
};

/**
 * Auto-post double-entry voucher(s) from Purchase Bill.
 * - Idempotent on sourceEntity { entityType: 'Purchase', entityId: purchase._id }
 *   and { entityType: 'PurchasePayment', entityId: purchase._id }.
 * - Voucher 1 (PURCHASE):
 *     DR Purchase Account (subTotal) + DR Input CGST/SGST/IGST + Round Off
 *     CR Supplier Party Ledger (grandTotal)
 * - Voucher 2 (PAYMENT, when paidAmount > 0):
 *     DR Supplier Party Ledger (paidAmount — immediate settlement)
 *     CR Cash / Selected Bank Account (paidAmount)
 *   -> Net Supplier AccountLedger balance equals ONLY remaining payable (grandTotal - paidAmount).
 * - Never silently swallows accounting failures.
 */
export const autoPostPurchaseVoucher = async (purchase, user = null) => {
  const sellerId = purchase.sellerId;
  await seedDefaultChartOfAccounts(sellerId);

  const party = await Party.findOne({ _id: purchase.supplierId, sellerId });
  if (!party) {
    throw ApiError.badRequest('Supplier party account not found for purchase voucher posting.');
  }

  const supplierLedger = await getOrCreatePartyLedger(sellerId, party);
  const purchaseLedger = await AccountLedger.findOne({ sellerId, name: 'Purchase Account' });
  const inputCgstLedger = await AccountLedger.findOne({ sellerId, name: 'Input CGST' });
  const inputSgstLedger = await AccountLedger.findOne({ sellerId, name: 'Input SGST' });
  const inputIgstLedger = await AccountLedger.findOne({ sellerId, name: 'Input IGST' });
  const roundOffLedger = await AccountLedger.findOne({
    sellerId,
    name: { $in: ['Round Off Account', 'Round Off'] }
  });

  if (!supplierLedger || !purchaseLedger) {
    throw ApiError.badRequest(
      'Required Chart of Accounts ledgers (Supplier / Purchase Account) are missing.'
    );
  }

  const grandTotal = round2(purchase.grandTotal);
  const paidAmount = round2(purchase.paidAmount || 0);
  if (paidAmount < 0 || paidAmount > grandTotal) {
    throw ApiError.badRequest('Purchase paid amount must be between ₹0 and Grand Total.');
  }

  // Validate settlement ledger BEFORE posting Voucher 1 so missing Bank config fails atomically
  let settlementInfo = null;
  if (paidAmount > 0) {
    settlementInfo = await resolveSettlementAccountLedger(sellerId, {
      paymentMode: purchase.paymentMode === 'CREDIT' ? 'CASH' : purchase.paymentMode || 'CASH',
      bankAccountId: purchase.bankAccountId || null
    });
  }

  // 1. Idempotency check for Purchase Bill Voucher
  let purchaseVoucher = await Voucher.findOne({
    sellerId,
    'sourceEntity.entityType': 'Purchase',
    'sourceEntity.entityId': purchase._id,
    status: 'POSTED'
  });

  if (!purchaseVoucher) {
    let cgstTotal = 0;
    let sgstTotal = 0;
    let igstTotal = 0;
    for (const it of purchase.items || []) {
      cgstTotal += Number(it.cgstAmount) || 0;
      sgstTotal += Number(it.sgstAmount) || 0;
      igstTotal += Number(it.igstAmount) || 0;
    }
    cgstTotal = round2(cgstTotal);
    sgstTotal = round2(sgstTotal);
    igstTotal = round2(igstTotal);

    const subTotal = round2(purchase.subTotal);
    const computedRoundOff =
      purchase.roundOff !== undefined
        ? round2(purchase.roundOff)
        : round2(grandTotal - round2(subTotal + cgstTotal + sgstTotal + igstTotal));

    const entries = [
      {
        ledgerId: supplierLedger._id,
        entryType: 'CR',
        amount: grandTotal,
        partyId: purchase.supplierId,
        narration: `Purchase Bill ${purchase.purchaseNumber}`
      },
      {
        ledgerId: purchaseLedger._id,
        entryType: 'DR',
        amount: subTotal,
        narration: `Purchase taxable value on ${purchase.purchaseNumber}`
      }
    ];

    if (cgstTotal > 0) {
      if (!inputCgstLedger) {
        throw ApiError.badRequest('Input CGST ledger is missing in Chart of Accounts.');
      }
      entries.push({
        ledgerId: inputCgstLedger._id,
        entryType: 'DR',
        amount: cgstTotal,
        narration: `Input CGST on ${purchase.purchaseNumber}`
      });
    }
    if (sgstTotal > 0) {
      if (!inputSgstLedger) {
        throw ApiError.badRequest('Input SGST ledger is missing in Chart of Accounts.');
      }
      entries.push({
        ledgerId: inputSgstLedger._id,
        entryType: 'DR',
        amount: sgstTotal,
        narration: `Input SGST on ${purchase.purchaseNumber}`
      });
    }
    if (igstTotal > 0) {
      if (!inputIgstLedger) {
        throw ApiError.badRequest('Input IGST ledger is missing in Chart of Accounts.');
      }
      entries.push({
        ledgerId: inputIgstLedger._id,
        entryType: 'DR',
        amount: igstTotal,
        narration: `Input IGST on ${purchase.purchaseNumber}`
      });
    }
    if (Math.abs(computedRoundOff) > 0) {
      if (!roundOffLedger) {
        throw ApiError.badRequest('Round Off Account ledger is missing in Chart of Accounts.');
      }
      entries.push({
        ledgerId: roundOffLedger._id,
        entryType: computedRoundOff > 0 ? 'DR' : 'CR',
        amount: round2(Math.abs(computedRoundOff)),
        narration: `Round off on ${purchase.purchaseNumber}`
      });
    }

    const posted = await postDoubleEntryVoucher({
      sellerId,
      voucherType: 'PURCHASE',
      voucherDate: purchase.purchaseDate || new Date(),
      referenceNumber: purchase.purchaseNumber,
      narration: `Inward Purchase Bill ${purchase.purchaseNumber}`,
      entries,
      sourceEntity: { entityType: 'Purchase', entityId: purchase._id },
      createdBy: user?._id || null
    });
    purchaseVoucher = posted.voucher;
  }

  // 2. Immediate payment settlement voucher (when paidAmount > 0) — idempotent
  let paymentVoucher = null;
  if (paidAmount > 0 && settlementInfo) {
    paymentVoucher = await Voucher.findOne({
      sellerId,
      'sourceEntity.entityType': 'PurchasePayment',
      'sourceEntity.entityId': purchase._id,
      status: 'POSTED'
    });

    if (!paymentVoucher) {
      const paymentPosted = await postDoubleEntryVoucher({
        sellerId,
        voucherType: 'PAYMENT',
        voucherDate: purchase.purchaseDate || new Date(),
        referenceNumber: purchase.purchaseNumber,
        narration: `Immediate ${settlementInfo.mode} payment against Purchase ${purchase.purchaseNumber} (${party.name})`,
        entries: [
          {
            ledgerId: supplierLedger._id,
            entryType: 'DR',
            amount: paidAmount,
            partyId: purchase.supplierId,
            narration: `Immediate payment settlement to ${party.name} on ${purchase.purchaseNumber}`
          },
          {
            ledgerId: settlementInfo.ledger._id,
            entryType: 'CR',
            amount: paidAmount,
            narration: `Paid via ${settlementInfo.mode} for Purchase ${purchase.purchaseNumber}`
          }
        ],
        sourceEntity: { entityType: 'PurchasePayment', entityId: purchase._id },
        createdBy: user?._id || null
      });
      paymentVoucher = paymentPosted.voucher;
    }
  }

  return { voucher: purchaseVoucher, paymentVoucher };
};

/**
 * Auto-post double-entry voucher from Receipt or Payment.
 * - Idempotent on sourceEntity { entityType: 'Payment', entityId: payment._id }.
 * - Never silently falls back to Cash for UPI/Bank/Cheque modes.
 * - Never silently swallows accounting failures.
 */
export const autoPostPaymentVoucher = async (payment, user = null) => {
  const sellerId = payment.sellerId;

  const existingVoucher = await Voucher.findOne({
    sellerId,
    'sourceEntity.entityType': 'Payment',
    'sourceEntity.entityId': payment._id,
    status: 'POSTED'
  });
  if (existingVoucher) {
    return existingVoucher;
  }

  await seedDefaultChartOfAccounts(sellerId);

  const party = await Party.findOne({ _id: payment.partyId, sellerId });
  if (!party) {
    throw ApiError.badRequest('Party account not found for payment voucher posting.');
  }
  const partyLedger = await getOrCreatePartyLedger(sellerId, party);

  const { ledger: cashBankLedger, mode } = await resolveSettlementAccountLedger(sellerId, {
    paymentMode: payment.paymentMode || 'UPI',
    bankAccountId: payment.bankAccountId || null
  });

  const amount = round2(payment.amount);
  const entries = [];
  const isReceipt = payment.paymentType === 'RECEIPT';

  if (isReceipt) {
    const unallocated = round2(payment.unallocatedAmount || 0);
    const allocated = round2(amount - unallocated);

    if (unallocated > 0) {
      let advanceLedger = await AccountLedger.findOne({
        sellerId,
        $or: [{ code: 'CUST_ADVANCES' }, { name: 'Advance from Customers' }],
        status: 'ACTIVE'
      });
      if (!advanceLedger) {
        throw ApiError.badRequest(
          'Advance from Customers liability ledger is missing or inactive in Chart of Accounts.'
        );
      }

      // DR Cash/Bank for total amount received
      entries.push({
        ledgerId: cashBankLedger._id,
        entryType: 'DR',
        amount,
        narration: `Receipt ${payment.voucherNumber} via ${mode}`
      });

      // CR Accounts Receivable only for amount allocated to invoices
      if (allocated > 0) {
        entries.push({
          ledgerId: partyLedger._id,
          entryType: 'CR',
          amount: allocated,
          partyId: payment.partyId,
          narration: `Received from ${party.name}`
        });
      }

      // CR Customer Advance liability for unallocated portion
      entries.push({
        ledgerId: advanceLedger._id,
        entryType: 'CR',
        amount: unallocated,
        partyId: payment.partyId,
        narration: `On-account advance received from ${party.name} (${payment.voucherNumber})`
      });
    } else {
      // Full amount allocated (or legacy payment): DR Cash/Bank, CR Customer (Debtor)
      entries.push({
        ledgerId: cashBankLedger._id,
        entryType: 'DR',
        amount,
        narration: `Receipt ${payment.voucherNumber} via ${mode}`
      });
      entries.push({
        ledgerId: partyLedger._id,
        entryType: 'CR',
        amount,
        partyId: payment.partyId,
        narration: `Received from ${party.name}`
      });
    }
  } else {
    // PAYMENT: DR Supplier (Creditor), CR Cash/Bank
    entries.push({
      ledgerId: partyLedger._id,
      entryType: 'DR',
      amount,
      partyId: payment.partyId,
      narration: `Paid to ${party.name}`
    });
    entries.push({
      ledgerId: cashBankLedger._id,
      entryType: 'CR',
      amount,
      narration: `Payment ${payment.voucherNumber} via ${mode}`
    });
  }

  const { voucher } = await postDoubleEntryVoucher({
    sellerId,
    voucherType: isReceipt ? 'RECEIPT' : 'PAYMENT',
    voucherDate: payment.paymentDate || new Date(),
    referenceNumber: payment.voucherNumber,
    narration: `${payment.paymentType}: ${payment.voucherNumber} - ${party.name}`,
    entries,
    sourceEntity: { entityType: 'Payment', entityId: payment._id },
    createdBy: user?._id || null
  });

  return voucher;
};

/**
 * Automatically posts a balanced double-entry reversal voucher for a cancelled payment/receipt.
 * Never modifies or rewrites the original voucher.
 * @param {Object} payment - Populated Payment document
 * @param {string} reason - Mandatory cancellation reason
 * @param {Object|null} user - Authenticated User document
 * @returns {Promise<Object>} Created Voucher document
 */
export const autoPostPaymentReversalVoucher = async (payment, reason = '', user = null) => {
  const sellerId = payment.sellerId;

  // Idempotency check: prevent duplicate reversal voucher
  const existingVoucher = await Voucher.findOne({
    sellerId,
    'sourceEntity.entityType': 'PaymentCancellation',
    'sourceEntity.entityId': payment._id,
    status: 'POSTED'
  });
  if (existingVoucher) {
    return existingVoucher;
  }

  await seedDefaultChartOfAccounts(sellerId);

  const party = await Party.findOne({ _id: payment.partyId, sellerId });
  if (!party) {
    throw ApiError.badRequest('Party account not found for payment reversal posting.');
  }
  const partyLedger = await getOrCreatePartyLedger(sellerId, party);

  const { ledger: cashBankLedger, mode } = await resolveSettlementAccountLedger(sellerId, {
    paymentMode: payment.paymentMode || 'UPI',
    bankAccountId: payment.bankAccountId || null
  });

  const amount = round2(payment.amount);
  const entries = [];
  const isReceipt = payment.paymentType === 'RECEIPT';

  if (isReceipt) {
    const unallocated = round2(payment.unallocatedAmount || 0);
    const allocated = round2(amount - unallocated);

    // DR Accounts Receivable for allocated portion
    if (allocated > 0) {
      entries.push({
        ledgerId: partyLedger._id,
        entryType: 'DR',
        amount: allocated,
        partyId: payment.partyId,
        narration: `Reversal of receipt ${payment.voucherNumber} (${party.name})`
      });
    }

    // DR Customer Advance liability for unallocated portion
    if (unallocated > 0) {
      let advanceLedger = await AccountLedger.findOne({
        sellerId,
        $or: [{ code: 'CUST_ADVANCES' }, { name: 'Advance from Customers' }],
        status: 'ACTIVE'
      });
      if (!advanceLedger) {
        throw ApiError.badRequest(
          'Advance from Customers liability ledger is missing or inactive in Chart of Accounts.'
        );
      }
      entries.push({
        ledgerId: advanceLedger._id,
        entryType: 'DR',
        amount: unallocated,
        partyId: payment.partyId,
        narration: `Reversal of on-account advance (${payment.voucherNumber})`
      });
    }

    // CR Cash/Bank for total amount reversed
    entries.push({
      ledgerId: cashBankLedger._id,
      entryType: 'CR',
      amount,
      narration: `Receipt Reversal ${payment.voucherNumber} via ${mode}: ${reason}`
    });
  } else {
    // Payment reversal: DR Cash/Bank, CR Supplier
    entries.push({
      ledgerId: cashBankLedger._id,
      entryType: 'DR',
      amount,
      narration: `Payment Reversal ${payment.voucherNumber} via ${mode}: ${reason}`
    });
    entries.push({
      ledgerId: partyLedger._id,
      entryType: 'CR',
      amount,
      partyId: payment.partyId,
      narration: `Reversal of payment ${payment.voucherNumber} to ${party.name}`
    });
  }

  const { voucher } = await postDoubleEntryVoucher({
    sellerId,
    voucherType: 'JOURNAL',
    voucherDate: new Date(),
    referenceNumber: `REV-${payment.voucherNumber}`,
    narration: `Payment Reversal: ${payment.voucherNumber} - ${reason}`,
    entries,
    sourceEntity: { entityType: 'PaymentCancellation', entityId: payment._id },
    createdBy: user?._id || null
  });

  return voucher;
};

/**
 * Auto-post double-entry voucher from Purchase Return (Debit Note)
 */
export const autoPostDebitNoteVoucher = async (purchaseReturn, user = null) => {
  try {
    const sellerId = purchaseReturn.sellerId;
    await seedDefaultChartOfAccounts(sellerId);

    const party = await Party.findById(purchaseReturn.supplierId);
    let supplierLedger = null;
    if (party) {
      supplierLedger = await getOrCreatePartyLedger(sellerId, party);
    }

    const purchaseLedger = await AccountLedger.findOne({ sellerId, name: 'Purchase Account' });
    const inputCgstLedger = await AccountLedger.findOne({ sellerId, name: 'Input CGST' });
    const inputSgstLedger = await AccountLedger.findOne({ sellerId, name: 'Input SGST' });
    const inputIgstLedger = await AccountLedger.findOne({ sellerId, name: 'Input IGST' });
    const roundOffLedger = await AccountLedger.findOne({
      sellerId,
      name: { $in: ['Round Off Account', 'Round Off'] }
    });

    if (!supplierLedger || !purchaseLedger) return null;

    const entries = [];

    // DR: Supplier (reduces liability/creditor balance)
    entries.push({
      ledgerId: supplierLedger._id,
      entryType: 'DR',
      amount: purchaseReturn.totalAmount,
      partyId: purchaseReturn.supplierId,
      narration: `Debit Note ${purchaseReturn.returnNumber} for goods returned`
    });

    // CR: Purchase Account (reduces purchase expense)
    entries.push({
      ledgerId: purchaseLedger._id,
      entryType: 'CR',
      amount: purchaseReturn.taxableAmount,
      narration: `Return of materials on ${purchaseReturn.returnNumber}`
    });

    // CR: Reversal of Input GST
    if (purchaseReturn.cgstAmount > 0 && inputCgstLedger) {
      entries.push({
        ledgerId: inputCgstLedger._id,
        entryType: 'CR',
        amount: purchaseReturn.cgstAmount,
        narration: `Input CGST reversal on ${purchaseReturn.returnNumber}`
      });
    }
    if (purchaseReturn.sgstAmount > 0 && inputSgstLedger) {
      entries.push({
        ledgerId: inputSgstLedger._id,
        entryType: 'CR',
        amount: purchaseReturn.sgstAmount,
        narration: `Input SGST reversal on ${purchaseReturn.returnNumber}`
      });
    }
    if (purchaseReturn.igstAmount > 0 && inputIgstLedger) {
      entries.push({
        ledgerId: inputIgstLedger._id,
        entryType: 'CR',
        amount: purchaseReturn.igstAmount,
        narration: `Input IGST reversal on ${purchaseReturn.returnNumber}`
      });
    }

    // Round Off
    if (purchaseReturn.roundOff && Math.abs(purchaseReturn.roundOff) > 0 && roundOffLedger) {
      const roundAmt = Math.abs(purchaseReturn.roundOff);
      entries.push({
        ledgerId: roundOffLedger._id,
        entryType: purchaseReturn.roundOff > 0 ? 'CR' : 'DR',
        amount: roundAmt,
        narration: `Round off on ${purchaseReturn.returnNumber}`
      });
    }

    const { voucher } = await postDoubleEntryVoucher({
      sellerId,
      voucherType: 'DEBIT_NOTE',
      voucherDate: purchaseReturn.returnDate || new Date(),
      referenceNumber: purchaseReturn.returnNumber,
      narration: `Purchase Return / Debit Note ${purchaseReturn.returnNumber}`,
      entries,
      sourceEntity: { entityType: 'PurchaseReturn', entityId: purchaseReturn._id },
      createdBy: user?._id || null
    });

    return voucher;
  } catch (err) {
    console.error('[AccountingEngine] Auto-post debit note failed:', err.message);
    return null;
  }
};

/**
 * Auto-post double-entry voucher from Manufacturing Production Order
 */
export const autoPostProductionVoucher = async (productionOrder, user = null) => {
  try {
    const sellerId = productionOrder.sellerId;
    await seedDefaultChartOfAccounts(sellerId);

    let finishedGoodsLedger = await AccountLedger.findOne({ sellerId, name: 'Finished Goods Stock' });
    if (!finishedGoodsLedger) {
      const stockGroup = await AccountGroup.findOne({
        sellerId,
        $or: [{ name: 'Stock-in-Hand' }, { name: 'Stock-in-hand' }, { code: 'STOCK_HAND' }]
      });
      finishedGoodsLedger = await AccountLedger.create({
        sellerId,
        groupId: stockGroup?._id,
        name: 'Finished Goods Stock',
        currentBalance: 0
      });
    }

    let consumptionLedger = await AccountLedger.findOne({ sellerId, name: 'Raw Material Consumption' });
    if (!consumptionLedger) {
      const expenseGroup = await AccountGroup.findOne({
        sellerId,
        $or: [{ name: 'Direct Expenses' }, { code: 'DIR_EXP' }]
      });
      consumptionLedger = await AccountLedger.create({
        sellerId,
        groupId: expenseGroup?._id,
        name: 'Raw Material Consumption',
        currentBalance: 0
      });
    }

    const totalValue = Math.round(productionOrder.totalCost * 100) / 100;
    if (totalValue <= 0) return null;

    const entries = [
      {
        ledgerId: finishedGoodsLedger._id,
        entryType: 'DR',
        amount: totalValue,
        narration: `Finished paint production: ${productionOrder.finishedProductName} (${productionOrder.producedQuantity} units)`
      },
      {
        ledgerId: consumptionLedger._id,
        entryType: 'CR',
        amount: totalValue,
        narration: `Raw material & direct expense consumption for ${productionOrder.orderNumber}`
      }
    ];

    const { voucher } = await postDoubleEntryVoucher({
      sellerId,
      voucherType: 'STOCK_JOURNAL',
      voucherDate: productionOrder.completionDate || new Date(),
      referenceNumber: productionOrder.orderNumber,
      narration: `Manufacturing Production Order ${productionOrder.orderNumber}`,
      entries,
      sourceEntity: { entityType: 'ProductionOrder', entityId: productionOrder._id },
      createdBy: user?._id || null
    });

    return voucher;
  } catch (err) {
    console.error('[AccountingEngine] Auto-post production voucher failed:', err.message);
    return null;
  }
};

/**
 * Auto-post double-entry voucher from Payroll Disbursement
 */
export const autoPostPayrollVoucher = async (payrollEntry, user = null) => {
  try {
    const sellerId = payrollEntry.sellerId;
    await seedDefaultChartOfAccounts(sellerId);

    let salaryExpenseLedger = await AccountLedger.findOne({ sellerId, name: 'Salary & Wages' });
    if (!salaryExpenseLedger) {
      const expGroup = await AccountGroup.findOne({ sellerId, name: 'Indirect Expenses' });
      salaryExpenseLedger = await AccountLedger.create({
        sellerId,
        groupId: expGroup?._id,
        name: 'Salary & Wages',
        currentBalance: 0
      });
    }

    let paymentLedger = null;
    if (payrollEntry.paymentMode === 'CASH') {
      paymentLedger = await AccountLedger.findOne({ sellerId, name: 'Cash' });
    } else {
      const bankGroup = await AccountGroup.findOne({ sellerId, name: 'Bank Accounts' });
      paymentLedger = await AccountLedger.findOne({ sellerId, groupId: bankGroup?._id });
      if (!paymentLedger) {
        paymentLedger = await AccountLedger.findOne({ sellerId, name: 'Cash' });
      }
    }

    if (!salaryExpenseLedger || !paymentLedger) return null;

    const grossAmount = Math.round(payrollEntry.grossSalary * 100) / 100;
    const netAmount = Math.round(payrollEntry.netSalary * 100) / 100;
    const deductions = Math.round((grossAmount - netAmount) * 100) / 100;

    const entries = [
      {
        ledgerId: salaryExpenseLedger._id,
        entryType: 'DR',
        amount: grossAmount,
        narration: `Salary for ${payrollEntry.employeeName} (${payrollEntry.month})`
      },
      {
        ledgerId: paymentLedger._id,
        entryType: 'CR',
        amount: netAmount,
        narration: `Net salary disbursement via ${payrollEntry.paymentMode}`
      }
    ];

    if (deductions > 0) {
      let deductionsLedger = await AccountLedger.findOne({ sellerId, name: 'Payroll Deductions Payable' });
      if (!deductionsLedger) {
        const liabGroup = await AccountGroup.findOne({ sellerId, name: 'Current Liabilities' });
        deductionsLedger = await AccountLedger.create({
          sellerId,
          groupId: liabGroup?._id,
          name: 'Payroll Deductions Payable',
          currentBalance: 0
        });
      }
      entries.push({
        ledgerId: deductionsLedger._id,
        entryType: 'CR',
        amount: deductions,
        narration: `Statutory deductions (PF/ESI/PT) for ${payrollEntry.employeeName}`
      });
    }

    const { voucher } = await postDoubleEntryVoucher({
      sellerId,
      voucherType: 'PAYROLL',
      voucherDate: payrollEntry.paymentDate || new Date(),
      referenceNumber: `PAY-${payrollEntry.month}-${payrollEntry.employeeCode || 'EMP'}`,
      narration: `Monthly Salary: ${payrollEntry.employeeName} for ${payrollEntry.month}`,
      entries,
      sourceEntity: { entityType: 'PayrollEntry', entityId: payrollEntry._id },
      createdBy: user?._id || null
    });

    return voucher;
  } catch (err) {
    console.error('[AccountingEngine] Auto-post payroll voucher failed:', err.message);
    return null;
  }
};
