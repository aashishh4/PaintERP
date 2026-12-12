export const SELLER_TYPES = {
  MANUFACTURER: 'MANUFACTURER',
  DISTRIBUTOR: 'DISTRIBUTOR',
  DEALER: 'DEALER'
};

export const USER_ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  MANUFACTURER: 'MANUFACTURER',
  COMPANY_ADMIN: 'COMPANY_ADMIN',
  DISTRIBUTOR: 'DISTRIBUTOR',
  DEALER: 'DEALER',
  STAFF: 'STAFF',
  ACCOUNTS_STAFF: 'ACCOUNTS_STAFF',
  SALES_STAFF: 'SALES_STAFF',
  OPERATIONS_STAFF: 'OPERATIONS_STAFF',
  SUPPORT_STAFF: 'SUPPORT_STAFF',
  HR_STAFF: 'HR_STAFF'
};

export const COMPANY_ADMIN_ROLES = [
  USER_ROLES.SUPER_ADMIN,
  USER_ROLES.MANUFACTURER,
  USER_ROLES.COMPANY_ADMIN
];

export const COMPANY_STAFF_ROLES = [
  USER_ROLES.STAFF,
  USER_ROLES.ACCOUNTS_STAFF,
  USER_ROLES.SALES_STAFF,
  USER_ROLES.OPERATIONS_STAFF,
  USER_ROLES.SUPPORT_STAFF,
  USER_ROLES.HR_STAFF
];

export const ALL_COMPANY_ROLES = [
  ...COMPANY_ADMIN_ROLES,
  ...COMPANY_STAFF_ROLES
];

export const PARTNER_ROLES = [
  USER_ROLES.DISTRIBUTOR,
  USER_ROLES.DEALER
];

export const PERMISSIONS = {
  // Legacy module permissions
  BILLING_CREATE: 'billing:create',
  BILLING_VIEW: 'billing:view',
  BILLING_CANCEL: 'billing:cancel',
  INVENTORY_VIEW: 'inventory:view',
  INVENTORY_MANAGE: 'inventory:manage',
  PURCHASE_VIEW: 'purchase:view',
  PURCHASE_MANAGE: 'purchase:manage',
  PARTY_VIEW: 'party:view',
  PARTY_MANAGE: 'party:manage',
  PAYMENT_VIEW: 'payment:view',
  PAYMENT_RECORD: 'payment:record',
  REPORT_VIEW: 'report:view',
  SETTINGS_MANAGE: 'settings:manage',
  ACCOUNTING_VIEW: 'accounting:view',
  ACCOUNTING_MANAGE: 'accounting:manage',
  BRANCH_MANAGE: 'branch:manage',
  HR_MANAGE: 'hr:manage',
  MANUFACTURING_MANAGE: 'manufacturing:manage',
  CRM_MANAGE: 'crm:manage',

  // Granular action permissions across company modules
  USERS_VIEW: 'users:view',
  USERS_CREATE: 'users:create',
  USERS_EDIT: 'users:edit',
  USERS_DELETE: 'users:delete',
  USERS_EXPORT: 'users:export',

  REGISTRATIONS_VIEW: 'registrations:view',
  REGISTRATIONS_APPROVE: 'registrations:approve',
  REGISTRATIONS_EXPORT: 'registrations:export',

  BILLING_EDIT: 'billing:edit',
  BILLING_APPROVE: 'billing:approve',
  BILLING_DELETE: 'billing:delete',
  BILLING_EXPORT: 'billing:export',

  SALES_VIEW: 'sales:view',
  SALES_CREATE: 'sales:create',
  SALES_EDIT: 'sales:edit',
  SALES_APPROVE: 'sales:approve',
  SALES_EXPORT: 'sales:export',

  INVENTORY_CREATE: 'inventory:create',
  INVENTORY_EDIT: 'inventory:edit',
  INVENTORY_EXPORT: 'inventory:export',

  PURCHASE_CREATE: 'purchase:create',
  PURCHASE_EDIT: 'purchase:edit',
  PURCHASE_APPROVE: 'purchase:approve',
  PURCHASE_EXPORT: 'purchase:export',

  PRODUCTS_VIEW: 'products:view',
  PRODUCTS_CREATE: 'products:create',
  PRODUCTS_EDIT: 'products:edit',
  PRODUCTS_DELETE: 'products:delete',
  PRODUCTS_EXPORT: 'products:export',

  ACCOUNTING_CREATE: 'accounting:create',
  ACCOUNTING_EDIT: 'accounting:edit',
  ACCOUNTING_APPROVE: 'accounting:approve',
  ACCOUNTING_EXPORT: 'accounting:export',

  EXPENSES_VIEW: 'expenses:view',
  EXPENSES_CREATE: 'expenses:create',
  EXPENSES_MANAGE: 'expenses:manage',

  REPORTS_EXPORT: 'reports:export',

  HR_VIEW: 'hr:view',
  HR_CREATE: 'hr:create',
  HR_EDIT: 'hr:edit',
  HR_APPROVE: 'hr:approve',
  HR_EXPORT: 'hr:export',

  SETTINGS_VIEW: 'settings:view',
  SETTINGS_EDIT: 'settings:edit',

  AUDIT_VIEW: 'audit:view',
  AUDIT_EXPORT: 'audit:export',

  INTEGRATIONS_VIEW: 'integrations:view',
  INTEGRATIONS_MANAGE: 'integrations:manage',

  GST_VIEW: 'gst:view',
  GST_PREPARE: 'gst:prepare',
  GST_EXPORT: 'gst:export',
  GST_FILE: 'gst:file',
  GST_PAY: 'gst:pay'
};

