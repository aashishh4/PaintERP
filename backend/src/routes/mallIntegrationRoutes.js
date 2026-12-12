import { Router } from 'express';
import {
  ingestMallWebhookEvent,
  configureCompanyClearingLedgers,
  getSellerMappings,
  createSellerMapping,
  updateSellerMapping,
  getProductMappings,
  createProductMapping,
  updateProductMapping,
  getIntegrationEvents,
  getIntegrationEventById,
  retryIntegrationEvent,
  getCompanyMallOrders,
  getCompanyMallOrderById,
  getCompanyMallPartnersOverview,
  dispatchCompanyMallOrderAction,
  getDealerMallOrders,
  getDealerMallOrderById,
  receiveDealerMallGoodsAction,
  getDistributorMallOrders,
  getDistributorMallOrderById,
  syncMyMallOrdersAction,
  convertMallOrderToPurchaseAction,
  syncCompanyMallOrdersAction,
  acceptDistributorOrderAction,
  rejectDistributorOrderAction,
  checkOrderStockAction,
  generateRoutedOrderInvoiceAction,
  getOrderTimelineAction,
  getCompanyNtpPartnerDirectoryAction,
  syncCompanyNtpPartnerDirectoryAction
} from '../controllers/mallIntegrationController.js';
import {
  mallWebhookRateLimiter,
  verifyMallWebhookSignature
} from '../middleware/mallWebhookMiddleware.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';
import {
  requireCompanyAdmin,
  requireDealer,
  requireRole,
  requirePermission,
  requireAnyPermission
} from '../middleware/rbacMiddleware.js';
import { PERMISSIONS, USER_ROLES } from '../constants/roles.js';

const router = Router();

/**
 * 1. Machine-to-Machine Mall Ordering App Webhook Ingestion (HMAC-SHA256 Signed)
 */
router.post(
  '/events',
  mallWebhookRateLimiter,
  verifyMallWebhookSignature,
  ingestMallWebhookEvent
);

/**
 * 2. Dealer-Scoped Read-Only Mall Orders Routes
 *    Strictly restricted to DEALER tenant (dealerSellerId === req.sellerId).
 *    Distributors and other Dealers are strictly rejected (403 / 404).
 */
router.get(
  '/dealer/orders',
  verifyAuth,
  resolveSellerContext,
  requireDealer,
  requirePermission(PERMISSIONS.PURCHASE_VIEW),
  getDealerMallOrders
);
router.get(
  '/dealer/orders/:id',
  verifyAuth,
  resolveSellerContext,
  requireDealer,
  requirePermission(PERMISSIONS.PURCHASE_VIEW),
  getDealerMallOrderById
);
router.post(
  '/dealer/orders/:id/receive-goods',
  verifyAuth,
  resolveSellerContext,
  requireDealer,
  requirePermission(PERMISSIONS.PURCHASE_MANAGE),
  requirePermission(PERMISSIONS.INVENTORY_MANAGE),
  receiveDealerMallGoodsAction
);

/**
 * 2B. Distributor-Scoped Read-Only Mall Orders Routes
 *     Strictly restricted to DISTRIBUTOR tenant (distributorSellerId === req.sellerId).
 */
router.get(
  '/distributor/orders',
  verifyAuth,
  resolveSellerContext,
  requireRole(USER_ROLES.DISTRIBUTOR),
  requirePermission(PERMISSIONS.PURCHASE_VIEW),
  getDistributorMallOrders
);
router.get(
  '/distributor/orders/:id',
  verifyAuth,
  resolveSellerContext,
  requireRole(USER_ROLES.DISTRIBUTOR),
  requirePermission(PERMISSIONS.PURCHASE_VIEW),
  getDistributorMallOrderById
);

/**
 * 2C. Authenticated Dealer & Distributor Manual Sync + Convert Mall Order to Purchase/Stock
 */
router.post(
  '/sync-my-orders',
  verifyAuth,
  resolveSellerContext,
  requireRole(USER_ROLES.DEALER, USER_ROLES.DISTRIBUTOR),
  syncMyMallOrdersAction
);
router.post(
  '/orders/:id/convert-to-purchase',
  verifyAuth,
  resolveSellerContext,
  requireRole(USER_ROLES.DEALER, USER_ROLES.DISTRIBUTOR),
  requirePermission(PERMISSIONS.PURCHASE_MANAGE),
  requirePermission(PERMISSIONS.INVENTORY_MANAGE),
  convertMallOrderToPurchaseAction
);

// District Distributor routing actions (strictly scoped to DISTRIBUTOR tenant)
router.post(
  '/distributor/orders/:id/accept',
  verifyAuth,
  resolveSellerContext,
  requireRole(USER_ROLES.DISTRIBUTOR),
  requirePermission(PERMISSIONS.SALES_CREATE),
  acceptDistributorOrderAction
);
router.post(
  '/distributor/orders/:id/reject',
  verifyAuth,
  resolveSellerContext,
  requireRole(USER_ROLES.DISTRIBUTOR),
  requirePermission(PERMISSIONS.SALES_CREATE),
  rejectDistributorOrderAction
);

