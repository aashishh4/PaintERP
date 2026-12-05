import mongoose from 'mongoose';

const productionOrderSchema = new mongoose.Schema(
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
    orderNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    bomId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BillOfMaterial',
      required: true,
      index: true
    },
    finishedProductId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
      index: true
    },
    finishedProductName: {
      type: String,
      required: true
    },
    plannedQuantity: {
      type: Number,
      required: true,
      min: 1
    },
    producedQuantity: {
      type: Number,
      default: 0
    },
    sourceGodownId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Godown',
      default: null
    },
    targetGodownId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Godown',
      default: null
    },
    producedBatchNumber: {
      type: String,
      default: ''
    },
    totalCost: {
      type: Number,
      default: 0
    },
    unitCost: {
      type: Number,
      default: 0
    },
    status: {
      type: String,
      enum: ['PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
      default: 'PLANNED',
      index: true
    },
    scheduledDate: {
      type: Date,
      default: Date.now
    },
    completionDate: {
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
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },
  {
    timestamps: true
  }
);

productionOrderSchema.index({ sellerId: 1, orderNumber: 1 }, { unique: true });

export const ProductionOrder = mongoose.model('ProductionOrder', productionOrderSchema);
