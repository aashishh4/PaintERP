import mongoose from 'mongoose';

const rawMaterialItemSchema = new mongoose.Schema({
  productId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product',
    required: true
  },
  productName: {
    type: String,
    required: true
  },
  quantity: {
    type: Number,
    required: true,
    min: 0.001
  },
  unit: {
    type: String,
    default: 'KGS'
  },
  unitCost: {
    type: Number,
    required: true,
    min: 0
  },
  wastagePercentage: {
    type: Number,
    default: 0
  },
  totalCost: {
    type: Number,
    required: true
  }
});

const additionalExpenseSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true
  },
  cost: {
    type: Number,
    required: true,
    min: 0
  }
});

const billOfMaterialSchema = new mongoose.Schema(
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
    name: {
      type: String,
      required: true,
      trim: true
    },
    bomCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    finishedProductId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
      index: true
    },
    outputQuantity: {
      type: Number,
      required: true,
      min: 1
    },
    outputUnit: {
      type: String,
      default: 'LTR'
    },
    rawMaterials: [rawMaterialItemSchema],
    additionalExpenses: [additionalExpenseSchema],
    totalRawMaterialCost: {
      type: Number,
      required: true,
      default: 0
    },
    totalAdditionalCost: {
      type: Number,
      default: 0
    },
    totalBomCost: {
      type: Number,
      required: true,
      default: 0
    },
    costPerUnit: {
      type: Number,
      required: true,
      default: 0
    },
    remarks: {
      type: String,
      default: ''
    },
    isActive: {
      type: Boolean,
      default: true
    }
  },
  {
    timestamps: true
  }
);

billOfMaterialSchema.index({ sellerId: 1, bomCode: 1 }, { unique: true });

export const BillOfMaterial = mongoose.model('BillOfMaterial', billOfMaterialSchema);
