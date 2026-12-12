import mongoose from 'mongoose';

const gspProviderConfigSchema = new mongoose.Schema(
  {
    providerCode: {
      type: String,
      enum: ['MOCK', 'SANDBOX', 'WHITEBOOKS', 'MASTERGST', 'CLEARTAX', 'CYGNET'],
      required: true,
      unique: true,
      uppercase: true,
      trim: true
    },
    displayName: {
      type: String,
      required: true,
      trim: true
    },
    environment: {
      type: String,
      enum: ['MOCK', 'SANDBOX', 'PRODUCTION'],
      default: 'MOCK'
    },
    baseUrl: {
      type: String,
      trim: true,
      default: ''
    },
    // References only — actual secrets MUST live in backend/.env or Secret Manager, never in DB
    apiKeyEnvVar: {
      type: String,
      trim: true,
      default: ''
    },
    apiSecretEnvVar: {
      type: String,
      trim: true,
      default: ''
    },
    isActive: {
      type: Boolean,
      default: false
    },
    isEnabledForFiling: {
      type: Boolean,
      default: false
    },
    isEnabledForChallan: {
      type: Boolean,
      default: false
    },
    supportedFeatures: {
      gstr1: { type: Boolean, default: true },
      gstr3b: { type: Boolean, default: true },
      gstr2b: { type: Boolean, default: false },
      challan: { type: Boolean, default: true },
      ewayBill: { type: Boolean, default: true },
      evcFiling: { type: Boolean, default: true },
      dscFiling: { type: Boolean, default: false }
    },
    healthStatus: {
      type: String,
      enum: ['UNKNOWN', 'HEALTHY', 'DEGRADED', 'DOWN'],
      default: 'UNKNOWN'
    },
    lastHealthCheckAt: {
      type: Date,
      default: null
    },
    lastError: {
      type: String,
      default: ''
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },
  {
    timestamps: true
  }
);

export const GSPProviderConfig = mongoose.model('GSPProviderConfig', gspProviderConfigSchema);
