import mongoose from 'mongoose';

const inventoryBatchSchema = new mongoose.Schema(
  {
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      required: true,
      index: true
    },
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
      index: true
    },
    packSize: {
      type: String,
      required: true
    },
    shadeCode: {
      type: String,
      default: '',
      trim: true
    },
    shadeName: {
      type: String,
      default: '',
      trim: true
    },
    batchNumber: {
      type: String,
      required: [true, 'Batch number is required'],
      trim: true,
      uppercase: true
    },
    mfgDate: {
      type: Date,
      default: Date.now
    },
    expDate: {
      type: Date
    },
    quantity: {
      type: Number,
      required: true,
      min: 0,
      default: 0
    },
    availableQuantity: {
      type: Number,
      required: true,
      min: 0,
      default: 0
    },
    damagedQuantity: {
      type: Number,
      min: 0,
      default: 0
    },
    location: {
      type: String,
      default: 'Main Warehouse',
      trim: true
    },
    godownId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Godown',
      default: null,
      index: true
    },
    unitCost: {
      type: Number,
      default: 0,
      min: 0
    },
    costPrice: {
      type: Number,
      default: 0,
      min: 0
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'DEPLETED', 'EXPIRED'],
      default: 'ACTIVE'
    }
  },
  {
    timestamps: true
  }
);

inventoryBatchSchema.index({ sellerId: 1, productId: 1, packSize: 1 });
inventoryBatchSchema.index({ sellerId: 1, batchNumber: 1 });

export const InventoryBatch = mongoose.model('InventoryBatch', inventoryBatchSchema);
