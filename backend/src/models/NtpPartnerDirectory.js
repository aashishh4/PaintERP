import mongoose from 'mongoose';

const ntpPartnerDirectorySchema = new mongoose.Schema(
  {
    firebaseProjectId: {
      type: String,
      required: true,
      trim: true,
      default: 'nature-tree'
    },
    firebaseUid: {
      type: String,
      required: [true, 'Firebase UID is required'],
      trim: true
    },
    ntpEmail: {
      type: String,
      required: [true, 'NTP email is required'],
      trim: true,
      lowercase: true,
      index: true
    },
    name: {
      type: String,
      trim: true,
      default: ''
    },
    companyName: {
      type: String,
      trim: true,
      default: ''
    },
    mobile: {
      type: String,
      trim: true,
      default: ''
    },
    ntpRole: {
      type: String,
      enum: ['DEALER', 'DISTRIBUTOR'],
      required: true,
      index: true
    },
    district: {
      type: String,
      trim: true,
      default: '',
      index: true
    },
    state: {
      type: String,
      trim: true,
      default: '',
      index: true
    },
    address: {
      type: String,
      trim: true,
      default: ''
    },
    gstin: {
      type: String,
      trim: true,
      uppercase: true,
      default: ''
    },
    ntpApprovalStatus: {
      type: String,
      enum: ['APPROVED', 'PENDING', 'REJECTED', 'BLOCKED', 'DEACTIVATED'],
      default: 'PENDING',
      index: true
    },
    isApproved: {
      type: Boolean,
      default: false
    },
    isActive: {
      type: Boolean,
      default: true
    },
    firebaseDisabled: {
      type: Boolean,
      default: false
    },
    firebaseProviders: {
      type: [String],
      default: []
    },
    hasGoogleProvider: {
      type: Boolean,
      default: false
    },
    ntpCreatedAt: {
      type: Date,
      default: null
    },
    paintErpUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true
    },
    paintErpSellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      default: null,
      index: true
    },
    loginStatus: {
      type: String,
      enum: ['NOT_LOGGED_IN', 'LOGGED_IN'],
      default: 'NOT_LOGGED_IN',
      index: true
    },
    lastLoginAt: {
      type: Date,
      default: null
    },
    firstSeenAt: {
      type: Date,
      default: Date.now
    },
    lastSyncedAt: {
      type: Date,
      default: Date.now
    },
    syncStatus: {
      type: String,
      enum: ['SYNCED', 'MISSING_IN_NTP', 'ERROR'],
      default: 'SYNCED'
    }
  },
  {
    timestamps: true
  }
);

ntpPartnerDirectorySchema.index(
  { firebaseProjectId: 1, firebaseUid: 1 },
  { unique: true }
);
ntpPartnerDirectorySchema.index({ ntpRole: 1, ntpApprovalStatus: 1, loginStatus: 1 });
ntpPartnerDirectorySchema.index({ district: 1, state: 1 });

export const NtpPartnerDirectory = mongoose.model(
  'NtpPartnerDirectory',
  ntpPartnerDirectorySchema
);
