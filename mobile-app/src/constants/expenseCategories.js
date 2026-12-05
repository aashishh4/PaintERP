/**
 * Default expense category definitions matching backend STANDARD_EXPENSE_CATEGORIES.
 * Live categories (including custom seller expense ledgers) are fetched from GET /api/v1/expenses/categories.
 */
export const DEFAULT_EXPENSE_CATEGORIES = [
  { code: 'OFFICE_RENT', label: 'Office Rent', groupName: 'Indirect Expenses' },
  { code: 'EMPLOYEE_SALARY', label: 'Employee Salary', groupName: 'Indirect Expenses' },
  { code: 'TRANSPORTATION_DELIVERY', label: 'Transportation / Delivery', groupName: 'Direct Expenses' },
  { code: 'LOADING_UNLOADING', label: 'Loading & Unloading', groupName: 'Direct Expenses' },
  { code: 'ELECTRICITY', label: 'Electricity', groupName: 'Indirect Expenses' },
  { code: 'INTERNET_MOBILE', label: 'Internet & Mobile', groupName: 'Indirect Expenses' },
  { code: 'MARKETING_ADVERTISING', label: 'Marketing & Advertising', groupName: 'Indirect Expenses' },
  { code: 'FUEL', label: 'Fuel', groupName: 'Indirect Expenses' },
  { code: 'MAINTENANCE_REPAIR', label: 'Maintenance & Repair', groupName: 'Indirect Expenses' },
  { code: 'PACKAGING', label: 'Packaging', groupName: 'Direct Expenses' },
  { code: 'OTHER_EXPENSES', label: 'Other Expenses', groupName: 'Indirect Expenses' },
];

export const EXPENSE_PAYMENT_MODES = [
  { key: 'CASH', label: 'Cash' },
  { key: 'UPI', label: 'UPI' },
  { key: 'BANK', label: 'Bank' },
  { key: 'CHEQUE', label: 'Cheque' },
];
