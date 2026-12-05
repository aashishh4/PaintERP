import { AccountGroup } from '../models/AccountGroup.js';
import { AccountLedger } from '../models/AccountLedger.js';
import { Seller } from '../models/Seller.js';
import { SELLER_TYPES } from '../constants/roles.js';
import { ApiError } from '../utils/apiError.js';

const STANDARD_PRIMARY_GROUPS = [
  { name: 'Capital Account', nature: 'EQUITY', affectsGrossProfit: false, code: 'CAP_ACC' },
  { name: 'Loans (Liability)', nature: 'LIABILITY', affectsGrossProfit: false, code: 'LOAN_LIAB' },
  { name: 'Current Liabilities', nature: 'LIABILITY', affectsGrossProfit: false, code: 'CUR_LIAB' },
  { name: 'Fixed Assets', nature: 'ASSET', affectsGrossProfit: false, code: 'FIX_ASSET' },
  { name: 'Investments', nature: 'ASSET', affectsGrossProfit: false, code: 'INVEST' },
  { name: 'Current Assets', nature: 'ASSET', affectsGrossProfit: false, code: 'CUR_ASSET' },
  { name: 'Branch / Divisions', nature: 'LIABILITY', affectsGrossProfit: false, code: 'BRANCH_DIV' },
  { name: 'Misc. Expenses (ASSET)', nature: 'ASSET', affectsGrossProfit: false, code: 'MISC_EXP' },
  { name: 'Suspense A/c', nature: 'LIABILITY', affectsGrossProfit: false, code: 'SUSPENSE' },
  { name: 'Sales Accounts', nature: 'INCOME', affectsGrossProfit: true, code: 'SALES_ACC' },
  { name: 'Purchase Accounts', nature: 'EXPENSE', affectsGrossProfit: true, code: 'PUR_ACC' },
  { name: 'Direct Incomes', nature: 'INCOME', affectsGrossProfit: true, code: 'DIR_INC' },
  { name: 'Indirect Incomes', nature: 'INCOME', affectsGrossProfit: false, code: 'INDIR_INC' },
  { name: 'Direct Expenses', nature: 'EXPENSE', affectsGrossProfit: true, code: 'DIR_EXP' },
  { name: 'Indirect Expenses', nature: 'EXPENSE', affectsGrossProfit: false, code: 'INDIR_EXP' }
];

const STANDARD_SECONDARY_GROUPS = [
  { name: 'Sundry Debtors', parentName: 'Current Assets', nature: 'ASSET', affectsGrossProfit: false, code: 'DEBTORS' },
  { name: 'Sundry Creditors', parentName: 'Current Liabilities', nature: 'LIABILITY', affectsGrossProfit: false, code: 'CREDITORS' },
  { name: 'Bank Accounts', parentName: 'Current Assets', nature: 'ASSET', affectsGrossProfit: false, code: 'BANK_ACC' },
  { name: 'Cash-in-Hand', parentName: 'Current Assets', nature: 'ASSET', affectsGrossProfit: false, code: 'CASH_HAND' },
  { name: 'Duties & Taxes', parentName: 'Current Liabilities', nature: 'LIABILITY', affectsGrossProfit: false, code: 'DUTIES_TAXES' },
  { name: 'Stock-in-Hand', parentName: 'Current Assets', nature: 'ASSET', affectsGrossProfit: true, code: 'STOCK_HAND' },
  { name: 'Deposits (Asset)', parentName: 'Current Assets', nature: 'ASSET', affectsGrossProfit: false, code: 'DEPOSITS' },
  { name: 'Loans & Advances (Asset)', parentName: 'Current Assets', nature: 'ASSET', affectsGrossProfit: false, code: 'LOANS_ADV' },
  { name: 'Bank OD A/c', parentName: 'Loans (Liability)', nature: 'LIABILITY', affectsGrossProfit: false, code: 'BANK_OD' },
  { name: 'Secured Loans', parentName: 'Loans (Liability)', nature: 'LIABILITY', affectsGrossProfit: false, code: 'SEC_LOANS' },
  { name: 'Unsecured Loans', parentName: 'Loans (Liability)', nature: 'LIABILITY', affectsGrossProfit: false, code: 'UNSEC_LOANS' },
  { name: 'Provisions', parentName: 'Current Liabilities', nature: 'LIABILITY', affectsGrossProfit: false, code: 'PROVISIONS' }
];