export const ALL_PERMISSIONS = Object.values(PERMISSIONS);

export const PERMISSION_MODULES = [
  {
    key: 'users',
    label: 'User Management',
    description: 'Manage company users, admins, staff, roles, and status',
    actions: ['view', 'create', 'edit', 'delete', 'export']
  },
  {
    key: 'registrations',
    label: 'Partner Registrations',
    description: 'Review and approve Distributor and Dealer mobile onboarding',
    actions: ['view', 'approve', 'export']
  },
  {
    key: 'billing',
    label: 'Billing & POS Invoices',
    description: 'GST invoice generation, billing counters, and receipts',
    actions: ['view', 'create', 'edit', 'approve', 'delete', 'export']
  },
  {
    key: 'sales',
    label: 'Sales Orders & CRM',
    description: 'Deals pipeline, quotations, orders, and sales returns',
    actions: ['view', 'create', 'edit', 'approve', 'export']
  },
  {
    key: 'inventory',
    label: 'Inventory & Stock',
    description: 'Batch tracking, Godowns, stock transfers, and valuation',
    actions: ['view', 'create', 'edit', 'export']
  },
  {
    key: 'purchase',
    label: 'Purchases & Inward GRN',
    description: 'Purchase orders, material receipt, and supplier returns',
    actions: ['view', 'create', 'edit', 'approve', 'export']
  },
  {
    key: 'products',
    label: 'Products & Price Lists',
    description: 'Paint items, shades, packaging, price lists, and schemes',
    actions: ['view', 'create', 'edit', 'delete', 'export']
  },
  {
    key: 'accounting',
    label: 'Finance & Chart of Accounts',
    description: 'Vouchers, ledger, payments, banking, and BRS',
    actions: ['view', 'create', 'edit', 'approve', 'export']
  },
  {
    key: 'expenses',
    label: 'Expense Management',
    description: 'Record operational expenses, receipts, and controlled reversals',
    actions: ['view', 'create', 'manage']
  },
  {
    key: 'reports',
    label: 'Reports & Analytics',
    description: 'GST reports, sales analysis, financial statements, and metrics',
    actions: ['view', 'export']
  },
  {
    key: 'hr',
    label: 'HR & Payroll',
    description: 'Employee directory, attendance logs, and payroll runs',
    actions: ['view', 'create', 'edit', 'approve', 'export']
  },
  {
    key: 'settings',
    label: 'Company Settings',
    description: 'Business profile, tax policies, and branches',
    actions: ['view', 'edit']
  },
  {
    key: 'audit',
    label: 'Security & Audit Logs',
    description: 'Immutable system audit trail and incident inspection',
    actions: ['view', 'export']
  },
  {
    key: 'integrations',
    label: 'External Integrations (Mall App)',
    description: 'Manage verified Mall Ordering App mappings, webhook inbox, and reconciliation',
    actions: ['view', 'manage']
  }
];

export const COMPANY_DEPARTMENTS = [
  'Management & Executive',
  'Finance & Accounts',
  'Sales & Marketing',
  'Plant & Operations',
  'Warehouse & Logistics',
  'Customer Support',
  'Human Resources',
  'Information Technology'
];

export const DEFAULT_ROLE_PERMISSIONS = {
  [USER_ROLES.SUPER_ADMIN]: ALL_PERMISSIONS,
  [USER_ROLES.MANUFACTURER]: ALL_PERMISSIONS,
  [USER_ROLES.COMPANY_ADMIN]: ALL_PERMISSIONS.filter(p => !p.includes('users:delete')),
  [USER_ROLES.ACCOUNTS_STAFF]: [
    'accounting:view',
    'accounting:create',
    'accounting:edit',
    'accounting:approve',
    'accounting:export',
    'accounting:manage',
    'expenses:view',
    'expenses:create',
    'expenses:manage',
    'billing:view',
    'billing:export',
    'purchase:view',
    'purchase:export',
    'reports:view',
    'reports:export',
    'payment:view',
    'payment:record',
    'report:view',
    'integrations:view'
  ],
  [USER_ROLES.SALES_STAFF]: [
    'sales:view',
    'sales:create',
    'sales:edit',
    'sales:export',
    'billing:view',
    'billing:create',
    'billing:export',
    'products:view',
    'products:export',
    'party:view',
    'party:manage',
    'reports:view'
  ],
  [USER_ROLES.OPERATIONS_STAFF]: [
    'inventory:view',
    'inventory:create',
    'inventory:edit',
    'inventory:export',
    'inventory:manage',
    'purchase:view',
    'purchase:create',
    'purchase:edit',
    'purchase:approve',
    'purchase:export',
    'purchase:manage',
    'products:view',
    'products:export'
  ],
  [USER_ROLES.SUPPORT_STAFF]: [
    'sales:view',
    'party:view',
    'billing:view',
    'reports:view',
    'crm:manage'
  ],
  [USER_ROLES.HR_STAFF]: [
    'hr:view',
    'hr:create',
    'hr:edit',
    'hr:approve',
    'hr:export',
    'hr:manage',
    'reports:view'
  ],
  [USER_ROLES.STAFF]: [
    'billing:view',
    'billing:create',
    'inventory:view',
    'party:view'
  ]
};
