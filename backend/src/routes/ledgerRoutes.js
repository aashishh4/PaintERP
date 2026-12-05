import { Router } from 'express';
import { getLedgerList, getPartyLedger } from '../controllers/ledgerController.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';
import { requirePermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../constants/roles.js';

const router = Router();

router.use(verifyAuth);
router.use(resolveSellerContext);

// Party Ledger Summary List & Detailed Party Ledger Statement
// Owners (DISTRIBUTOR, DEALER, MANUFACTURER, COMPANY_ADMIN, SUPER_ADMIN) have full access within their tenant;
// STAFF requires explicit 'accounting:view' (or 'accounting:*' / '*:*') permission.
router.get('/', requirePermission(PERMISSIONS.ACCOUNTING_VIEW), getLedgerList);
router.get('/:partyId', requirePermission(PERMISSIONS.ACCOUNTING_VIEW), getPartyLedger);

export default router;
