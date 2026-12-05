import mongoose from 'mongoose';

const stockTransferSchema = new mongoose.Schema(
  {
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      required: true,
      index: true
    },
    transferNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    transferDate: {
      type: Date,
      default: Date.now,
      index: true
    },
    sourceGodownId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Godown',
      required: true,
      index: true
    },
    destinationGodownId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Godown',
      required: true,
      index: true
    },
    items: [
      {
        productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
        productName: { type: String, required: true },
        packSize: { type: String, required: true },
        batchNumber: { type: String, required: true },
        quantity: { type: Number, required: true, min: 1 },
        unitCost: { type: Number, required: true }
      }
    ],
    totalQuantity: {
      type: Number,
      required: true
    },
    totalCost: {
      type: Number,
      required: true
    },
    status: {
      type: String,
      enum: ['IN_TRANSIT', 'DISPATCHED', 'RECEIVED', 'CANCELLED'],
      default: 'IN_TRANSIT',
      index: true
    },
    notes: {
      type: String,
      default: ''
    },
    transferredBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    receivedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    receivedDate: {
      type: Date
    }
  },
  {
    timestamps: true
  }
);

stockTransferSchema.index({ sellerId: 1, transferNumber: 1 }, { unique: true });
stockTransferSchema.index({ sellerId: 1, transferDate: -1 });

export const StockTransfer = mongoose.model('StockTransfer', stockTransferSchema);
