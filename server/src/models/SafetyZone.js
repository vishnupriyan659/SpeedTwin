import mongoose from 'mongoose';

const safetyZoneSchema = new mongoose.Schema(
  {
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', required: true, index: true },
    zoneCode: { type: String, required: true },
    name: { type: String, required: true },
    zoneType: {
      type: String,
      enum: [
        'SCHOOL_SAFETY_ZONE',
        'VILLAGE_TRAFFIC_CALMING_ZONE',
        'HOSPITAL_FRONTAGE_ZONE',
        'MARKET_FRONTAGE_ZONE',
        'JUNCTION_IMPROVEMENT_ZONE'
      ],
      required: true
    },
    segmentIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment' }],
    segmentCodes: [{ type: String }],
    chainageStartKm: { type: Number, required: true },
    chainageEndKm: { type: Number, required: true },
    totalLengthMetres: { type: Number, required: true },
    geometry: {
      type: { type: String, enum: ['Polygon', 'MultiLineString', 'LineString'], required: true },
      coordinates: { type: mongoose.Schema.Types.Mixed, required: true }
    },
    entryCoordinate: { type: [Number], required: true },
    exitCoordinate: { type: [Number], required: true },
    speedTransitionReviewAreas: [{ type: mongoose.Schema.Types.Mixed }],
    candidateBenchmarkKmh: { type: Number, default: 30 },
    safetyConcerns: [{ type: String }],
    recommendedTreatmentCategories: [{ type: String }],
    candidateTreatmentIds: [{ type: String }],
    engineeringChecklist: [{ type: mongoose.Schema.Types.Mixed }],
    guidelineReferences: [{ type: String }],
    approvalDisclaimer: {
      type: String,
      default: 'Candidate conceptual zone for qualified highway safety engineering audit and IRC:99/IRC:67 site verification; not an approved construction design.'
    }
  },
  { timestamps: true }
);

safetyZoneSchema.index({ geometry: '2dsphere' });

export const SafetyZone =
  mongoose.models.SafetyZone || mongoose.model('SafetyZone', safetyZoneSchema);