export const seedDefaultChartOfAccounts = async (sellerId) => {
  const existingCount = await AccountGroup.countDocuments({ sellerId });
  if (existingCount > 0) {
    return; // Already initialized
  }

  // 1. Seed Primary Groups
  const groupMap = new Map();
  for (const group of STANDARD_PRIMARY_GROUPS) {
    const doc = await AccountGroup.create({
      sellerId,
      name: group.name,
      parentGroup: null,
      nature: group.nature,
      affectsGrossProfit: group.affectsGrossProfit,
      isDefault: true,
      code: group.code
    });
    groupMap.set(group.name, doc._id);
  }

  // 2. Seed Secondary Groups with parent IDs
  for (const group of STANDARD_SECONDARY_GROUPS) {
    const parentId = groupMap.get(group.parentName) || null;
    const doc = await AccountGroup.create({
      sellerId,
      name: group.name,
      parentGroup: parentId,
      nature: group.nature,
      affectsGrossProfit: group.affectsGrossProfit,
      isDefault: true,
      code: group.code
    });
    groupMap.set(group.name, doc._id);
  }

  // 3. Seed Standard Ledgers
  const defaultLedgers = [
    { name: 'Cash', groupName: 'Cash-in-Hand', openingBalanceType: 'DR' },
    { name: 'Sales Account', groupName: 'Sales Accounts', openingBalanceType: 'CR' },
    { name: 'Purchase Account', groupName: 'Purchase Accounts', openingBalanceType: 'DR' },
    { name: 'Output CGST', groupName: 'Duties & Taxes', openingBalanceType: 'CR' },
    { name: 'Output SGST', groupName: 'Duties & Taxes', openingBalanceType: 'CR' },
    { name: 'Output IGST', groupName: 'Duties & Taxes', openingBalanceType: 'CR' },
    { name: 'Input CGST', groupName: 'Duties & Taxes', openingBalanceType: 'DR' },
    { name: 'Input SGST', groupName: 'Duties & Taxes', openingBalanceType: 'DR' },
    { name: 'Input IGST', groupName: 'Duties & Taxes', openingBalanceType: 'DR' },
    { name: 'Round Off Account', groupName: 'Indirect Expenses', openingBalanceType: 'DR' },
    { name: 'Discount Allowed', groupName: 'Indirect Expenses', openingBalanceType: 'DR' },
    { name: 'Discount Received', groupName: 'Indirect Incomes', openingBalanceType: 'CR' }
  ];

  for (const item of defaultLedgers) {
    const groupId = groupMap.get(item.groupName);
    if (groupId) {
      await AccountLedger.create({
        sellerId,
        groupId,
        name: item.name,
        openingBalance: 0,
        openingBalanceType: item.openingBalanceType,
        currentBalance: 0,
        isDefault: true,
        status: 'ACTIVE'
      });
    }
  }
};

export const getOrCreatePartyLedger = async (sellerId, party) => {
  let ledger = await AccountLedger.findOne({
    sellerId,
    $or: [{ partyId: party._id }, { name: `${party.name} (${party.partyType})` }]
  });
  if (ledger) {
    if (!ledger.partyId || ledger.partyId.toString() !== party._id.toString()) {
      ledger.partyId = party._id;
      await ledger.save();
    }
    return ledger;
  }

  await seedDefaultChartOfAccounts(sellerId);

  const groupName = party.partyType === 'SUPPLIER' ? 'Sundry Creditors' : 'Sundry Debtors';
  let group = await AccountGroup.findOne({ sellerId, name: groupName });
  if (!group) {
    group = await AccountGroup.findOne({ sellerId, name: 'Current Assets' });
  }

  const openingBalance = Math.abs(party.openingBalance || 0);
  const openingType = party.partyType === 'SUPPLIER' ? 'CR' : 'DR';

  ledger = await AccountLedger.create({
    sellerId,
    groupId: group._id,
    name: `${party.name} (${party.partyType})`,
    partyId: party._id,
    openingBalance,
    openingBalanceType: openingType,
    currentBalance: openingBalance,
    status: 'ACTIVE'
  });

  return ledger;
};

