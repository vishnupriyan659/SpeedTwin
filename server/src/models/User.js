import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, select: false, default: null },
    role: {
      type: String,
      enum: ['engineer', 'authority_reviewer', 'researcher', 'police', 'viewer'],
      default: 'engineer'
    },
    organisation: { type: String, default: 'Highway Safety Planning Cell' },
    active: { type: Boolean, default: true }
  },
  { timestamps: true }
);

export const User = mongoose.models.User || mongoose.model('User', userSchema);
