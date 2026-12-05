import { Router } from 'express';
import {
  getLeads,
  createLead,
  updateLeadStage,
  addFollowUp,
  saveSiteVisitReport,
  convertLeadToCustomer,
  getSalesPipelineMetrics
} from '../controllers/crmController.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';

const router = Router();

router.use(verifyAuth);
router.use(resolveSellerContext);

router.get('/leads', getLeads);
router.post('/leads', createLead);
router.get('/metrics', getSalesPipelineMetrics);
router.patch('/leads/:id/stage', updateLeadStage);
router.post('/leads/:id/follow-ups', addFollowUp);
router.post('/leads/:id/site-visit', saveSiteVisitReport);
router.post('/leads/:id/convert', convertLeadToCustomer);

export default router;
