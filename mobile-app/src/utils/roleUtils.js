/**
 * Centralized mobile workspace role and permission resolution.
 * - Workspace type is strictly derived from authenticated seller.sellerType (never guessed from user.role).
 * - STAFF users inherit their seller's actual sellerType and are gated by user.permissions.
 * - Frontend checks are strictly UX/navigation guards; backend middleware remains authoritative.
 */

export const ROUTE_ACCESS_RULES = {
  Home: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'] },
  Products: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'] },
  Inventory: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'], permission: 'inventory:view' },
  StockMovementHistory: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'], permission: 'inventory:view' },
  Billing: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'], permission: 'billing:view' },
  More: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'] },
  MyDealers: { allowedSellerTypes: ['DISTRIBUTOR'], permission: 'party:view' },
  CustomerList: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'], permission: 'party:view' },
  CustomerDetail: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'], permission: 'party:view' },
  CreateInvoice: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'], permission: 'billing:create' },
  InvoiceDetail: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'], permission: 'billing:view' },
  MallOrders: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'], permission: 'purchase:view' },
  PurchaseEntry: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'], permission: 'purchase:manage' },
  PaymentReceipt: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'], permission: 'payment:record' },
  Ledger: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'], permission: 'accounting:view' },
  PartyLedgerDetail: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'], permission: 'accounting:view' },
  Expenses: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'], permission: 'expenses:view' },
  AddExpense: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'], permission: 'expenses:create' },
  ExpenseDetail: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'], permission: 'expenses:view' },
  SalesReturns: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'], permission: 'billing:view' },
  CreateSalesReturn: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'], permission: 'billing:create' },
  SalesReturnDetail: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'], permission: 'billing:view' },
  PurchaseReturns: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'], permission: 'purchase:view' },
  CreatePurchaseReturn: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'], permission: 'purchase:manage' },
  PurchaseReturnDetail: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'], permission: 'purchase:view' },
  Reports: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'], permission: 'report:view' },
  GstComplianceHub: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'], permission: 'gst:view' },
  Profile: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'] },
  AppHealth: { allowedSellerTypes: ['DISTRIBUTOR', 'DEALER'] },
};

export function resolveWorkspaceRole(profile) {
  const user = profile?.user || null;
  const seller = profile?.seller || null;

  const userRole = String(user?.role || '').trim().toUpperCase();
  const sellerType = String(seller?.sellerType || '').trim().toUpperCase();
  const permissions = Array.isArray(user?.permissions) ? user.permissions : [];
  const isStaff = userRole === 'STAFF';

  if (sellerType === 'DISTRIBUTOR') {
    return {
      workspaceType: 'DISTRIBUTOR',
      sellerType: 'DISTRIBUTOR',
      userRole,
      isDistributor: true,
      isDealer: false,
      isStaff,
      isValid: true,
      roleBadgeText: isStaff ? 'DISTRIBUTOR STAFF' : 'DISTRIBUTOR',
      permissions,
    };
  }

  if (sellerType === 'DEALER') {
    return {
      workspaceType: 'DEALER',
      sellerType: 'DEALER',
      userRole,
      isDistributor: false,
      isDealer: true,
      isStaff,
      isValid: true,
      roleBadgeText: isStaff ? 'DEALER STAFF' : 'DEALER',
      permissions,
    };
  }

  return {
    workspaceType: 'INVALID',
    sellerType: sellerType || null,
    userRole: userRole || null,
    isDistributor: false,
    isDealer: false,
    isStaff,
    isValid: false,
    roleBadgeText: 'UNASSIGNED',
    permissions: [],
  };
}

/**
 * Checks whether the resolved role has a specific permission.
 * - Owners (DISTRIBUTOR / DEALER) have full tenant permissions within their sellerType.
 * - STAFF must match exact permission, module wildcard (`module:*`), or global wildcard (`*:*`).
 */
export function hasPermission(roleInfo, permission) {
  if (!roleInfo?.isValid) {
    return false;
  }
  if (!permission) {
    return true;
  }
  if (!roleInfo.isStaff) {
    return true;
  }
  const perms = Array.isArray(roleInfo.permissions) ? roleInfo.permissions : [];
  const modulePrefix = String(permission).split(':')[0];
  return (
    perms.includes('*:*') ||
    perms.includes(permission) ||
    perms.includes(`${modulePrefix}:*`)
  );
}

/**
 * Checks whether the resolved role is allowed to access a named mobile route.
 */
export function canAccessRoute(roleInfo, routeName) {
  if (!roleInfo?.isValid) {
    return false;
  }
  const rule = ROUTE_ACCESS_RULES[routeName];
  if (!rule) {
    return true;
  }
  if (
    Array.isArray(rule.allowedSellerTypes) &&
    !rule.allowedSellerTypes.includes(roleInfo.sellerType)
  ) {
    return false;
  }
  if (rule.permission && !hasPermission(roleInfo, rule.permission)) {
    return false;
  }
  return true;
}

export default resolveWorkspaceRole;
