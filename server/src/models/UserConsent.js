import mongoose from 'mongoose';

const userConsentSchema = new mongoose.Schema(
  {
    anonymousSessionId: { type: String, required: true, index: true },
    consentType: {
      type: String,
      enum: ['GPS_OBSERVATION_COLLECTION'],
      default: 'GPS_OBSERVATION_COLLECTION'
    },
    granted: { type: Boolean, required: true },
    grantedAt: { type: Date, default: Date.now },
    revokedAt: { type: Date, default: null },
    retentionDays: { type: Number, default: 30 },
    noticeVersion: { type: String, default: 'v8.0-privacy-anonymous' }
  },
  { timestamps: true }
);

export const UserConsent =
  mongoose.models.UserConsent || mongoose.model('UserConsent', userConsentSchema);
