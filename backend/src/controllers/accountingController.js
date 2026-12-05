import { AccountGroup } from '../models/AccountGroup.js';
import { AccountLedger } from '../models/AccountLedger.js';
import { Voucher } from '../models/Voucher.js';
import { VoucherEntry } from '../models/VoucherEntry.js';
import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';
import {
  seedDefaultChartOfAccounts,
  getOrCreatePartyLedger
} from '../services/chartOfAccountsService.js';
import {
  postDoubleEntryVoucher,
  generateNextVoucherNumber
} from '../services/accountingEngine.js';

/**
 * 1. Chart of Accounts: Groups
 */
export const getAccountGroups = async (req, res, next) => {
  try {
    await seedDefaultChartOfAccounts(req.sellerId);
    const groups = await AccountGroup.find({ sellerId: req.sellerId })
      .populate('parentGroup', 'name nature')
      .sort({ nature: 1, name: 1 })
      .lean();

    return ApiResponse.success(res, groups, 'Account groups retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const createAccountGroup = async (req, res, next) => {
  try {
    const { name, parentGroupId, nature, affectsGrossProfit, code } = req.body;
    if (!name || !nature) {
      throw ApiError.badRequest('Group name and nature (ASSET, LIABILITY, EQUITY, INCOME, EXPENSE) are required');
    }

    const existing = await AccountGroup.findOne({ sellerId: req.sellerId, name: name.trim() });
    if (existing) {
      throw ApiError.conflict(`An account group named "${name}" already exists`);
    }

    const group = await AccountGroup.create({
      sellerId: req.sellerId,
      name: name.trim(),
      parentGroup: parentGroupId || null,
      nature: nature.toUpperCase(),
      affectsGrossProfit: Boolean(affectsGrossProfit),
      code: code ? code.trim().toUpperCase() : undefined
    });

    return ApiResponse.created(res, group, 'Account group created successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * 2. Chart of Accounts: Ledgers
 */
export const getAccountLedgers = async (req, res, next) => {
  try {
    await seedDefaultChartOfAccounts(req.sellerId);
    const { groupId, search } = req.query;

    const query = { sellerId: req.sellerId };
    if (groupId) query.groupId = groupId;
    if (search) query.name = { $regex: search, $options: 'i' };

    const ledgers = await AccountLedger.find(query)
      .populate('groupId', 'name nature affectsGrossProfit')
      .sort({ name: 1 })
      .lean();

    return ApiResponse.success(res, ledgers, 'Account ledgers retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const createAccountLedger = async (req, res, next) => {
  try {
    const { name, groupId, openingBalance = 0, openingBalanceType = 'DR', bankDetails, code } = req.body;

    if (!name || !groupId) {
      throw ApiError.badRequest('Ledger name and group ID are required');
    }

    const existing = await AccountLedger.findOne({ sellerId: req.sellerId, name: name.trim() });
    if (existing) {
      throw ApiError.conflict(`An account ledger named "${name}" already exists`);
    }

    const group = await AccountGroup.findOne({ _id: groupId, sellerId: req.sellerId });
    if (!group) {
      throw ApiError.notFound('Account group not found');
    }

    const ledger = await AccountLedger.create({
      sellerId: req.sellerId,
      groupId,
      name: name.trim(),
      code: code ? code.trim().toUpperCase() : undefined,
      openingBalance: parseFloat(openingBalance) || 0,
      openingBalanceType: openingBalanceType === 'CR' ? 'CR' : 'DR',
      currentBalance: parseFloat(openingBalance) || 0,
      bankDetails: bankDetails || {},
      status: 'ACTIVE'
    });

    if (parseFloat(openingBalance) > 0) {
      const capitalGroup = await AccountGroup.findOne({ sellerId: req.sellerId, name: 'Capital Account' });
      if (capitalGroup && String(group._id) !== String(capitalGroup._id)) {
        let capitalLedger = await AccountLedger.findOne({ sellerId: req.sellerId, name: "Owner's Capital" });
        if (!capitalLedger) {
          capitalLedger = await AccountLedger.create({
            sellerId: req.sellerId,
            groupId: capitalGroup._id,
            name: "Owner's Capital",
            openingBalance: 0,
            openingBalanceType: 'CR',
            currentBalance: 0,
            status: 'ACTIVE'
          });
        }
        const delta = openingBalanceType === 'DR' ? parseFloat(openingBalance) : -parseFloat(openingBalance);
        capitalLedger.currentBalance = (capitalLedger.currentBalance || 0) + delta;
        await capitalLedger.save();
      }
    }

    return ApiResponse.created(res, ledger, 'Account ledger created successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * 3. Double-Entry Vouchers
 */
export const getVouchers = async (req, res, next) => {
  try {
    const { voucherType, fromDate, toDate, page = 1, limit = 50, search } = req.query;

    const query = { sellerId: req.sellerId };
    if (voucherType) query.voucherType = voucherType.toUpperCase();
    if (fromDate || toDate) {
      query.voucherDate = {};
      if (fromDate) query.voucherDate.$gte = new Date(fromDate);
      if (toDate) query.voucherDate.$lte = new Date(toDate);
    }
    if (search) {
      query.$or = [
        { voucherNumber: { $regex: search, $options: 'i' } },
        { referenceNumber: { $regex: search, $options: 'i' } },
        { narration: { $regex: search, $options: 'i' } }
      ];
    }

    const skip = (parseInt(page, 10) - 1) * parseInt(limit, 10);
    const totalCount = await Voucher.countDocuments(query);
    const vouchers = await Voucher.find(query)
      .sort({ voucherDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit, 10))
      .populate('createdBy', 'name')
      .lean();

    return ApiResponse.success(res, {
      vouchers,
      pagination: {
        total: totalCount,
        page: parseInt(page, 10),
        limit: parseInt(limit, 10),
        pages: Math.ceil(totalCount / parseInt(limit, 10))
      }
    }, 'Vouchers retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const getVoucherById = async (req, res, next) => {
  try {
    const voucher = await Voucher.findOne({ _id: req.params.id, sellerId: req.sellerId })
      .populate('createdBy', 'name email')
      .lean();

    if (!voucher) {
      throw ApiError.notFound('Voucher not found');
    }

    const entries = await VoucherEntry.find({ voucherId: voucher._id, sellerId: req.sellerId })
      .populate('ledgerId', 'name groupId currentBalance')
      .populate('partyId', 'name partyType phone')
      .lean();

    return ApiResponse.success(res, { voucher, entries });
  } catch (error) {
    next(error);
  }
};

export const createVoucher = async (req, res, next) => {
  try {
    const {
      voucherType,
      voucherDate,
      referenceNumber,
      narration,
      entries,
      branchId
    } = req.body;

    if (!voucherType || !entries || entries.length < 2) {
      throw ApiError.badRequest('Voucher type and at least 2 entries (Debit and Credit) are required');
    }

    const result = await postDoubleEntryVoucher({
      sellerId: req.sellerId,
      branchId: branchId || null,
      voucherType: voucherType.toUpperCase(),
      voucherDate: voucherDate ? new Date(voucherDate) : new Date(),
      referenceNumber,
      narration,
      entries,
      createdBy: req.user?._id
    });

    return ApiResponse.created(res, result, 'Voucher posted successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * 4. Financial Statements (Trial Balance, P&L, Balance Sheet, Day Book)
 */
export const getTrialBalance = async (req, res, next) => {
  try {
    await seedDefaultChartOfAccounts(req.sellerId);
    const { asOfDate } = req.query;

    const ledgers = await AccountLedger.find({ sellerId: req.sellerId })
      .populate('groupId', 'name nature')
      .lean();

    const reportRows = [];
    let grandTotalDebit = 0;
    let grandTotalCredit = 0;

    for (const led of ledgers) {
      const balance = led.currentBalance || 0;
      const nature = led.groupId?.nature || 'ASSET';
      const isDebitNormal = nature === 'ASSET' || nature === 'EXPENSE';

      let debitAmount = 0;
      let creditAmount = 0;

      if (isDebitNormal) {
        if (balance >= 0) {
          debitAmount = balance;
        } else {
          creditAmount = Math.abs(balance);
        }
      } else {
        if (balance >= 0) {
          creditAmount = balance;
        } else {
          debitAmount = Math.abs(balance);
        }
      }

      if (debitAmount > 0 || creditAmount > 0) {
        reportRows.push({
          ledgerId: led._id,
          ledgerName: led.name,
          groupName: led.groupId?.name || 'General',
          nature,
          debit: Math.round(debitAmount * 100) / 100,
          credit: Math.round(creditAmount * 100) / 100
        });
        grandTotalDebit += debitAmount;
        grandTotalCredit += creditAmount;
      }
    }

    return ApiResponse.success(res, {
      rows: reportRows,
      grandTotalDebit: Math.round(grandTotalDebit * 100) / 100,
      grandTotalCredit: Math.round(grandTotalCredit * 100) / 100,
      isBalanced: Math.abs(grandTotalDebit - grandTotalCredit) < 0.05
    }, 'Trial balance generated successfully');
  } catch (error) {
    next(error);
  }
};

export const getProfitAndLoss = async (req, res, next) => {
  try {
    await seedDefaultChartOfAccounts(req.sellerId);

    const ledgers = await AccountLedger.find({ sellerId: req.sellerId })
      .populate('groupId', 'name nature affectsGrossProfit')
      .lean();

    let totalSales = 0;
    let totalPurchases = 0;
    let directExpenses = 0;
    let directIncomes = 0;
    let indirectIncomes = 0;
    let indirectExpenses = 0;

    const salesList = [];
    const purchaseList = [];
    const indirectExpList = [];
    const indirectIncList = [];

    for (const led of ledgers) {
      const balance = Math.abs(led.currentBalance || 0);
      if (balance === 0) continue;

      const nature = led.groupId?.nature;
      const affectsGross = led.groupId?.affectsGrossProfit;

      if (nature === 'INCOME' && affectsGross) {
        totalSales += balance;
        salesList.push({ name: led.name, amount: balance });
      } else if (nature === 'EXPENSE' && affectsGross) {
        totalPurchases += balance;
        purchaseList.push({ name: led.name, amount: balance });
      } else if (nature === 'EXPENSE' && !affectsGross) {
        indirectExpenses += balance;
        indirectExpList.push({ name: led.name, amount: balance });
      } else if (nature === 'INCOME' && !affectsGross) {
        indirectIncomes += balance;
        indirectIncList.push({ name: led.name, amount: balance });
      }
    }

    const grossProfit = totalSales + directIncomes - (totalPurchases + directExpenses);
    const netProfit = grossProfit + indirectIncomes - indirectExpenses;

    return ApiResponse.success(res, {
      tradingAccount: {
        sales: { items: salesList, total: totalSales },
        purchases: { items: purchaseList, total: totalPurchases },
        grossProfit: Math.round(grossProfit * 100) / 100
      },
      pnlAccount: {
        indirectExpenses: { items: indirectExpList, total: indirectExpenses },
        indirectIncomes: { items: indirectIncList, total: indirectIncomes },
        netProfit: Math.round(netProfit * 100) / 100
      }
    }, 'Profit and Loss statement generated successfully');
  } catch (error) {
    next(error);
  }
};

export const getBalanceSheet = async (req, res, next) => {
  try {
    await seedDefaultChartOfAccounts(req.sellerId);

    const ledgers = await AccountLedger.find({ sellerId: req.sellerId })
      .populate('groupId', 'name nature')
      .lean();

    const assets = [];
    const liabilities = [];
    let totalAssets = 0;
    let totalLiabilities = 0;

    for (const led of ledgers) {
      const balance = led.currentBalance || 0;
      if (balance === 0) continue;

      const nature = led.groupId?.nature;
      if (nature === 'ASSET') {
        const amt = Math.abs(balance);
        totalAssets += amt;
        assets.push({ name: led.name, group: led.groupId?.name, amount: amt });
      } else if (nature === 'LIABILITY' || nature === 'EQUITY') {
        const amt = Math.abs(balance);
        totalLiabilities += amt;
        liabilities.push({ name: led.name, group: led.groupId?.name, amount: amt });
      }
    }

    return ApiResponse.success(res, {
      assets: { items: assets, total: Math.round(totalAssets * 100) / 100 },
      liabilities: { items: liabilities, total: Math.round(totalLiabilities * 100) / 100 },
      difference: Math.round(Math.abs(totalAssets - totalLiabilities) * 100) / 100
    }, 'Balance Sheet generated successfully');
  } catch (error) {
    next(error);
  }
};

export const getDayBook = async (req, res, next) => {
  try {
    const { date = new Date().toISOString().split('T')[0] } = req.query;

    const start = new Date(date);
    start.setHours(0, 0, 0, 0);
    const end = new Date(date);
    end.setHours(23, 59, 59, 999);

    const vouchers = await Voucher.find({
      sellerId: req.sellerId,
      voucherDate: { $gte: start, $lte: end }
    })
      .sort({ createdAt: -1 })
      .lean();

    const voucherIds = vouchers.map(v => v._id);
    const entries = await VoucherEntry.find({ voucherId: { $in: voucherIds } })
      .populate('ledgerId', 'name')
      .lean();

    const populatedVouchers = vouchers.map(v => {
      const vEntries = entries.filter(e => e.voucherId.toString() === v._id.toString());
      return { ...v, entries: vEntries };
    });

    return ApiResponse.success(res, populatedVouchers, 'Day Book retrieved successfully');
  } catch (error) {
    next(error);
  }
};
