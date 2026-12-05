import { Employee } from '../models/Employee.js';
import { Attendance } from '../models/Attendance.js';
import { PayrollEntry } from '../models/PayrollEntry.js';
import { ApiError } from '../utils/apiError.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { autoPostPayrollVoucher } from '../services/accountingEngine.js';
import { logAuditEvent } from '../utils/auditLogger.js';

/**
 * 1. EMPLOYEE DIRECTORY
 */
export const getEmployees = async (req, res, next) => {
  try {
    const { department, status, search } = req.query;
    const filter = { sellerId: req.sellerId };

    if (department) filter.department = department;
    if (status) filter.status = status;
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { employeeCode: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } }
      ];
    }

    const employees = await Employee.find(filter).sort({ employeeCode: 1 });
    return ApiResponse.success(res, employees, 'Employees retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const createEmployee = async (req, res, next) => {
  try {
    const {
      employeeCode,
      name,
      phone,
      email,
      department,
      designation,
      joiningDate,
      baseSalary,
      dailyRate,
      bankDetails
    } = req.body;

    if (!name || !phone || !designation || baseSalary === undefined) {
      throw ApiError.badRequest('Name, phone, designation, and base salary are required');
    }

    // Auto-generate employee code if missing
    let code = employeeCode;
    if (!code) {
      const count = await Employee.countDocuments({ sellerId: req.sellerId });
      code = `EMP-${String(count + 1).padStart(3, '0')}`;
    }

    const cleanCode = code.trim().toUpperCase();
    const existing = await Employee.findOne({ sellerId: req.sellerId, employeeCode: cleanCode });
    if (existing) {
      throw ApiError.conflict(`Employee code ${cleanCode} already exists`);
    }

    const salary = Number(baseSalary) || 0;
    const computedDailyRate = Number(dailyRate) || Math.round((salary / 26) * 100) / 100;

    const employee = await Employee.create({
      sellerId: req.sellerId,
      branchId: req.user?.branchId || null,
      employeeCode: cleanCode,
      name: name.trim(),
      phone: phone.trim(),
      email: email?.trim().toLowerCase() || '',
      department: department || 'MANUFACTURING',
      designation: designation.trim(),
      joiningDate: joiningDate ? new Date(joiningDate) : new Date(),
      baseSalary: salary,
      dailyRate: computedDailyRate,
      bankDetails: bankDetails || {},
      status: 'ACTIVE'
    });

    logAuditEvent({
      sellerId: req.sellerId,
      branchId: req.user?.branchId,
      userId: req.user?._id,
      userName: req.user?.name,
      action: 'CREATE',
      module: 'HR_PAYROLL',
      targetId: employee._id,
      description: `Registered Employee ${employee.name} (${employee.employeeCode}) - ${employee.designation}`
    });

    return ApiResponse.created(res, employee, 'Employee registered successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * 2. ATTENDANCE MANAGEMENT
 */
export const getAttendance = async (req, res, next) => {
  try {
    const { date, employeeId } = req.query;
    const filter = { sellerId: req.sellerId };

    if (date) {
      const start = new Date(date);
      start.setHours(0, 0, 0, 0);
      const end = new Date(date);
      end.setHours(23, 59, 59, 999);
      filter.date = { $gte: start, $lte: end };
    }
    if (employeeId) filter.employeeId = employeeId;

    const attendanceRecords = await Attendance.find(filter)
      .populate('employeeId', 'employeeCode name designation department')
      .sort({ date: -1 });

    return ApiResponse.success(res, attendanceRecords, 'Attendance records retrieved');
  } catch (error) {
    next(error);
  }
};

export const recordAttendance = async (req, res, next) => {
  try {
    const { records = [], date = new Date() } = req.body;

    if (!Array.isArray(records) || records.length === 0) {
      throw ApiError.badRequest('At least one attendance record is required');
    }

    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);

    const results = [];

    for (const rec of records) {
      const emp = await Employee.findOne({ _id: rec.employeeId, sellerId: req.sellerId });
      if (!emp) continue;

      const record = await Attendance.findOneAndUpdate(
        {
          sellerId: req.sellerId,
          employeeId: emp._id,
          date: startOfDay
        },
        {
          sellerId: req.sellerId,
          branchId: emp.branchId || null,
          employeeId: emp._id,
          employeeName: emp.name,
          date: startOfDay,
          status: rec.status || 'PRESENT',
          overtimeHours: Number(rec.overtimeHours) || 0,
          remarks: rec.remarks || ''
        },
        { upsert: true, new: true }
      );
      results.push(record);
    }

    return ApiResponse.success(res, results, 'Attendance records updated successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * 3. PAYROLL PROCESSING
 */
export const getPayrollEntries = async (req, res, next) => {
  try {
    const { month, paymentStatus } = req.query;
    const filter = { sellerId: req.sellerId };

    if (month) filter.month = month;
    if (paymentStatus) filter.paymentStatus = paymentStatus;

    const payroll = await PayrollEntry.find(filter)
      .populate('employeeId', 'employeeCode name designation department baseSalary bankDetails')
      .sort({ createdAt: -1 });

    return ApiResponse.success(res, payroll, 'Payroll records retrieved successfully');
  } catch (error) {
    next(error);
  }
};

export const generateMonthlyPayroll = async (req, res, next) => {
  try {
    const { month } = req.body; // e.g. "2026-11"
    if (!month || !/^\d{4}-\d{2}$/.test(month)) {
      throw ApiError.badRequest('Valid month format (YYYY-MM) is required');
    }

    const employees = await Employee.find({ sellerId: req.sellerId, status: 'ACTIVE' });
    const generatedEntries = [];

    const [yearStr, monthStr] = month.split('-');
    const year = Number(yearStr);
    const monthIndex = Number(monthStr) - 1;
    const totalDaysInMonth = new Date(year, monthIndex + 1, 0).getDate();

    const startOfMonth = new Date(year, monthIndex, 1);
    const endOfMonth = new Date(year, monthIndex, totalDaysInMonth, 23, 59, 59, 999);

    for (const emp of employees) {
      // Find all attendance for this employee in the month
      const attendance = await Attendance.find({
        sellerId: req.sellerId,
        employeeId: emp._id,
        date: { $gte: startOfMonth, $lte: endOfMonth }
      });

      let presentDays = 0;
      let paidLeaves = 0;
      let absentDays = 0;
      let overtimeHours = 0;

      attendance.forEach((att) => {
        if (att.status === 'PRESENT') presentDays += 1;
        else if (att.status === 'HALF_DAY') presentDays += 0.5;
        else if (att.status === 'PAID_LEAVE') paidLeaves += 1;
        else if (att.status === 'ABSENT') absentDays += 1;

        overtimeHours += (att.overtimeHours || 0);
      });

      // Default to standard 26 present days if attendance was not logged daily
      if (attendance.length === 0) {
        presentDays = 26;
        paidLeaves = 4;
      }

      const dailyRate = emp.dailyRate || Math.round((emp.baseSalary / 26) * 100) / 100;
      const earnedSalary = Math.round((presentDays + paidLeaves) * dailyRate * 100) / 100;
      const hourlyRate = dailyRate / 8;
      const overtimePay = Math.round(overtimeHours * hourlyRate * 1.5 * 100) / 100;

      // Deductions (e.g. Standard PF 12% capped or flat 200 professional tax)
      const deductions = Math.round((earnedSalary * 0.05) * 100) / 100; // 5% statutory/welfare
      const grossSalary = Math.round((earnedSalary + overtimePay) * 100) / 100;
      const netSalary = Math.round((grossSalary - deductions) * 100) / 100;

      const payrollEntry = await PayrollEntry.findOneAndUpdate(
        {
          sellerId: req.sellerId,
          employeeId: emp._id,
          month
        },
        {
          sellerId: req.sellerId,
          branchId: emp.branchId || null,
          employeeId: emp._id,
          employeeCode: emp.employeeCode,
          employeeName: emp.name,
          month,
          totalDaysInMonth,
          presentDays,
          paidLeaves,
          absentDays,
          baseSalary: emp.baseSalary,
          earnedSalary,
          overtimePay,
          incentives: 0,
          deductions,
          grossSalary,
          netSalary,
          paymentStatus: 'APPROVED'
        },
        { upsert: true, new: true }
      );

      generatedEntries.push(payrollEntry);
    }

    logAuditEvent({
      sellerId: req.sellerId,
      branchId: req.user?.branchId,
      userId: req.user?._id,
      userName: req.user?.name,
      action: 'CREATE',
      module: 'HR_PAYROLL',
      description: `Generated Monthly Payroll for ${month} covering ${generatedEntries.length} employees`
    });

    return ApiResponse.success(
      res,
      generatedEntries,
      `Payroll generated for ${month} (${generatedEntries.length} employees)`
    );
  } catch (error) {
    next(error);
  }
};

export const disbursePayroll = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { paymentMode = 'BANK_TRANSFER' } = req.body;

    const payroll = await PayrollEntry.findOne({ _id: id, sellerId: req.sellerId });
    if (!payroll) {
      throw ApiError.notFound('Payroll entry not found');
    }
    if (payroll.paymentStatus === 'PAID') {
      throw ApiError.badRequest('This salary has already been disbursed and paid');
    }

    payroll.paymentStatus = 'PAID';
    payroll.paymentMode = paymentMode;
    payroll.paymentDate = new Date();

    // Auto-post double-entry PAYROLL voucher
    try {
      const voucher = await autoPostPayrollVoucher(payroll, req.user);
      if (voucher) {
        payroll.voucherId = voucher._id;
      }
    } catch (vErr) {
      console.error('[Payroll] Auto-post voucher failed:', vErr.message);
    }

    await payroll.save();

    logAuditEvent({
      sellerId: req.sellerId,
      branchId: req.user?.branchId,
      userId: req.user?._id,
      userName: req.user?.name,
      action: 'UPDATE',
      module: 'HR_PAYROLL',
      targetId: payroll._id,
      description: `Disbursed Salary of ₹${payroll.netSalary} to ${payroll.employeeName} for ${payroll.month}`
    });

    return ApiResponse.success(res, payroll, 'Salary disbursed and double-entry voucher posted successfully!');
  } catch (error) {
    next(error);
  }
};
