export const SALES_RETURN_REASONS = [
  { key: 'DAMAGED', label: 'Damaged' },
  { key: 'DEFECTIVE', label: 'Defective' },
  { key: 'WRONG_PRODUCT', label: 'Wrong Product' },
  { key: 'EXCESS_QUANTITY', label: 'Excess Quantity' },
  { key: 'OTHER', label: 'Other' },
];

export const PURCHASE_RETURN_REASONS = [
  { key: 'DAMAGED', label: 'Damaged' },
  { key: 'DEFECTIVE', label: 'Defective' },
  { key: 'WRONG_PRODUCT', label: 'Wrong Product' },
  { key: 'EXCESS_QUANTITY', label: 'Excess Quantity' },
  { key: 'QUALITY_REJECTION', label: 'Quality Rejection' },
  { key: 'OTHER', label: 'Other' },
];

export const STOCK_CONDITIONS = [
  {
    key: 'SELLABLE',
    label: 'Sellable Stock',
    hint: 'Restock to available sellable batch quantity',
  },
  {
    key: 'DAMAGED',
    label: 'Damaged / Unsellable',
    hint: 'Track separately as damaged stock (not added to sellable inventory)',
  },
];
