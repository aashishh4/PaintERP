import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { USER_ROLES, ALL_PERMISSIONS } from '../constants/roles.js';
import { ENV } from '../config/env.js';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'User name is required'],
      trim: true
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      index: true
    },
    phone: {
      type: String,
      trim: true,
      index: true
    },
    passwordHash: {
      type: String,
      required: [
        function () {
          return this.authProvider !== 'FIREBASE_MALL';
        },
        'Password is required'
      ],
      default: undefined,
      select: false
    },
    authProvider: {
      type: String,
      enum: ['LOCAL', 'FIREBASE_MALL'],
      default: 'LOCAL',
      index: true
    },
    firebaseUid: {
      type: String,
      trim: true,
      default: undefined
    },
    role: {
      type: String,
      enum: Object.values(USER_ROLES),
      required: [true, 'Role is required']
    },
    sellerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Seller',
      default: null,
      index: true
    },
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
      index: true
    },
    department: {
      type: String,
      trim: true,
      default: ''
    },
    designation: {
      type: String,
      trim: true,
      default: ''
    },
    permissions: [
      {
        type: String,
        trim: true
      }
    ],
    isActive: {
      type: Boolean,
      default: true
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'BLOCKED', 'DEACTIVATED'],
      default: 'ACTIVE'
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    history: [
      {
        action: { type: String, required: true },
        changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        changedByName: { type: String, default: 'System' },
        changedAt: { type: Date, default: Date.now },
        reason: { type: String, default: '' },
        details: { type: mongoose.Schema.Types.Mixed, default: null }
      }
    ],
    mustChangePassword: {
      type: Boolean,
      default: false
    },
    isTemporaryPassword: {
      type: Boolean,
      default: false
    },
    tempPasswordExpires: {
      type: Date,
      default: null
    },
    passwordResetToken: {
      type: String,
      default: null,
      select: false
    },
    passwordResetExpires: {
      type: Date,
      default: null,
      select: false
    },
    lastLogin: {
      type: Date
    }
  },
  {
    timestamps: true
  }
);

userSchema.index(
  { firebaseUid: 1 },
  {
    unique: true,
    partialFilterExpression: { firebaseUid: { $type: 'string' } }
  }
);

userSchema.pre('save', async function (next) {
  if (!this.isModified('passwordHash') || !this.passwordHash) return next();
  const salt = await bcrypt.genSalt(10);
  this.passwordHash = await bcrypt.hash(this.passwordHash, salt);
  next();
});

userSchema.methods.comparePassword = async function (candidatePassword) {
  if (this.authProvider === 'FIREBASE_MALL' || !this.passwordHash) {
    return false;
  }
  return bcrypt.compare(candidatePassword, this.passwordHash);
};

userSchema.methods.generateAuthToken = function () {
  return jwt.sign(
    {
      userId: this._id,
      sellerId: this.sellerId,
      role: this.role,
      permissions: this.permissions || []
    },
    ENV.JWT_SECRET,
    {
      expiresIn: ENV.JWT_EXPIRES_IN
    }
  );
};

export const User = mongoose.model('User', userSchema);
