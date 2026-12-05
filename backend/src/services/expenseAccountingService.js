import { AccountGroup } from '../models/AccountGroup.js';
import { AccountLedger } from '../models/AccountLedger.js';
import { Expense } from '../models/Expense.js';
import { Party } from '../models/Party.js';
import { PartyLedger } from '../models/PartyLedger.js';
import { VoucherEntry } from '../models/VoucherEntry.js';
import { ApiError } from '../utils/apiError.js';
import {
  seedDefaultChartOfAccounts,
  getOrCreatePartyLedger
} from './chartOfAccountsService.js';
import { postDoubleEntryVoucher } from './accountingEngine.js';
import {
  STANDARD_EXPENSE_CATEGORIES,
  findStandardExpenseCategory
} from '../constants/expenseCategories.js';

function round2(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function getFiscalYearCode(dateValue = new Date()) {
  const d = new Date(dateValue);
  const ist = new Date(d.getTime() + 5.5 * 60 * 60 * 1000);
  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth(); // 0-indexed (3 = April)
  const startYr = month >= 3 ? year : year - 1;
  const endYr = startYr + 1;
  return `${String(startYr).slice(-2)}-${String(endYr).slice(-2)}`;
}

/**
 * Generates a unique sequential expense number per seller and fiscal year.
 */
export async function generateNextExpenseNumber(sellerId, expenseDate = new Date()) {
  const fy = getFiscalYearCode(expenseDate);
  const prefix = `EXP/${fy}/`;
  const last = await Expense.findOne({
    sellerId,
    expenseNumber: { $regex: `^EXP/${fy}/` }
  })
    .sort({ expenseNumber: -1 })
    .select('expenseNumber')
    .lean();

  let nextSeq = 1;
  if (last?.expenseNumber) {
    const tail = Number(last.expenseNumber.split('/').pop());
    if (!Number.isNaN(tail) && tail >= 1) {
      nextSeq = tail + 1;
    }
  }

  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
}

/**
 * Resolves (or creates) the expense AccountLedger under Indirect Expenses or Direct Expenses.
 * Supports both the 11 standard configurable categories and any custom EXPENSE AccountLedger.
 */
export async function resolveOrCreateExpenseLedger(sellerId, categoryInput, expenseLedgerId = null) {
  await seedDefaultChartOfAccounts(sellerId);

  // 1. If a specific expenseLedgerId was passed, verify it belongs to this seller and has EXPENSE nature
  if (expenseLedgerId) {
    const customLedger = await AccountLedger.findOne({
      _id: expenseLedgerId,
      sellerId,
      status: 'ACTIVE'
    }).populate('groupId');

    if (!customLedger || customLedger.groupId?.nature !== 'EXPENSE') {
      throw ApiError.badRequest('Selected expense account ledger is invalid or not an Expense account.');
    }

    const matchedStd = findStandardExpenseCategory(customLedger.name);
    return {
      ledger: customLedger,
      categoryCode:
        matchedStd?.code ||
        customLedger.name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, ''),
      categoryLabel: matchedStd?.label || customLedger.name,
      accountGroupName: customLedger.groupId?.name || 'Indirect Expenses'
    };
  }

  // 2. Match against standard configurable expense categories
  const standardCategory = findStandardExpenseCategory(categoryInput);
  if (standardCategory) {
    let ledger = await AccountLedger.findOne({
      sellerId,
      name: standardCategory.ledgerName
    }).populate('groupId');

    if (!ledger) {
      let group = await AccountGroup.findOne({
        sellerId,
        name: standardCategory.groupName
      });
      if (!group) {
        group = await AccountGroup.findOne({ sellerId, nature: 'EXPENSE' });
      }
      if (!group) {
        throw ApiError.internal('Chart of Accounts Expense group is missing for this organization.');
      }

      ledger = await AccountLedger.create({
        sellerId,
        groupId: group._id,
        name: standardCategory.ledgerName,
        code: standardCategory.code,
        openingBalance: 0,
        openingBalanceType: 'DR',
        currentBalance: 0,
        isDefault: true,
        status: 'ACTIVE'
      });
      ledger = await AccountLedger.findById(ledger._id).populate('groupId');
    }

    return {
      ledger,
      categoryCode: standardCategory.code,
      categoryLabel: standardCategory.label,
      accountGroupName: ledger.groupId?.name || standardCategory.groupName
    };
  }

  // 3. Fallback: match by existing custom EXPENSE ledger name for this seller
  if (categoryInput) {
    const cleanName = String(categoryInput).trim();
    const existingLedger = await AccountLedger.findOne({
      sellerId,
      name: { $regex: `^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
      status: 'ACTIVE'
    }).populate('groupId');

    if (existingLedger && existingLedger.groupId?.nature === 'EXPENSE') {
      return {
        ledger: existingLedger,
        categoryCode: existingLedger.name
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, '_')
          .replace(/^_|_$/g, ''),
        categoryLabel: existingLedger.name,
        accountGroupName: existingLedger.groupId?.name || 'Indirect Expenses'
      };
    }
  }

  throw ApiError.badRequest(
    `Invalid expense category "${categoryInput || ''}". Choose from configured expense categories.`
  );
}

/**
 * Resolves (or creates) Cash or Bank Account ledger based on paymentMode.
 * CASH -> Cash (Cash-in-Hand)
 * UPI / BANK / CHEQUE -> Primary active Bank Accounts ledger (auto-creates "Bank Account" if missing).
 */
export async function getOrCreatePaymentAccountLedger(sellerId, paymentMode) {
  await seedDefaultChartOfAccounts(sellerId);

  if (paymentMode === 'CASH') {
    let cashLedger = await AccountLedger.findOne({ sellerId, name: 'Cash' });
    if (!cashLedger) {
      let cashGroup = await AccountGroup.findOne({ sellerId, name: 'Cash-in-Hand' });
      if (!cashGroup) {
        cashGroup = await AccountGroup.findOne({ sellerId, name: 'Current Assets' });
      }
      cashLedger = await AccountLedger.create({
        sellerId,
        groupId: cashGroup._id,
        name: 'Cash',
        openingBalance: 0,
        openingBalanceType: 'DR',
        currentBalance: 0,
        isDefault: true,
        status: 'ACTIVE'
      });
    }
    return cashLedger;
  }

  let bankGroup = await AccountGroup.findOne({ sellerId, name: 'Bank Accounts' });
  if (!bankGroup) {
    const currentAssets = await AccountGroup.findOne({ sellerId, name: 'Current Assets' });
    bankGroup = await AccountGroup.create({
      sellerId,
      name: 'Bank Accounts',
      parentGroup: currentAssets?._id || null,
      nature: 'ASSET',
      affectsGrossProfit: false,
      isDefault: true,
      code: 'BANK_ACC'
    });
  }

  let bankLedger = await AccountLedger.findOne({
    sellerId,
    groupId: bankGroup._id,
    status: 'ACTIVE'
  }).sort({ isDefault: -1, createdAt: 1 });

  if (!bankLedger) {
    bankLedger = await AccountLedger.create({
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
  }

  return bankLedger;
}

/**
 * Resolves (or creates) the "Expenses Payable" liability ledger when an expense
 * has an unpaid/outstanding balance without a specific Party linked.
 */
export async function getOrCreateExpensesPayableLedger(sellerId) {
  await seedDefaultChartOfAccounts(sellerId);

  let payableLedger = await AccountLedger.findOne({
    sellerId,
    name: 'Expenses Payable'
  });

  if (!payableLedger) {
    let liabGroup = await AccountGroup.findOne({ sellerId, name: 'Current Liabilities' });
    if (!liabGroup) {
      liabGroup = await AccountGroup.findOne({ sellerId, nature: 'LIABILITY' });
    }
    payableLedger = await AccountLedger.create({
      sellerId,
      groupId: liabGroup._id,
      name: 'Expenses Payable',
      code: 'EXP_PAYABLE',
      openingBalance: 0,
      openingBalanceType: 'CR',
      currentBalance: 0,
      isDefault: true,
      status: 'ACTIVE'
    });
  }

  return payableLedger;
}

/**
 * Posts ONE balanced double-entry voucher for an Expense and reconciles PartyLedger if a party is linked.
 *
 * Double-entry structure:
 *   DR Expense Category Ledger        = amount
 *   CR Cash / Bank Account Ledger     = paidAmount        (when paidAmount > 0)
 *   CR Party Ledger / Expenses Payable = outstandingAmount (when outstandingAmount > 0)
 *
 * PartyLedger reconciliation (when party is linked):
 *   debit  = paidAmount
 *   credit = amount
 *   net delta = paidAmount - amount = -outstandingAmount
 *   Matches party.outstandingBalance -= outstandingAmount with ZERO drift & ZERO double-counting.
 */
export async function postExpenseDoubleEntry({ expense, party = null, user = null }) {
  if (expense.voucherId) {
    throw ApiError.conflict('Accounting voucher has already been posted for this expense.');
  }

  const sellerId = expense.sellerId;
  const amount = round2(expense.amount);
  const paidAmount = round2(expense.paidAmount);
  const outstandingAmount = round2(expense.outstandingAmount);

  if (Math.abs(round2(paidAmount + outstandingAmount) - amount) > 0.01) {
    throw ApiError.badRequest('Paid amount plus outstanding amount must equal total expense amount.');
  }

  const entries = [
    {
      ledgerId: expense.expenseLedgerId,
      entryType: 'DR',
      amount,
      partyId: party?._id || null,
      narration: `${expense.categoryLabel}: ${expense.title}`
    }
  ];

  if (paidAmount > 0) {
    const paymentLedger = await getOrCreatePaymentAccountLedger(sellerId, expense.paymentMode);
    entries.push({
      ledgerId: paymentLedger._id,
      entryType: 'CR',
      amount: paidAmount,
      narration: `Expense ${expense.expenseNumber} paid via ${expense.paymentMode}${
        expense.referenceNumber ? ` (Ref: ${expense.referenceNumber})` : ''
      }`
    });
  }

  if (outstandingAmount > 0) {
    const payableLedger = party
      ? await getOrCreatePartyLedger(sellerId, party)
      : await getOrCreateExpensesPayableLedger(sellerId);

    entries.push({
      ledgerId: payableLedger._id,
      entryType: 'CR',
      amount: outstandingAmount,
      partyId: party?._id || null,
      narration: `Outstanding payable for ${expense.expenseNumber} (${expense.categoryLabel})`
    });
  }

  const voucherType = paidAmount > 0 ? 'PAYMENT' : 'JOURNAL';
  const fiscalYear = getFiscalYearCode(expense.expenseDate);
  const payeeSuffix = party?.name || expense.payeeName ? ` — ${party?.name || expense.payeeName}` : '';

  const { voucher, entries: createdEntries } = await postDoubleEntryVoucher({
    sellerId,
    branchId: expense.branchId || null,
    voucherType,
    voucherDate: expense.expenseDate,
    referenceNumber: expense.referenceNumber || expense.expenseNumber,
    narration: `Expense ${expense.expenseNumber} [${expense.categoryLabel}]: ${expense.title}${payeeSuffix}`,
    entries,
    sourceEntity: { entityType: 'Expense', entityId: expense._id },
    createdBy: user?._id || null,
    fiscalYear
  });

  // Update Party outstanding balance & PartyLedger when a supplier/payee Party is linked
  if (party) {
    const liveParty = await Party.findOne({ _id: party._id, sellerId });
    if (liveParty) {
      liveParty.outstandingBalance = round2((liveParty.outstandingBalance || 0) - outstandingAmount);
      await liveParty.save();

      await PartyLedger.create({
        sellerId,
        partyId: liveParty._id,
        date: expense.expenseDate,
        entryType: 'EXPENSE',
        referenceNumber: expense.expenseNumber,
        description: `Expense [${expense.categoryLabel}]: ${expense.title}${
          expense.paymentMode ? ` (${expense.paymentMode})` : ''
        }`,
        debit: paidAmount,
        credit: amount,
        runningBalance: liveParty.outstandingBalance
      });
    }
  }

  return { voucher, entries: createdEntries };
}

/**
 * Posts ONE balanced accounting Reversal Voucher for an existing posted Expense.
 * Exact DR <-> CR swap of the original VoucherEntry lines guarantees exact Trial Balance
 * and Profit & Loss reversal without ever deleting or mutating posted vouchers.
 */
export async function reverseExpenseDoubleEntry({ expense, user = null, reason = '' }) {
  if (expense.status === 'REVERSED' || expense.reversalVoucherId) {
    throw ApiError.conflict('This expense has already been reversed.');
  }
  if (!expense.voucherId) {
    throw ApiError.badRequest('Cannot reverse an expense that has no posted accounting voucher.');
  }

  const sellerId = expense.sellerId;
  const originalEntries = await VoucherEntry.find({
    sellerId,
    voucherId: expense.voucherId
  }).lean();

  if (!originalEntries.length) {
    throw ApiError.internal('Original accounting voucher entries could not be found for reversal.');
  }

  const reversedEntries = originalEntries.map((entry) => ({
    ledgerId: entry.ledgerId,
    entryType: entry.entryType === 'DR' ? 'CR' : 'DR',
    amount: round2(entry.amount),
    partyId: entry.partyId || null,
    narration: `Reversal of ${expense.expenseNumber}: ${reason || 'Controlled expense reversal'}`
  }));

  const reversalDate = new Date();
  const fiscalYear = getFiscalYearCode(reversalDate);

  const { voucher: reversalVoucher, entries: createdEntries } = await postDoubleEntryVoucher({
    sellerId,
    branchId: expense.branchId || null,
    voucherType: 'JOURNAL',
    voucherDate: reversalDate,
    referenceNumber: expense.expenseNumber,
    narration: `REVERSAL of Expense ${expense.expenseNumber} [${expense.categoryLabel}]: ${
      reason || expense.title
    }`,
    entries: reversedEntries,
    sourceEntity: { entityType: 'ExpenseReversal', entityId: expense._id },
    createdBy: user?._id || null,
    fiscalYear
  });

  // Reverse PartyLedger & Party.outstandingBalance when a party was linked
  if (expense.partyId) {
    const liveParty = await Party.findOne({ _id: expense.partyId, sellerId });
    if (liveParty) {
      const amount = round2(expense.amount);
      const paidAmount = round2(expense.paidAmount);
      const outstandingAmount = round2(expense.outstandingAmount);

      liveParty.outstandingBalance = round2((liveParty.outstandingBalance || 0) + outstandingAmount);
      await liveParty.save();

      await PartyLedger.create({
        sellerId,
        partyId: liveParty._id,
        date: reversalDate,
        entryType: 'EXPENSE_REVERSAL',
        referenceNumber: reversalVoucher.voucherNumber,
        description: `Reversal of Expense ${expense.expenseNumber} [${expense.categoryLabel}]${
          reason ? ` — ${reason}` : ''
        }`,
        debit: amount,
        credit: paidAmount,
        runningBalance: liveParty.outstandingBalance
      });
    }
  }

  return { reversalVoucher, entries: createdEntries };
}

export async function listSellerExpenseCategories(sellerId) {
  await seedDefaultChartOfAccounts(sellerId);

  const expenseGroups = await AccountGroup.find({
    sellerId,
    nature: 'EXPENSE'
  }).lean();
  const groupIdByName = new Map(expenseGroups.map((g) => [g.name, g]));
  const groupIds = expenseGroups
    .filter((g) => g.name !== 'Purchase Accounts')
    .map((g) => g._id);

  const existingLedgers = await AccountLedger.find({
    sellerId,
    groupId: { $in: groupIds },
    status: 'ACTIVE'
  })
    .populate('groupId', 'name nature affectsGrossProfit')
    .lean();

  const ledgerByName = new Map(
    existingLedgers.map((l) => [l.name.toLowerCase(), l])
  );

  const standardCodes = new Set();
  const standardLedgerNames = new Set();

  const categories = STANDARD_EXPENSE_CATEGORIES.map((cat) => {
    standardCodes.add(cat.code);
    standardLedgerNames.add(cat.ledgerName.toLowerCase());
    const matchedLedger = ledgerByName.get(cat.ledgerName.toLowerCase());
    return {
      code: cat.code,
      label: cat.label,
      ledgerName: cat.ledgerName,
      ledgerId: matchedLedger?._id || null,
      groupName: matchedLedger?.groupId?.name || cat.groupName,
      description: cat.description,
      isStandard: true
    };
  });

  // Include any custom seller-created EXPENSE ledgers (excluding default Round Off / Discount Allowed)
  const excludedDefaults = new Set(['round off account', 'discount allowed', 'raw material consumption']);
  for (const ledger of existingLedgers) {
    const key = ledger.name.toLowerCase();
    if (!standardLedgerNames.has(key) && !excludedDefaults.has(key)) {
      const code = ledger.name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');
      if (!standardCodes.has(code)) {
        categories.push({
          code,
          label: ledger.name,
          ledgerName: ledger.name,
          ledgerId: ledger._id,
          groupName: ledger.groupId?.name || 'Indirect Expenses',
          description: `Custom ledger under ${ledger.groupId?.name || 'Indirect Expenses'}`,
          isStandard: false
        });
      }
    }
  }

  return categories;
}
