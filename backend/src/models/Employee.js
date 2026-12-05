import mongoose from 'mongoose';

const employeeSchema = new mongoose.Schema(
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
    employeeCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    name: {
      type: String,
      required: true,
      trim: true
    },
    phone: {
      type: String,
      required: true,
      trim: true
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: ''
    },
    department: {
      type: String,
      enum: ['MANUFACTURING', 'SALES', 'LOGISTICS', 'ACCOUNTS', 'WAREHOUSE', 'MANAGEMENT'],
      default: 'MANUFACTURING'
    },
    designation: {
      type: String,
      required: true,
      trim: true
    },
    joiningDate: {
      type: Date,
      default: Date.now
    },
    baseSalary: {
      type: Number,
      required: true,
      min: 0
    },
    dailyRate: {
      type: Number,
      default: 0
    },
    bankDetails: {
      accountNumber: { type: String, default: '' },
      ifsc: { type: String, uppercase: true, default: '' },
      bankName: { type: String, default: '' }
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE', 'TERMINATED'],
      default: 'ACTIVE',
      index: true
    }
  },
  {
    timestamps: true
  }
);

employeeSchema.index({ sellerId: 1, employeeCode: 1 }, { unique: true });

export const Employee = mongoose.model('Employee', employeeSchema);
