import mongoose from 'mongoose';

export const EXTERNAL_SOURCE_SYSTEMS = ['MALL_APP'];
export const EXTERNAL_SELLER_ENTITY_TYPES = ['COMPANY', 'DEALER', 'DISTRIBUTOR'];

/**
 * Verified mapping between external Mall Ordering App partner IDs and internal PaintERP Seller IDs.
 * - Strictly restricted to COMPANY (Seller.sellerType === 'MANUFACTURER') and DEALER (Seller.sellerType === 'DEALER')
 *   for COMPANY_TO_DEALER direct sales.
 * - Never trust internal PaintERP sellerId from webhook payloads; resolve exclusively via this collection.
 */
const externalSellerMappingSchema = new mongoose.Schema(
  {
    sourceSystem: {
      type: String,
      enum: EXTERNAL_SOURCE_SYSTEMS,
      default: 'MALL_APP',
      required: true,
      index: true
    },
    externalEntityType: {
      type: String,
      enum: EXTERNAL_SELLER_ENTITY_TYPES,
      required: true,
      index: true
    },
    externalId: {
      type: String,
      required: [true, 'External partner ID is required'],
      trim: true
    },
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      required: [true, 'Internal PaintERP Seller ID is required'],
      index: true
    },
    externalName: {
      type: String,
      default: '',
      trim: true
    },
    externalGstin: {
      type: String,
      default: '',
      trim: true,
      uppercase: true
    },
    // Company (MANUFACTURER) settlement configuration (ignored for DEALER mappings)
    settlementBankAccountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BankAccount',
      default: null
    },
    paymentClearingLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AccountLedger',
      default: null
    },
    gatewayChargesLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AccountLedger',
      default: null
    },
    customerAdvancesLedgerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AccountLedger',
      default: null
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
    },
    notes: {
      type: String,
      default: '',
      trim: true
    }
  },
  {
    timestamps: true
  }
);

externalSellerMappingSchema.index(
  { sourceSystem: 1, externalEntityType: 1, externalId: 1 },
  { unique: true }
);
externalSellerMappingSchema.index(
  { sourceSystem: 1, externalEntityType: 1, sellerId: 1 },
  { unique: true }
);

export const ExternalSellerMapping = mongoose.model(
  'ExternalSellerMapping',
  externalSellerMappingSchema
);
