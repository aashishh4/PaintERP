import { Router } from 'express';
import {
  getEmployees,
  createEmployee,
  getAttendance,
  recordAttendance,
  getPayrollEntries,
  generateMonthlyPayroll,
  disbursePayroll
} from '../controllers/payrollController.js';
import { verifyAuth } from '../middleware/authMiddleware.js';
import { resolveSellerContext } from '../middleware/sellerContext.js';
import { requireCompanyAdmin, requirePermission } from '../middleware/rbacMiddleware.js';
import { PERMISSIONS } from '../constants/roles.js';

const router = Router();

router.use(verifyAuth);
router.use(resolveSellerContext);
router.use(requireCompanyAdmin);

// Employee Directory
router.get('/employees', getEmployees);
router.post('/employees', requirePermission(PERMISSIONS.HR_MANAGE), createEmployee);

// Attendance
router.get('/attendance', getAttendance);
router.post('/attendance', requirePermission(PERMISSIONS.HR_MANAGE), recordAttendance);

// Payroll
router.get('/entries', getPayrollEntries);
router.post('/generate', requirePermission(PERMISSIONS.HR_MANAGE), generateMonthlyPayroll);
router.post('/entries/:id/disburse', requirePermission(PERMISSIONS.PAYMENT_RECORD), disbursePayroll);

export default router;
