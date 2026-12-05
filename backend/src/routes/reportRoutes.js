import { Router } from 'express';
import { getDashboardSummary, getGSTSummary } from '../controllers/reportController.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';

const router = Router();

router.use(verifyAuth);
router.use(resolveSellerContext);

router.get('/dashboard', getDashboardSummary);
router.get('/gst-summary', getGSTSummary);

export default router;
