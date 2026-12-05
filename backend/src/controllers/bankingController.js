import { BankAccount } from '../models/BankAccount.js';
import { Cheque } from '../models/Cheque.js';
import { AccountLedger } from '../models/AccountLedger.js';
import { AccountGroup } from '../models/AccountGroup.js';
import { Party } from '../models/Party.js';
import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { logAuditEvent } from '../utils/auditLogger.js';
import { postDoubleEntryVoucher } from '../services/accountingEngine.js';

/**
 * 1. BANK ACCOUNTS
 */
export const getBankAccounts = async (req, res, next) => {
  try {
    const accounts = await BankAccount.find({ sellerId: req.sellerId, isActive: true })
      .populate('ledgerId', 'name currentBalance')
      .sort({ createdAt: 1 });

    return ApiResponse.success(res, accounts, 'Bank accounts retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const createBankAccount = async (req, res, next) => {
  try {
    const {
      accountName,
      bankName,
      accountNumber,
      ifscCode,
      branchName,
      accountType,
      openingBalance = 0,
      openingBalanceType = 'DR',
      upiId
    } = req.body;

    if (!accountName || !bankName || !accountNumber || !ifscCode) {
      throw ApiError.badRequest('Account name, bank name, account number, and IFSC are required');
    }

    const cleanAccNo = accountNumber.trim();
    const existing = await BankAccount.findOne({ sellerId: req.sellerId, accountNumber: cleanAccNo });
    if (existing) {
      throw ApiError.conflict(`Bank account with number ${cleanAccNo} already exists`);
    }

    // Find "Bank Accounts" group in chart of accounts
    const bankGroup = await AccountGroup.findOne({ sellerId: req.sellerId, name: 'Bank Accounts' });
    let ledger = null;

    if (bankGroup) {
      ledger = await AccountLedger.create({
        sellerId: req.sellerId,
        groupId: bankGroup._id,
        name: `${bankName} (${cleanAccNo.slice(-4)})`,
        code: `BNK-${cleanAccNo.slice(-4)}`,
        openingBalance: Number(openingBalance) || 0,
        openingBalanceType,
        currentBalance: Number(openingBalance) || 0,
        bankDetails: {
          accountNumber: cleanAccNo,
          ifsc: ifscCode.trim().toUpperCase(),
          bankName: bankName.trim(),
          branch: branchName || '',
          upiId: upiId || ''
        }
      });

      if (Number(openingBalance) > 0) {
        const capitalGroup = await AccountGroup.findOne({ sellerId: req.sellerId, name: 'Capital Account' });
        if (capitalGroup) {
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
          capitalLedger.currentBalance = (capitalLedger.currentBalance || 0) + Number(openingBalance);
          await capitalLedger.save();
        }
      }
    }

    const account = await BankAccount.create({
      sellerId: req.sellerId,
      branchId: req.user?.branchId || null,
      accountName: accountName.trim(),
      bankName: bankName.trim(),
      accountNumber: cleanAccNo,
      ifscCode: ifscCode.trim().toUpperCase(),
      branchName: branchName || '',
      accountType: accountType || 'CURRENT',
      openingBalance: Number(openingBalance) || 0,
      openingBalanceType,
      currentBalance: Number(openingBalance) || 0,
      ledgerId: ledger?._id || null,
      upiId: upiId || ''
    });

    logAuditEvent({
      sellerId: req.sellerId,
      branchId: req.user?.branchId,
      userId: req.user?._id,
      userName: req.user?.name,
      action: 'CREATE',
      module: 'BANKING',
      targetId: account._id,
      description: `Created Bank Account ${account.accountName} (${account.accountNumber})`
    });

    return ApiResponse.created(res, account, 'Bank account created successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * 2. CHEQUES MANAGEMENT
 */
export const getCheques = async (req, res, next) => {
  try {
    const { direction, status, bankAccountId } = req.query;
    const filter = { sellerId: req.sellerId };

    if (direction) filter.direction = direction;
    if (status) filter.status = status;
    if (bankAccountId) filter.bankAccountId = bankAccountId;

    const cheques = await Cheque.find(filter)
      .populate('bankAccountId', 'accountName bankName accountNumber')
      .populate('partyId', 'name phone')
      .sort({ chequeDate: -1, createdAt: -1 });

    return ApiResponse.success(res, cheques, 'Cheques retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const createCheque = async (req, res, next) => {
  try {
    const {
      chequeNumber,
      bankAccountId,
      partyId,
      partyName,
      chequeDate,
      amount,
      direction,
      remarks
    } = req.body;

    if (!chequeNumber || !bankAccountId || !amount || !direction) {
      throw ApiError.badRequest('Cheque number, bank account, amount, and direction are required');
    }

    const bankAcc = await BankAccount.findOne({ _id: bankAccountId, sellerId: req.sellerId });
    if (!bankAcc) {
      throw ApiError.notFound('Bank account not found');
    }

    let pName = partyName;
    if (partyId && !pName) {
      const party = await Party.findById(partyId);
      pName = party?.name || 'Party';
    }

    const cheque = await Cheque.create({
      sellerId: req.sellerId,
      branchId: req.user?.branchId || null,
      chequeNumber: chequeNumber.trim(),
      bankAccountId,
      partyId: partyId || null,
      partyName: pName || 'Direct',
      chequeDate: new Date(chequeDate || Date.now()),
      amount: Number(amount),
      direction,
      status: 'PENDING',
      remarks: remarks || '',
      createdBy: req.user?._id || null
    });

    return ApiResponse.created(res, cheque, 'Cheque registered successfully');
  } catch (error) {
    next(error);
  }
};

export const updateChequeStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, clearingDate, bounceReason } = req.body;

    const cheque = await Cheque.findOne({ _id: id, sellerId: req.sellerId });
    if (!cheque) {
      throw ApiError.notFound('Cheque record not found');
    }

    const bankAcc = await BankAccount.findById(cheque.bankAccountId);

    if (status === 'CLEARED' && cheque.status !== 'CLEARED') {
      cheque.status = 'CLEARED';
      cheque.clearingDate = clearingDate ? new Date(clearingDate) : new Date();

      // Update bank account balance
      if (bankAcc) {
        if (cheque.direction === 'RECEIVED') {
          bankAcc.currentBalance += cheque.amount;
        } else {
          bankAcc.currentBalance -= cheque.amount;
        }
        await bankAcc.save();

        if (bankAcc.ledgerId) {
          const ledger = await AccountLedger.findById(bankAcc.ledgerId);
          if (ledger) {
            ledger.currentBalance = bankAcc.currentBalance;
            await ledger.save();
          }
        }
      }
    } else if (status === 'BOUNCED') {
      cheque.status = 'BOUNCED';
      cheque.bounceReason = bounceReason || 'Insufficient funds / Signature discrepancy';
    } else if (status === 'CANCELLED') {
      cheque.status = 'CANCELLED';
    }

    await cheque.save();

    logAuditEvent({
      sellerId: req.sellerId,
      branchId: req.user?.branchId,
      userId: req.user?._id,
      userName: req.user?.name,
      action: 'UPDATE',
      module: 'BANKING',
      targetId: cheque._id,
      description: `Updated Cheque ${cheque.chequeNumber} status to ${cheque.status}`
    });

    return ApiResponse.success(res, cheque, `Cheque marked as ${cheque.status}`);
  } catch (error) {
    next(error);
  }
};

/**
 * 3. BANK RECONCILIATION STATEMENT (BRS)
 */
export const getBankReconciliation = async (req, res, next) => {
  try {
    const { bankAccountId } = req.params;

    const bankAccount = await BankAccount.findOne({ _id: bankAccountId, sellerId: req.sellerId })
      .populate('ledgerId');

    if (!bankAccount) {
      throw ApiError.notFound('Bank account not found');
    }

    const bookBalance = bankAccount.ledgerId?.currentBalance ?? bankAccount.currentBalance ?? 0;

    // 1. Cheques Issued but Not Cleared (adds to passbook balance)
    const unclearedIssued = await Cheque.find({
      sellerId: req.sellerId,
      bankAccountId,
      direction: 'ISSUED',
      status: 'PENDING'
    }).populate('partyId', 'name');

    // 2. Cheques Received/Deposited but Not Cleared (deducts from passbook balance)
    const unclearedDeposited = await Cheque.find({
      sellerId: req.sellerId,
      bankAccountId,
      direction: 'RECEIVED',
      status: 'PENDING'
    }).populate('partyId', 'name');

    const totalIssuedUncleared = unclearedIssued.reduce((sum, c) => sum + c.amount, 0);
    const totalDepositedUncleared = unclearedDeposited.reduce((sum, c) => sum + c.amount, 0);

    // Passbook Balance = Book Balance + Uncleared Issued - Uncleared Deposited
    const estimatedPassbookBalance = Math.round((bookBalance + totalIssuedUncleared - totalDepositedUncleared) * 100) / 100;

    return ApiResponse.success(
      res,
      {
        bankAccount: {
          id: bankAccount._id,
          name: bankAccount.accountName,
          bankName: bankAccount.bankName,
          accountNumber: bankAccount.accountNumber,
          ifsc: bankAccount.ifscCode
        },
        bookBalance: Math.round(bookBalance * 100) / 100,
        additions: {
          title: 'Cheques Issued but Not Presented for Payment (Add to Passbook)',
          total: Math.round(totalIssuedUncleared * 100) / 100,
          items: unclearedIssued
        },
        deductions: {
          title: 'Cheques Deposited but Not Yet Cleared/Credited (Deduct from Passbook)',
          total: Math.round(totalDepositedUncleared * 100) / 100,
          items: unclearedDeposited
        },
        estimatedPassbookBalance
      },
      'Bank Reconciliation Statement compiled successfully'
    );
  } catch (error) {
    next(error);
  }
};