/**
 * Option B1 (Company-to-Dealer Direct Sales):
 * Idempotently provisions Company-level (MANUFACTURER only) ledgers for Mall payment gateway handling:
 *  - "Payment Gateway Clearing A/c" under Current Assets (DR normal)
 *  - "Payment Gateway Charges" under Indirect Expenses (DR normal)
 * Strictly configuration-only: never posts any voucher or alters balances.
 */
export const ensureMallPaymentClearingLedgers = async (companySellerId) => {
  const seller = await Seller.findById(companySellerId).select('sellerType status businessName').lean();
  if (!seller) {
    throw ApiError.notFound('Company seller organization not found.');
  }
  if (seller.sellerType !== SELLER_TYPES.MANUFACTURER) {
    throw ApiError.badRequest(
      'Payment Gateway Clearing Account is restricted strictly to the Company (MANUFACTURER) tenant.'
    );
  }

  await seedDefaultChartOfAccounts(companySellerId);

  const currentAssetsGroup = await AccountGroup.findOne({
    sellerId: companySellerId,
    name: 'Current Assets'
  });
  if (!currentAssetsGroup) {
    throw ApiError.internal('Current Assets account group missing for Company Chart of Accounts.');
  }

  let clearingLedger = await AccountLedger.findOne({
    sellerId: companySellerId,
    $or: [{ code: 'PG_CLEARING' }, { name: 'Payment Gateway Clearing A/c' }]
  }).populate('groupId', 'name nature code');

  if (!clearingLedger) {
    const created = await AccountLedger.create({
      sellerId: companySellerId,
      groupId: currentAssetsGroup._id,
      name: 'Payment Gateway Clearing A/c',
      code: 'PG_CLEARING',
      openingBalance: 0,
      openingBalanceType: 'DR',
      currentBalance: 0,
      isDefault: false,
      status: 'ACTIVE'
    });
    clearingLedger = await AccountLedger.findById(created._id).populate('groupId', 'name nature code');
  }

  const indirectExpensesGroup = await AccountGroup.findOne({
    sellerId: companySellerId,
    name: 'Indirect Expenses'
  });
  if (!indirectExpensesGroup) {
    throw ApiError.internal('Indirect Expenses account group missing for Company Chart of Accounts.');
  }

  let chargesLedger = await AccountLedger.findOne({
    sellerId: companySellerId,
    $or: [{ code: 'PG_CHARGES' }, { name: 'Payment Gateway Charges' }]
  }).populate('groupId', 'name nature code');

  if (!chargesLedger) {
    const created = await AccountLedger.create({
      sellerId: companySellerId,
      groupId: indirectExpensesGroup._id,
      name: 'Payment Gateway Charges',
      code: 'PG_CHARGES',
      openingBalance: 0,
      openingBalanceType: 'DR',
      currentBalance: 0,
      isDefault: false,
      status: 'ACTIVE'
    });
    chargesLedger = await AccountLedger.findById(created._id).populate('groupId', 'name nature code');
  }

  const currentLiabilitiesGroup = await AccountGroup.findOne({
    sellerId: companySellerId,
    name: 'Current Liabilities'
  });
  if (!currentLiabilitiesGroup) {
    throw ApiError.internal('Current Liabilities account group missing for Company Chart of Accounts.');
  }

  let customerAdvancesLedger = await AccountLedger.findOne({
    sellerId: companySellerId,
    $or: [{ code: 'CUST_ADVANCES' }, { name: 'Advance from Customers' }]
  }).populate('groupId', 'name nature code');

  if (!customerAdvancesLedger) {
    const created = await AccountLedger.create({
      sellerId: companySellerId,
      groupId: currentLiabilitiesGroup._id,
      name: 'Advance from Customers',
      code: 'CUST_ADVANCES',
      openingBalance: 0,
      openingBalanceType: 'CR',
      currentBalance: 0,
      isDefault: false,
      status: 'ACTIVE'
    });
    customerAdvancesLedger = await AccountLedger.findById(created._id).populate(
      'groupId',
      'name nature code'
    );
  }

  return {
    paymentClearingLedger: clearingLedger,
    gatewayChargesLedger: chargesLedger,
    customerAdvancesLedger
  };
};
