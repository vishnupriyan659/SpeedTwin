import mongoose from 'mongoose';

const operatingSpeedStatisticsSchema = new mongoose.Schema(
  {
    roadKey: { type: String, required: true, index: true },
    segmentCode: { type: String, default: null, index: true },
    direction: { type: String, enum: ['FORWARD', 'BACKWARD', 'ALL'], default: 'ALL' },
    periodLabel: { type: String, default: 'ALL_TIME' },
    sampleCount: { type: Number, default: 0 },
    distinctJourneyCount: { type: Number, default: 0 },
    isRepresentativeTraffic: { type: Boolean, default: false },
    representationNote: { type: String, default: '' },
    meanKmh: { type: Number, default: null },
    medianKmh: { type: Number, default: null },
    stdKmh: { type: Number, default: null },
    v85Kmh: { type: Number, default: null },
    confidenceInterval95: { type: [Number], default: [] },
    lastObservedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

export const OperatingSpeedStatistics =
  mongoose.models.OperatingSpeedStatistics ||
  mongoose.model('OperatingSpeedStatistics', operatingSpeedStatisticsSchema);
