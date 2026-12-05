import mongoose from 'mongoose';
import { EXTERNAL_SOURCE_SYSTEMS } from './ExternalSellerMapping.js';

export const MALL_EVENT_TYPES = [
  'ORDER_ACCEPTED',
  'PAYMENT_CAPTURED',
  'ORDER_DISPATCHED',
  'GOODS_RECEIVED',
  'SETTLEMENT_COMPLETED',
  'ORDER_CANCELLED',
  'PAYMENT_REFUNDED'
];

export const INTEGRATION_EVENT_STATUSES = [
  'RECEIVED',
  'NEEDS_MAPPING',
  'PENDING_PREREQUISITE',
  'VALIDATED',
  'PROCESSING',
  'PROCESSED',
  'FAILED',
  'DEAD_LETTER'
];

/**
 * Immutable Webhook Event Inbox & Idempotency Store.
 * Enforces unique (sourceSystem, eventId) so replayed or retried webhooks are never processed twice.
 */
const integrationEventLogSchema = new mongoose.Schema(
  {
    sourceSystem: {
      type: String,
      enum: EXTERNAL_SOURCE_SYSTEMS,
      default: 'MALL_APP',
      required: true,
      index: true
    },
    eventId: {
      type: String,
      required: [true, 'Unique webhook eventId is required'],
      trim: true
    },
    eventType: {
      type: String,
      enum: MALL_EVENT_TYPES,
      required: true,
      index: true
    },
    channel: {
      type: String,
      enum: ['COMPANY_TO_DEALER'],
      default: 'COMPANY_TO_DEALER',
      required: true
    },
    externalOrderId: {
      type: String,
      default: '',
      trim: true,
      index: true
    },
    keyId: {
      type: String,
      default: '',
      trim: true
    },
    signatureHash: {
      type: String,
      default: '',
      trim: true
    },
    eventTimestamp: {
      type: Date,
      required: true
    },
    sourceIp: {
      type: String,
      default: ''
    },
    // Resolved exclusively from verified ExternalSellerMapping (never trusted from payload)
    companySellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      default: null,
      index: true
    },
    dealerSellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      default: null,
      index: true
    },
    payload: {
      type: mongoose.Schema.Types.Mixed,
      required: true
    },
    status: {
      type: String,
      enum: INTEGRATION_EVENT_STATUSES,
      default: 'RECEIVED',
      index: true
    },
    processingMessage: {
      type: String,
      default: ''
    },
    missingMappings: {
      type: [String],
      default: []
    },
    attemptCount: {
      type: Number,
      default: 1,
      min: 1
    },
    duplicateCount: {
      type: Number,
      default: 0,
      min: 0
    },
    lastDuplicateAt: {
      type: Date,
      default: null
    },
    processedAt: {
      type: Date,
      default: null
    },
    errorStack: {
      type: String,
      default: ''
    }
  },
  {
    timestamps: true
  }
);

integrationEventLogSchema.index({ sourceSystem: 1, eventId: 1 }, { unique: true });
integrationEventLogSchema.index({ sourceSystem: 1, externalOrderId: 1, createdAt: -1 });
integrationEventLogSchema.index({ status: 1, createdAt: -1 });

export const IntegrationEventLog = mongoose.model(
  'IntegrationEventLog',
  integrationEventLogSchema
);
