import mongoose from 'mongoose';

const payrollEntrySchema = new mongoose.Schema(
  {
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      required: true,
      index: true
    },
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null
    },
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Employee',
      required: true,
      index: true
    },
    employeeCode: {
      type: String,
      required: true
    },
    employeeName: {
      type: String,
      required: true
    },
    month: {
      type: String, // YYYY-MM (e.g. 2026-11)
      required: true,
      index: true
    },
    totalDaysInMonth: {
      type: Number,
      default: 30
    },
    presentDays: {
      type: Number,
      default: 26
    },
    paidLeaves: {
      type: Number,
      default: 4
    },
    absentDays: {
      type: Number,
      default: 0
    },
    baseSalary: {
      type: Number,
      required: true
    },
    earnedSalary: {
      type: Number,
      required: true
    },
    overtimePay: {
      type: Number,
      default: 0
    },
    incentives: {
      type: Number,
      default: 0
    },
    deductions: {
      type: Number,
      default: 0
    },
    grossSalary: {
      type: Number,
      required: true
    },
    netSalary: {
      type: Number,
      required: true
    },
    paymentStatus: {
      type: String,
      enum: ['DRAFT', 'APPROVED', 'PAID'],
      default: 'DRAFT',
      index: true
    },
    paymentMode: {
      type: String,
      enum: ['BANK_TRANSFER', 'CASH', 'CHEQUE', 'UPI'],
      default: 'BANK_TRANSFER'
    },
    paymentDate: {
      type: Date,
      default: null
    },
    voucherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Voucher',
      default: null
    },
    remarks: {
      type: String,
      default: ''
    }
  },
  {
    timestamps: true
  }
);

payrollEntrySchema.index({ sellerId: 1, employeeId: 1, month: 1 }, { unique: true });

export const PayrollEntry = mongoose.model('PayrollEntry', payrollEntrySchema);