// Shared tenant-scoped stock check, routed GST invoice generation & immutable timeline
router.get(
  '/orders/:id/stock-check',
  verifyAuth,
  resolveSellerContext,
  requireAnyPermission(PERMISSIONS.INVENTORY_VIEW, PERMISSIONS.BILLING_VIEW),
  checkOrderStockAction
);
router.post(
  '/orders/:id/generate-invoice',
  verifyAuth,
  resolveSellerContext,
  requirePermission(PERMISSIONS.BILLING_CREATE),
  requirePermission(PERMISSIONS.INVENTORY_MANAGE),
  generateRoutedOrderInvoiceAction
);
router.get(
  '/orders/:id/timeline',
  verifyAuth,
  resolveSellerContext,
  requireAnyPermission(PERMISSIONS.BILLING_VIEW, PERMISSIONS.SALES_VIEW, PERMISSIONS.PURCHASE_VIEW),
  getOrderTimelineAction
);

/**
 * 3. Company Admin Management, Inbox Inspection & Staged Company Order Routes
 *    Strictly restricted to Nature Tree Paints Company Admin / Authorized Company Staff.
 *    Distributors and Dealers are explicitly rejected with HTTP 403 by requireCompanyAdmin.
 */
router.use(verifyAuth);
router.use(resolveSellerContext);
router.use(requireCompanyAdmin);

// Company Payment Gateway Clearing Account & Customer Advances configuration (Option B1)
router.post(
  '/config/clearing-ledgers',
  requirePermission(PERMISSIONS.INTEGRATIONS_MANAGE),
  configureCompanyClearingLedgers
);

// Seller mappings (COMPANY [MANUFACTURER] & DEALER only)
router.get(
  '/mappings/sellers',
  requirePermission(PERMISSIONS.INTEGRATIONS_VIEW),
  getSellerMappings
);
router.post(
  '/mappings/sellers',
  requirePermission(PERMISSIONS.INTEGRATIONS_MANAGE),
  createSellerMapping
);
router.put(
  '/mappings/sellers/:id',
  requirePermission(PERMISSIONS.INTEGRATIONS_MANAGE),
  updateSellerMapping
);

// Per-tenant Product / SKU mappings (MANUFACTURER & DEALER only)
router.get(
  '/mappings/products',
  requirePermission(PERMISSIONS.INTEGRATIONS_VIEW),
  getProductMappings
);
router.post(
  '/mappings/products',
  requirePermission(PERMISSIONS.INTEGRATIONS_MANAGE),
  createProductMapping
);
router.put(
  '/mappings/products/:id',
  requirePermission(PERMISSIONS.INTEGRATIONS_MANAGE),
  updateProductMapping
);

// Webhook Event Inbox inspection
router.get(
  '/events',
  requirePermission(PERMISSIONS.INTEGRATIONS_VIEW),
  getIntegrationEvents
);
router.get(
  '/events/:eventId',
  requirePermission(PERMISSIONS.INTEGRATIONS_VIEW),
  getIntegrationEventById
);
router.post(
  '/events/:eventId/retry',
  requirePermission(PERMISSIONS.INTEGRATIONS_MANAGE),
  retryIntegrationEvent
);

// Company-scoped staged ExternalOrder visibility (Phase 2 read-only)
router.get(
  '/company/orders',
  requireAnyPermission(
    PERMISSIONS.INTEGRATIONS_VIEW,
    PERMISSIONS.SALES_VIEW,
    PERMISSIONS.BILLING_VIEW
  ),
  getCompanyMallOrders
);
router.get(
  '/company/partners',
  requireAnyPermission(
    PERMISSIONS.INTEGRATIONS_VIEW,
    PERMISSIONS.SALES_VIEW,
    PERMISSIONS.BILLING_VIEW
  ),
  getCompanyMallPartnersOverview
);
router.get(
  '/company/orders/:id',
  requireAnyPermission(
    PERMISSIONS.INTEGRATIONS_VIEW,
    PERMISSIONS.SALES_VIEW,
    PERMISSIONS.BILLING_VIEW
  ),
  getCompanyMallOrderById
);
router.post(
  '/company/orders/:id/dispatch',
  requirePermission(PERMISSIONS.BILLING_CREATE),
  requirePermission(PERMISSIONS.INVENTORY_MANAGE),
  dispatchCompanyMallOrderAction
);
router.post(
  '/company/sync-orders',
  syncCompanyMallOrdersAction
);

router.get(
  '/company/ntp-partners',
  requirePermission(PERMISSIONS.INTEGRATIONS_VIEW),
  getCompanyNtpPartnerDirectoryAction
);

router.post(
  '/company/ntp-partners/sync',
  requirePermission(PERMISSIONS.INTEGRATIONS_MANAGE),
  syncCompanyNtpPartnerDirectoryAction
);

export default router;
