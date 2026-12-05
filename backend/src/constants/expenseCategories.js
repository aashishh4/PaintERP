/**
 * Standard configurable expense categories mapped to Chart of Accounts
 * AccountGroups (Indirect Expenses / Direct Expenses) and AccountLedgers.
 */

export const STANDARD_EXPENSE_CATEGORIES = [
  {
    code: 'OFFICE_RENT',
    label: 'Office Rent',
    ledgerName: 'Office Rent',
    groupName: 'Indirect Expenses',
    description: 'Shop, showroom, warehouse or office rent payments'
  },
  {
    code: 'EMPLOYEE_SALARY',
    label: 'Employee Salary',
    ledgerName: 'Salary & Wages',
    groupName: 'Indirect Expenses',
    description: 'Staff salaries, allowances, and helper wages'
  },
  {
    code: 'TRANSPORTATION_DELIVERY',
    label: 'Transportation / Delivery',
    ledgerName: 'Transportation & Delivery',
    groupName: 'Direct Expenses',
    description: 'Freight, tempo hire, transport and goods delivery charges'
  },
  {
    code: 'LOADING_UNLOADING',
    label: 'Loading & Unloading',
    ledgerName: 'Loading & Unloading',
    groupName: 'Direct Expenses',
    description: 'Hamali, stock loading and unloading labour charges'
  },
  {
    code: 'ELECTRICITY',
    label: 'Electricity',
    ledgerName: 'Electricity Expenses',
    groupName: 'Indirect Expenses',
    description: 'Electricity bills, power backup and generator running costs'
  },
  {
    code: 'INTERNET_MOBILE',
    label: 'Internet & Mobile',
    ledgerName: 'Internet & Mobile Expenses',
    groupName: 'Indirect Expenses',
    description: 'Broadband, Wi-Fi, landline and staff mobile recharges'
  },
  {
    code: 'MARKETING_ADVERTISING',
    label: 'Marketing & Advertising',
    ledgerName: 'Marketing & Advertising',
    groupName: 'Indirect Expenses',
    description: 'Signboards, pamphlets, local promotions and dealer events'
  },
  {
    code: 'FUEL',
    label: 'Fuel',
    ledgerName: 'Fuel & Conveyance',
    groupName: 'Indirect Expenses',
    description: 'Petrol, diesel and local field conveyance expenses'
  },
  {
    code: 'MAINTENANCE_REPAIR',
    label: 'Maintenance & Repair',
    ledgerName: 'Maintenance & Repair',
    groupName: 'Indirect Expenses',
    description: 'Tinting machine servicing, shop maintenance and equipment repairs'
  },
  {
    code: 'PACKAGING',
    label: 'Packaging',
    ledgerName: 'Packaging Expenses',
    groupName: 'Direct Expenses',
    description: 'Cartons, strapping, tape and dispatch packing materials'
  },
  {
    code: 'OTHER_EXPENSES',
    label: 'Other Expenses',
    ledgerName: 'Other Expenses',
    groupName: 'Indirect Expenses',
    description: 'Miscellaneous business operating expenses'
  }
];

export const PAYMENT_MODES = ['CASH', 'UPI', 'BANK', 'CHEQUE'];

export const PAYMENT_MODE_ALIASES = {
  CASH: 'CASH',
  UPI: 'UPI',
  BANK: 'BANK',
  BANK_TRANSFER: 'BANK',
  NEFT: 'BANK',
  RTGS: 'BANK',
  IMPS: 'BANK',
  CARD: 'BANK',
  CHEQUE: 'CHEQUE'
};

export function normalizePaymentMode(raw) {
  if (!raw) return 'CASH';
  const key = String(raw).trim().toUpperCase().replace(/\s+/g, '_');
  return PAYMENT_MODE_ALIASES[key] || null;
}

export function findStandardExpenseCategory(categoryInput) {
  if (!categoryInput) return null;
  const raw = String(categoryInput).trim();
  const upperCode = raw.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');
  const lower = raw.toLowerCase();

  return (
    STANDARD_EXPENSE_CATEGORIES.find(
      (cat) =>
        cat.code === upperCode ||
        cat.label.toLowerCase() === lower ||
        cat.ledgerName.toLowerCase() === lower
    ) || null
  );
}
