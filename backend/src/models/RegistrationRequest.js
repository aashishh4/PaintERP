import mongoose from 'mongoose';

const documentSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['GST_CERTIFICATE', 'GUMASTA_CERTIFICATE'],
      required: true,
    },
    storageName: { type: String, required: true },
    originalName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    sha256: { type: String, required: true },
    verificationStatus: {
      type: String,
      enum: ['PENDING', 'VERIFIED', 'REJECTED'],
      default: 'PENDING',
    },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const historySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ['PENDING', 'ACTIVE', 'REJECTED', 'DEACTIVATED', 'BLOCKED'],
      required: true,
    },
    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reason: { type: String, default: '' },
    changedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const registrationRequestSchema = new mongoose.Schema(
  {
    reference: { type: String, required: true, unique: true, index: true },
    sellerType: { type: String, enum: ['DISTRIBUTOR', 'DEALER'], required: true },
    ownerName: { type: String, required: true, trim: true },
    mobile: { type: String, required: true, trim: true, index: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    businessName: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    state: { type: String, required: true, trim: true },
    pincode: { type: String, required: true, trim: true },
    gstRegistered: { type: Boolean, default: false },
    gstin: { type: String, default: '', uppercase: true, trim: true },
    verificationMethod: {
      type: String,
      enum: ['GST_CERTIFICATE', 'GUMASTA_CERTIFICATE', 'MANUAL_REVIEW'],
      required: true,
    },
    status: {
      type: String,
      enum: ['PENDING', 'ACTIVE', 'REJECTED', 'DEACTIVATED', 'BLOCKED'],
      default: 'PENDING',
      index: true,
    },
    declarationAccepted: { type: Boolean, required: true },
    documents: { type: [documentSchema], default: [] },
    history: { type: [historySchema], default: [] },
    rejectionReason: { type: String, default: '' },
    createdUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    createdSellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Seller', default: null },
    assignedDistributorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Seller', default: null },
    temporaryPassword: { type: String, default: '', select: false },
    temporaryPasswordExpiry: { type: Date, default: null },
    temporaryPasswordGeneratedAt: { type: Date, default: null },
    temporaryPasswordGeneratedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    passwordSetupStatus: {
      type: String,
      enum: ['PENDING', 'COMPLETED'],
      default: 'PENDING',
    },
    approvedAt: { type: Date, default: null },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    submittedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

registrationRequestSchema.index(
  { email: 1 },
  { unique: true, partialFilterExpression: { status: 'PENDING' } },
);

export const RegistrationRequest =
  mongoose.models.RegistrationRequest ||
  mongoose.model('RegistrationRequest', registrationRequestSchema);
