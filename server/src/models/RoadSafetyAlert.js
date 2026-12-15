import mongoose from 'mongoose';

const roadSafetyAlertSchema = new mongoose.Schema(
  {
    journeyId: { type: mongoose.Schema.Types.ObjectId, ref: 'GPSJourney', default: null, index: true },
    roadKey: { type: String, default: null },
    segmentCode: { type: String, default: null },
    alertType: {
      type: String,
      enum: [
        'SCHOOL_ZONE',
        'HOSPITAL_ZONE',
        'VILLAGE_SETTLEMENT',
        'SHARP_CURVE',
        'MAJOR_JUNCTION',
        'PEDESTRIAN_MARKET',
        'BUS_STOP',
        'VERIFIED_BLACKSPOT',
        'SPEED_LIMIT_DROP'
      ],
      required: true
    },
    title: { type: String, required: true },
    severity: { type: String, enum: ['HIGH', 'MEDIUM', 'INFO'], default: 'MEDIUM' },
    distanceAheadM: { type: Number, default: 0 },
    location: {
      type: { type: String, enum: ['Point'], required: true },
      coordinates: { type: [Number], required: true }
    },
    triggeredAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

roadSafetyAlertSchema.index({ location: '2dsphere' });

export const RoadSafetyAlert =
  mongoose.models.RoadSafetyAlert || mongoose.model('RoadSafetyAlert', roadSafetyAlertSchema);
