import { Router } from 'express';
import {
  getGstr1Data,
  exportGstr1Json,
  getGstr3bData,
  generateEwayBillJson
} from '../controllers/gstComplianceController.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';

const router = Router();

router.use(verifyAuth);
router.use(resolveSellerContext);

router.get('/gstr-1', getGstr1Data);
router.get('/gstr-1/export-json', exportGstr1Json);
router.get('/gstr-3b', getGstr3bData);
router.post('/eway-bill/json', generateEwayBillJson);

export default router;
