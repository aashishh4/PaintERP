import mongoose from 'mongoose';
import { EXTERNAL_SOURCE_SYSTEMS } from './ExternalSellerMapping.js';

/**
 * Per-tenant SKU / Product mapping between Mall Ordering App product identifiers and
 * internal PaintERP tenant-owned Product documents (Company or Dealer).
 */
const externalProductMappingSchema = new mongoose.Schema(
  {
    sourceSystem: {
      type: String,
      enum: EXTERNAL_SOURCE_SYSTEMS,
      default: 'MALL_APP',
      required: true,
      index: true
    },
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      required: [true, 'Internal PaintERP Seller ID is required'],
      index: true
    },
    externalProductId: {
      type: String,
      required: [true, 'External Mall product ID is required'],
      trim: true
    },
    skuCode: {
      type: String,
      default: '',
      trim: true,
      uppercase: true
    },
    externalPackSize: {
      type: String,
      required: [true, 'External pack size is required'],
      trim: true
    },
    externalShadeCode: {
      type: String,
      default: '',
      trim: true
    },
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: [true, 'Internal PaintERP Product ID is required'],
      index: true
    },
    packSize: {
      type: String,
      required: [true, 'Internal pack size is required'],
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
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE'],
      default: 'ACTIVE',
      index: true
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    verifiedAt: {
      type: Date,
      default: Date.now
    }
  },
  {
    timestamps: true
  }
);

externalProductMappingSchema.index(
  {
    sourceSystem: 1,
    sellerId: 1,
    externalProductId: 1,
    externalPackSize: 1,
    externalShadeCode: 1
  },
  { unique: true }
);
externalProductMappingSchema.index({ sourceSystem: 1, sellerId: 1, skuCode: 1 });

export const ExternalProductMapping = mongoose.model(
  'ExternalProductMapping',
  externalProductMappingSchema
);
