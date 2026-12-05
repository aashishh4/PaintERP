import mongoose from 'mongoose';

const registrationPolicySchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'global' },
    gumastaRequired: { type: Boolean, default: true, required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

export const RegistrationPolicy =
  mongoose.models.RegistrationPolicy ||
  mongoose.model('RegistrationPolicy', registrationPolicySchema);
