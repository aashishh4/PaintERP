import mongoose from 'mongoose';
import { EXTERNAL_SOURCE_SYSTEMS } from './ExternalSellerMapping.js';

export const EXTERNAL_ORDER_STATUSES = [
  'ACCEPTED',
  'PAYMENT_CAPTURED',
  'DISPATCHED',
  'DELIVERED',
  'SETTLED',
  'CANCELLED',
  'REFUNDED',
  'DISCREPANCY_HOLD'
];

export const ROUTING_STATUSES = [
  'WAITING_FOR_DISTRIBUTOR',
  'DISTRIBUTOR_ACCEPTED',
  'DISTRIBUTOR_REJECTED',
  'DISTRIBUTOR_UNABLE_TO_FULFIL',
  'COMPANY_FALLBACK',
  'COMPANY_PROCESSING',
  'INVOICED',
  'COMPLETED',
  'CANCELLED'
];

const externalOrderItemSchema = new mongoose.Schema(
  {
    externalLineId: { type: String, default: '', trim: true },
    externalProductId: { type: String, required: true, trim: true },
    skuCode: { type: String, default: '', trim: true, uppercase: true },
    productName: { type: String, required: true, trim: true },
    packSize: { type: String, required: true, trim: true },
    shadeCode: { type: String, default: '', trim: true },
    shadeName: { type: String, default: '', trim: true },
    hsnCode: { type: String, default: '3209', trim: true },
    companyProductId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      default: null
    },
    dealerProductId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      default: null
    },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    discountPercent: { type: Number, default: 0, min: 0, max: 100 },
    gstRate: { type: Number, default: 18 },
    taxableAmount: { type: Number, default: 0 },
    cgstAmount: { type: Number, default: 0 },
    sgstAmount: { type: Number, default: 0 },
    igstAmount: { type: Number, default: 0 },
    lineTotal: { type: Number, default: 0 }
  },
  { _id: true }
);

/**
 * Integration staging & lifecycle record for COMPANY_TO_DEALER Mall Ordering App orders.
 * Keeps Company (MANUFACTURER) and Dealer (DEALER) ERP documents cleanly linked without
 * leaking cross-tenant references into accounting or inventory tables.
 *
 * Phase 1 defines this foundation schema only; order ingestion & accounting posting happen in Phases 2-4.
 */
