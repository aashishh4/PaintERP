import mongoose from 'mongoose';

export const STOCK_MOVEMENT_TYPES = [
  'PURCHASE_IN',
  'SALE_OUT',
  'SALES_RETURN_IN',
  'PURCHASE_RETURN_OUT',
  'STOCK_ADJUSTMENT_IN',
  'STOCK_ADJUSTMENT_OUT',
  'DAMAGE_IN',
  'DAMAGE_OUT',
  'INVOICE_CANCEL_IN',
  'OTHER_REVERSAL'
];

export const STOCK_REFERENCE_TYPES = [
  'INVOICE',
  'INVOICE_CANCEL',
  'PURCHASE',
  'SALES_RETURN',
  'SALES_RETURN_REVERSAL',
  'PURCHASE_RETURN',
  'PURCHASE_RETURN_REVERSAL',
  'MANUAL_ADJUSTMENT',
  'OPENING_BATCH',
  'OTHER'
];

const stockMovementSchema = new mongoose.Schema(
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
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InventoryBatch',
      required: true,
      index: true
    },
    batchNumber: {
      type: String,
      default: '',
      trim: true,
      uppercase: true
    },
    packSize: {
      type: String,
      default: '',
      trim: true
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
    movementType: {
      type: String,
      enum: STOCK_MOVEMENT_TYPES,
      required: true,
      index: true
    },
    quantity: {
      type: Number,
      required: true,
      min: 0.01
    },
    availableQuantityBefore: {
      type: Number,
      required: true,
      min: 0
    },
    availableQuantityAfter: {
      type: Number,
      required: true,
      min: 0
    },
    damagedQuantityBefore: {
      type: Number,
      default: 0,
      min: 0
    },
    damagedQuantityAfter: {
      type: Number,
      default: 0,
      min: 0
    },
    unitCost: {
      type: Number,
      default: 0,
      min: 0
    },
    referenceType: {
      type: String,
      enum: STOCK_REFERENCE_TYPES,
      required: true,
      index: true
    },
    referenceId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
      index: true
    },
    referenceNumber: {
      type: String,
      default: '',
      trim: true
    },
    idempotencyKey: {
      type: String,
      trim: true,
      default: undefined
    },
    remarks: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    createdAt: {
      type: Date,
      default: Date.now,
      immutable: true,
      index: true
    }
  },
  {
    timestamps: false
  }
);

stockMovementSchema.index({ sellerId: 1, createdAt: -1 });
stockMovementSchema.index({ sellerId: 1, batchId: 1, createdAt: -1 });
stockMovementSchema.index({ sellerId: 1, productId: 1, createdAt: -1 });
stockMovementSchema.index({ sellerId: 1, referenceType: 1, referenceId: 1 });
stockMovementSchema.index(
  { sellerId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } }
  }
);

export const StockMovement = mongoose.model('StockMovement', stockMovementSchema);
