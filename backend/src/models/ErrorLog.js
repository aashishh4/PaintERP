import mongoose from 'mongoose';
import crypto from 'crypto';

const SENSITIVE_KEYS = [
  'password',
  'temporarypassword',
  'newpassword',
  'confirmpassword',
  'token',
  'authorization',
  'secret',
  'cookie',
  'refreshtoken',
  'jwt',
  'apikey',
  'privatekey',
  'creditcard',
  'cardnumber',
  'cvv',
  'pin',
  'otp',
];

/**
 * Recursively sanitize sensitive keys from an object
 */
export function sanitizeData(data, depth = 0) {
  if (depth > 5 || !data) return data;
  if (typeof data !== 'object') return data;

  if (Array.isArray(data)) {
    return data.map((item) => sanitizeData(item, depth + 1));
  }

  const clean = {};
  for (const [key, value] of Object.entries(data)) {
    const lowerKey = key.toLowerCase();
    const isSensitive = SENSITIVE_KEYS.some((s) => lowerKey.includes(s));

    if (isSensitive) {
      clean[key] = '[REDACTED]';
    } else if (typeof value === 'object' && value !== null) {
      clean[key] = sanitizeData(value, depth + 1);
    } else {
      clean[key] = value;
    }
  }
  return clean;
}

export function generateErrorId() {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomHex = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `ERR-${dateStr}-${randomHex}`;
}

const errorLogSchema = new mongoose.Schema(
  {
    errorId: {
      type: String,
      required: true,
      unique: true,
      index: true,
      default: generateErrorId,
    },
    timestamp: {
      type: Date,
      default: Date.now,
      index: true,
    },
    source: {
      type: String,
      enum: ['BACKEND', 'WEB_ADMIN', 'MOBILE_APP'],
      required: true,
      index: true,
    },
    module: {
      type: String,
      default: 'GENERAL',
      index: true,
    },
    apiEndpoint: {
      type: String,
      default: '',
    },
    httpMethod: {
      type: String,
      default: '',
    },
    httpStatus: {
      type: Number,
      default: 500,
    },
    message: {
      type: String,
      required: true,
    },
    stackTrace: {
      type: String,
      default: '',
    },
    severity: {
      type: String,
      enum: ['INFO', 'WARNING', 'ERROR', 'CRITICAL'],
      default: 'ERROR',
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      default: null,
      index: true,
    },
    sellerType: {
      type: String,
      enum: ['MANUFACTURER', 'DISTRIBUTOR', 'DEALER', 'SUPER_ADMIN', 'STAFF', 'UNKNOWN'],
      default: 'UNKNOWN',
    },
    deviceInfo: {
      platform: { type: String, default: '' },
      osVersion: { type: String, default: '' },
      appVersion: { type: String, default: '' },
      browser: { type: String, default: '' },
      ip: { type: String, default: '' },
      userAgent: { type: String, default: '' },
    },
    requestData: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    resolutionStatus: {
      type: String,
      enum: ['UNRESOLVED', 'INVESTIGATING', 'RESOLVED', 'IGNORED'],
      default: 'UNRESOLVED',
      index: true,
    },
    adminNotes: {
      type: String,
      default: '',
    },
    resolvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

errorLogSchema.index({ source: 1, severity: 1, resolutionStatus: 1, createdAt: -1 });

export const ErrorLog =
  mongoose.models.ErrorLog || mongoose.model('ErrorLog', errorLogSchema);
