import mongoose from 'mongoose';

const trafficSignObservationSchema = new mongoose.Schema(
  {
    signCode: { type: String, required: true, unique: true, index: true },
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', default: null, index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment', default: null, index: true },
    segmentCode: { type: String, default: null, index: true },
    imageEvidenceId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadImageEvidence', default: null },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], required: true }
    },
    direction: { type: String, enum: ['FORWARD', 'BACKWARD', 'BOTH'], default: 'FORWARD' },
    signType: {
      type: String,
      enum: [
        'SPEED_LIMIT',
        'CURVE_WARNING',
        'JUNCTION_WARNING',
        'PEDESTRIAN_WARNING',
        'SCHOOL_ZONE',
        'STOP',
        'GIVE_WAY',
        'CHEVRON_ALIGNMENT',
        'VILLAGE_GATEWAY',
        'OTHER_SAFETY_SIGN'
      ],
      required: true,
      index: true
    },
    observedValue: { type: String, default: null }, // e.g., "40" for 40 km/h speed limit
    numericSpeedLimitKmh: { type: Number, default: null },
    condition: {
      type: String,
      enum: ['GOOD', 'FADED', 'DAMAGED', 'TILTED', 'OBSTRUCTED', 'UNREADABLE', 'POORLY_POSITIONED', 'UNINSPECTED'],
      default: 'UNINSPECTED'
    },
    retroreflectivityCaveat: {
      type: String,
      default: 'Daytime/ordinary smartphone photograph cannot certify IRC:67 retroreflectivity; nighttime or retroreflectometer check required.'
    },
    detectionConfidence: { type: Number, min: 0, max: 1, default: null },
    detectionMethod: {
      type: String,
      enum: ['TFJS_COCO_SSD', 'TESSERACT_OCR_ASSISTED', 'MANUAL_ENGINEER_SURVEY', 'OSM_TAG_RECORD'],
      default: 'MANUAL_ENGINEER_SURVEY'
    },
    modelMetadata: { type: mongoose.Schema.Types.Mixed, default: null },
    source: { type: String, default: 'Field Road Survey' },
    verificationStatus: {
      type: String,
      enum: ['PENDING_HUMAN_VERIFICATION', 'SIGN_VERIFIED', 'DISMISSED'],
      default: 'PENDING_HUMAN_VERIFICATION',
      index: true
    },
    isSampleDemo: { type: Boolean, default: false, index: true },
    notes: { type: String, default: '', maxlength: 500 },
    observedAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);
trafficSignObservationSchema.index({ location: '2dsphere' });

const signageAuditSchema = new mongoose.Schema(
  {
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', required: true, index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment', required: true, index: true },
    segmentCode: { type: String, required: true, index: true },
    auditLabel: {
      type: String,
      enum: [
        'SIGN_VERIFIED',
        'SIGN_NOT_OBSERVED',
        'POSSIBLE_SIGNAGE_GAP',
        'SIGN_CONDITION_REVIEW',
        'INSUFFICIENT_SURVEY_COVERAGE'
      ],
      required: true
    },
    expectedSignCategories: [{ type: String }],
    observedSignCodes: [{ type: String }],
    deficiencyNotes: [{ type: String }],
    confidence: { type: Number, min: 0, max: 1, default: 0.4 }
  },
  { timestamps: true }
);

const signageMaintenanceTaskSchema = new mongoose.Schema(
  {
    taskCode: { type: String, required: true, unique: true, index: true },
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', required: true, index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment', required: true, index: true },
    segmentCode: { type: String, required: true, index: true },
    signObservationId: { type: mongoose.Schema.Types.ObjectId, ref: 'TrafficSignObservation', default: null },
    priorityScore: { type: Number, min: 0, max: 100, required: true },
    issueCategory: {
      type: String,
      enum: [
        'UNOBSERVED_HAZARD_WARNING_SIGN',
        'FADED_OR_DAMAGED_SIGN',
        'OBSTRUCTED_OR_TILTED_SIGN',
        'CONFLICTING_SPEED_LIMIT_SIGN',
        'PENDING_HUMAN_SIGN_VERIFICATION'
      ],
      required: true
    },
    recommendedAction: { type: String, required: true },
    status: {
      type: String,
      enum: ['OPEN', 'CONFIRMED', 'RESOLVED', 'DISMISSED'],
      default: 'OPEN',
      index: true
    },
    resolutionEvidenceNote: { type: String, default: '' },
    resolvedBy: { type: String, default: null },
    resolvedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

export const TrafficSignObservation =
  mongoose.models.TrafficSignObservation ||
  mongoose.model('TrafficSignObservation', trafficSignObservationSchema);
export const SignageAudit =
  mongoose.models.SignageAudit || mongoose.model('SignageAudit', signageAuditSchema);
export const SignageMaintenanceTask =
  mongoose.models.SignageMaintenanceTask ||
  mongoose.model('SignageMaintenanceTask', signageMaintenanceTaskSchema);
