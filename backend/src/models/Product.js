import mongoose from 'mongoose';
import { PAINT_CATEGORIES, BASE_TYPES, FINISH_TYPES } from '../constants/paintConstants.js';

const packSizeSchema = new mongoose.Schema(
  {
    size: {
      type: String,
      required: true
    },
    unit: {
      type: String,
      enum: ['L', 'ml', 'kg', 'g', 'can', 'bucket', 'drum', 'bag', 'pcs'],
      default: 'L'
    },
    mrp: {
      type: Number,
      required: true,
      min: 0
    },
    distributorPrice: {
      type: Number,
      default: 0,
      min: 0
    },
    dealerPrice: {
      type: Number,
      default: 0,
      min: 0
    },
    retailPrice: {
      type: Number,
      required: true,
      min: 0
    },
    barcode: {
      type: String,
      trim: true
    }
  },
  { _id: true }
);

const shadeSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      trim: true
    },
    name: {
      type: String,
      required: true,
      trim: true
    },
    hex: {
      type: String,
      default: '#ffffff'
    }
  },
  { _id: true }
);

const productSchema = new mongoose.Schema(
  {
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      required: true,
      index: true
    },
    name: {
      type: String,
      required: [true, 'Product name is required'],
      trim: true
    },
    brand: {
      type: String,
      default: 'PaintERP Brand',
      trim: true
    },
    category: {
      type: String,
      enum: Object.values(PAINT_CATEGORIES),
      default: PAINT_CATEGORIES.INTERIOR_EMULSION
    },
    baseType: {
      type: String,
      enum: Object.values(BASE_TYPES),
      default: BASE_TYPES.READY_MIX
    },
    finish: {
      type: String,
      enum: Object.values(FINISH_TYPES),
      default: FINISH_TYPES.MATT
    },
    hsnCode: {
      type: String,
      default: '3209',
      trim: true
    },
    gstRate: {
      type: Number,
      default: 18,
      enum: [0, 5, 12, 18, 28]
    },
    packSizes: [packSizeSchema],
    shades: [shadeSchema],
    description: {
      type: String,
      trim: true
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE'],
      default: 'ACTIVE'
    }
  },
  {
    timestamps: true
  }
);

productSchema.index({ sellerId: 1, name: 1 });
productSchema.index({ sellerId: 1, category: 1 });

export const Product = mongoose.model('Product', productSchema);