const externalOrderSchema = new mongoose.Schema(
  {
    sourceSystem: {
      type: String,
      enum: EXTERNAL_SOURCE_SYSTEMS,
      default: 'MALL_APP',
      required: true,
      index: true
    },
    channel: {
      type: String,
      enum: ['COMPANY_TO_DEALER', 'COMPANY_TO_DISTRIBUTOR', 'DISTRIBUTOR_TO_DEALER'],
      default: 'COMPANY_TO_DEALER',
      required: true
    },
    sourceOrderId: {
      type: String,
      default: '',
      trim: true
    },
    sourceOrderStatus: {
      type: String,
      default: '',
      trim: true
    },
    externalOrderId: {
      type: String,
      required: [true, 'External order ID is required'],
      trim: true
    },
    externalOrderNumber: {
      type: String,
      default: '',
      trim: true
    },
    orderDate: {
      type: Date,
      default: Date.now
    },
    // Dealer & Distributor identity + district routing metadata
    dealerName: { type: String, default: '', trim: true },
    dealerEmail: { type: String, default: '', trim: true, lowercase: true },
    dealerMobile: { type: String, default: '', trim: true },
    dealerExternalUid: { type: String, default: '', trim: true },
    distributorName: { type: String, default: '', trim: true },
    distributorEmail: { type: String, default: '', trim: true, lowercase: true },
    assignedDistributorEmail: { type: String, default: '', trim: true, lowercase: true, index: true },
    district: { type: String, default: '', trim: true, index: true },
    state: { type: String, default: '', trim: true },
    districtKey: { type: String, default: '', trim: true },
    pincode: { type: String, default: '', trim: true },
    fulfilmentOwner: {
      type: String,
      enum: ['DISTRIBUTOR', 'COMPANY'],
      default: 'COMPANY',
      index: true
    },
    routingStatus: {
      type: String,
      enum: ROUTING_STATUSES,
      default: 'COMPANY_PROCESSING',
      index: true
    },
    billingResponsibility: {
      type: String,
      enum: ['DISTRIBUTOR', 'COMPANY', 'UNASSIGNED'],
      default: 'COMPANY'
    },
    distributorDecision: {
      decision: {
        type: String,
        enum: ['PENDING', 'ACCEPTED', 'REJECTED', 'UNABLE_TO_FULFIL'],
        default: 'PENDING'
      },
      decidedAt: { type: Date, default: null },
      decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      reason: { type: String, default: '', trim: true }
    },
    companyFallback: {
      isFallback: { type: Boolean, default: false },
      triggeredAt: { type: Date, default: null },
      triggeredByEmail: { type: String, default: '', trim: true, lowercase: true },
      reason: { type: String, default: '', trim: true },
      previousDistributorEmail: { type: String, default: '', trim: true, lowercase: true }
    },
    invoiceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Invoice',
      default: null
    },
    invoiceNumber: {
      type: String,
      default: '',
      trim: true
    },
    syncStatus: {
      type: String,
      enum: ['SYNCED', 'PARTIAL', 'ERROR'],
      default: 'SYNCED'
    },
    syncedAt: {
      type: Date,
      default: Date.now
    },
    // Resolved strictly from verified ExternalSellerMapping
    companySellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      required: true,
      index: true
    },
    dealerSellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      default: null,
      index: true
    },
    distributorSellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      default: null,
      index: true
    },
    // Tenant-local counterparty records
    companyPartyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Party',
      default: null
    },
    dealerSupplierPartyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Party',
      default: null
    },
    items: [externalOrderItemSchema],
    totals: {
      currency: { type: String, default: 'INR' },
      taxableTotal: { type: Number, default: 0 },
      cgstTotal: { type: Number, default: 0 },
      sgstTotal: { type: Number, default: 0 },
      igstTotal: { type: Number, default: 0 },
      roundOff: { type: Number, default: 0 },
      grandTotal: { type: Number, default: 0 }
    },
    gstVerification: {
      isMatched: { type: Boolean, default: false },
      computedGrandTotal: { type: Number, default: 0 },
      variance: { type: Number, default: 0 },
      notes: { type: String, default: '' }
    },
    payment: {
      paymentStatus: {
        type: String,
        enum: ['PENDING', 'CAPTURED', 'FAILED', 'REFUNDED'],
        default: 'PENDING'
      },
      currency: { type: String, default: 'INR', uppercase: true, trim: true },
      paymentMode: { type: String, default: '' },
      gatewayProvider: { type: String, default: '' },
      gatewayOrderId: { type: String, default: '', trim: true },
      gatewayPaymentId: { type: String, default: undefined, trim: true },
      buyerPaymentRef: { type: String, default: '', trim: true },
      capturedAmount: { type: Number, default: 0 },
      capturedAt: { type: Date, default: null },
      clearingVoucherId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Voucher',
        default: null
      },
      clearingVoucherNumber: { type: String, default: '', trim: true },
      paymentCapturedEventId: { type: String, default: '', trim: true },
      dealerPaymentId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Payment',
        default: null
      }
    },
    settlement: {
      settlementStatus: {
        type: String,
        enum: ['UNSETTLED', 'PENDING_SETTLEMENT', 'SETTLED', 'FAILED'],
        default: 'UNSETTLED'
      },
      gatewaySettlementId: { type: String, default: '', trim: true },
      bankUtr: { type: String, default: undefined, trim: true },
      companyBankAccountId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'BankAccount',
        default: null
      },
      grossAmount: { type: Number, default: 0 },
      gatewayFee: { type: Number, default: 0 },
      gatewayGst: { type: Number, default: 0 },
      netSettledAmount: { type: Number, default: 0 },
      settledAt: { type: Date, default: null },
      settlementVoucherId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Voucher',
        default: null
      }
    },
    dispatch: {
      dispatchedAt: { type: Date, default: null },
      dispatchedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      dispatchedEventId: { type: String, default: '', trim: true },
      companyInvoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', default: null },
      companyInvoiceNumber: { type: String, default: '' },
      invoiceGrandTotal: { type: Number, default: 0 },
      advanceAdjustedAmount: { type: Number, default: 0 },
      isInterState: { type: Boolean, default: false },
      batches: { type: [mongoose.Schema.Types.Mixed], default: [] }
    },
    grn: {
      receivedAt: { type: Date, default: null },
      receivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      grnEventId: { type: String, default: '', trim: true },
      dealerPurchaseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Purchase', default: null },
      dealerPurchaseNumber: { type: String, default: '' },
      totalDispatchedQty: { type: Number, default: 0 },
      totalReceivedQty: { type: Number, default: 0 },
      totalSellableQty: { type: Number, default: 0 },
      totalDamagedQty: { type: Number, default: 0 },
      hasDiscrepancy: { type: Boolean, default: false },
      items: { type: [mongoose.Schema.Types.Mixed], default: [] },
      discrepancyNotes: { type: String, default: '' }
    },
    salesOrderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SalesOrder',
      default: null
    },
    purchaseOrderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PurchaseOrder',
      default: null
    },
    cancellation: {
      cancelledAt: { type: Date, default: null },
      cancellationReason: { type: String, default: '', trim: true },
      cancelledByEventId: { type: String, default: '', trim: true },
      refundStatus: {
        type: String,
        enum: ['NONE', 'PENDING_REFUND', 'REFUNDED'],
        default: 'NONE'
      },
      refundId: { type: String, default: '', trim: true },
      refundedAmount: { type: Number, default: 0 },
      refundedAt: { type: Date, default: null },
      refundVoucherId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Voucher',
        default: null
      },
      refundEventId: { type: String, default: '', trim: true }
    },
    status: {
      type: String,
      enum: EXTERNAL_ORDER_STATUSES,
      default: 'ACCEPTED',
      index: true
    },
    lastEventId: { type: String, default: '' },
    lastEventAt: { type: Date, default: null }
  },
  {
    timestamps: true
  }
);

externalOrderSchema.index({ sourceSystem: 1, externalOrderId: 1 }, { unique: true });
externalOrderSchema.index({ companySellerId: 1, status: 1, createdAt: -1 });
externalOrderSchema.index({ dealerSellerId: 1, status: 1, createdAt: -1 });
externalOrderSchema.index({ distributorSellerId: 1, status: 1, createdAt: -1 });
externalOrderSchema.index({ companySellerId: 1, district: 1, routingStatus: 1, createdAt: -1 });
externalOrderSchema.index({ distributorSellerId: 1, routingStatus: 1, createdAt: -1 });
externalOrderSchema.index(
  { companySellerId: 1, 'payment.gatewayPaymentId': 1 },
  {
    unique: true,
    partialFilterExpression: { 'payment.gatewayPaymentId': { $type: 'string' } }
  }
);
externalOrderSchema.index(
  { companySellerId: 1, 'settlement.bankUtr': 1 },
  {
    unique: true,
    partialFilterExpression: { 'settlement.bankUtr': { $type: 'string' } }
  }
);

export const ExternalOrder = mongoose.model('ExternalOrder', externalOrderSchema);
