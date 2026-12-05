import mongoose from 'mongoose';

const followUpSchema = new mongoose.Schema({
  date: {
    type: Date,
    default: Date.now
  },
  type: {
    type: String,
    enum: ['CALL', 'VISIT', 'WHATSAPP', 'EMAIL'],
    default: 'CALL'
  },
  notes: {
    type: String,
    required: true
  },
  nextFollowUpDate: {
    type: Date
  },
  performedBy: {
    type: String,
    default: 'Sales Executive'
  }
});

const leadSchema = new mongoose.Schema(
  {
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      required: true,
      index: true
    },
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null
    },
    name: {
      type: String,
      required: true,
      trim: true
    },
    businessName: {
      type: String,
      trim: true,
      default: ''
    },
    phone: {
      type: String,
      required: true,
      trim: true,
      index: true
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: ''
    },
    address: {
      street: { type: String, default: '' },
      city: { type: String, default: '' },
      state: { type: String, default: '' },
      pincode: { type: String, default: '' }
    },
    stage: {
      type: String,
      enum: ['NEW', 'CONTACTED', 'SITE_VISIT', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST'],
      default: 'NEW',
      index: true
    },
    estimatedValue: {
      type: Number,
      default: 0
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    siteVisitDetails: {
      siteAddress: { type: String, default: '' },
      carpetAreaSqFt: { type: Number, default: 0 },
      paintTypeNeeded: { type: String, default: 'Interior & Exterior' },
      recommendedShades: [{ type: String }],
      visitNotes: { type: String, default: '' },
      visitedAt: { type: Date, default: null }
    },
    followUps: [followUpSchema],
    convertedPartyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Party',
      default: null
    },
    lostReason: {
      type: String,
      default: ''
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },
  {
    timestamps: true
  }
);

leadSchema.index({ sellerId: 1, stage: 1 });

export const Lead = mongoose.model('Lead', leadSchema);
