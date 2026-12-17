import mongoose from 'mongoose';

const pointSchema = {
  type: { type: String, enum: ['Point'], default: 'Point' },
  coordinates: { type: [Number], required: true } // [lng, lat]
};

const roadSurveySchema = new mongoose.Schema(
  {
    surveyCode: { type: String, required: true, unique: true, index: true },
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', required: true, index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment', default: null, index: true },
    segmentCode: { type: String, default: null, index: true },
    surveyDate: { type: Date, default: Date.now },
    travelDirection: { type: String, enum: ['FORWARD', 'BACKWARD', 'BOTH'], default: 'BOTH' },
    location: pointSchema,
    manuallyCorrected: { type: Boolean, default: false },
    observedFeatures: {
      laneCount: { type: Number, default: null },
      widthMetres: { type: Number, default: null },
      medianType: { type: String, enum: ['RAISED_MEDIAN', 'BARRIER_MEDIAN', 'FLUSH_PAINTED', 'NONE_CONFIRMED', 'UNKNOWN'], default: 'UNKNOWN' },
      shoulderType: { type: String, enum: ['PAVED', 'EARTHEN_GRAVEL', 'NONE_CONFIRMED', 'UNKNOWN'], default: 'UNKNOWN' },
      pedestrianFacility: { type: String, enum: ['SEGREGATED_FOOTPATH', 'SERVICE_ROAD', 'NONE_CONFIRMED', 'UNKNOWN'], default: 'UNKNOWN' },
      crossingType: { type: String, enum: ['CONTROLLED', 'MARKED_ZEBRA', 'RAISED_TABLETOP', 'NONE_CONFIRMED', 'UNKNOWN'], default: 'UNKNOWN' },
      lightingStatus: {
        type: String,
        enum: ['LIGHTING_CONFIRMED', 'UNLIT_CONFIRMED', 'LIGHTING_UNKNOWN', 'LIGHTING_REQUIRES_INSPECTION'],
        default: 'LIGHTING_UNKNOWN'
      },
      surfaceCondition: { type: String, enum: ['GOOD_ASPHALT_CONCRETE', 'MODERATE_WEAR', 'DISTRESSED', 'UNPAVED', 'UNKNOWN'], default: 'UNKNOWN' },
      markingCondition: { type: String, enum: ['CLEAR', 'POTENTIALLY_FADED', 'MISSING_OR_OBSCURED', 'UNKNOWN'], default: 'UNKNOWN' },
      roadsideObstacles: { type: String, enum: ['UNSHIELDED_HAZARDS_CONFIRMED', 'PROTECTED_BY_BARRIER', 'CLEAR_ZONE_ADEQUATE', 'UNKNOWN'], default: 'UNKNOWN' },
      drainageChannel: { type: String, enum: ['OPEN_UNCOVERED_DRAIN', 'COVERED_DRAIN', 'NONE_OBSERVED', 'UNKNOWN'], default: 'UNKNOWN' },
      trafficCalming: { type: String, enum: ['IRC99_RUMBLE_STRIPS', 'GATEWAY_CHICANE', 'UNSTANDARD_SPEED_BREAKER', 'NONE_CONFIRMED', 'UNKNOWN'], default: 'UNKNOWN' }
    },
    notes: { type: String, default: '', maxlength: 1000 },
    provenanceStatus: {
      type: String,
      enum: ['FIELD_VERIFIED', 'OBSERVED', 'SYNTHETIC_DEMO'],
      default: 'FIELD_VERIFIED'
    },
    verificationStatus: {
      type: String,
      enum: ['CONFIRMED', 'PENDING_REVIEW', 'SUPERSEDED'],
      default: 'CONFIRMED'
    },
    surveyorActor: { type: String, default: 'Field Safety Engineer' }
  },
  { timestamps: true }
);
roadSurveySchema.index({ location: '2dsphere' });

const roadInfrastructureObservationSchema = new mongoose.Schema(
  {
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', required: true, index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment', required: true, index: true },
    segmentCode: { type: String, required: true, index: true },
    surveyId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSurvey', default: null },
    attributeKey: { type: String, required: true },
    attributeValue: { type: mongoose.Schema.Types.Mixed, required: true },
    presenceState: {
      type: String,
      enum: ['CONFIRMED_PRESENT', 'CONFIRMED_ABSENT', 'UNKNOWN_MISSING'],
      required: true
    },
    provenanceStatus: {
      type: String,
      enum: ['OBSERVED', 'FIELD_VERIFIED', 'INFERRED', 'CONFLICTING', 'MISSING', 'SYNTHETIC_DEMO'],
      default: 'FIELD_VERIFIED'
    },
    confidence: { type: Number, min: 0, max: 1, default: 0.85 },
    sourceDescription: { type: String, default: 'Geotagged RoadAudit Survey' },
    observedAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

const roadImageEvidenceSchema = new mongoose.Schema(
  {
    evidenceCode: { type: String, required: true, unique: true, index: true },
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', default: null, index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment', default: null, index: true },
    segmentCode: { type: String, default: null, index: true },
    surveyId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSurvey', default: null },
    mediaKind: { type: String, enum: ['PHOTO', 'VIDEO_FRAME', 'SAMPLE_BENCHMARK_IMAGE'], default: 'PHOTO' },
    frameTimestampSec: { type: Number, default: null },
    mimeType: { type: String, default: 'image/jpeg' },
    imageWidth: { type: Number, default: null },
    imageHeight: { type: Number, default: null },
    thumbnailDataUrl: { type: String, default: null }, // Bounded base64 preview <= 350 KB
    lightingContext: { type: String, enum: ['DAYTIME', 'TWILIGHT', 'NIGHTTIME'], default: 'DAYTIME' },
    travelDirection: { type: String, enum: ['FORWARD', 'BACKWARD', 'BOTH'], default: 'BOTH' },
    location: pointSchema,
    cvExecution: {
      executed: { type: Boolean, default: false },
      status: { type: String, default: 'NOT_RUN' },
      modelName: { type: String, default: null },
      modelVersion: { type: String, default: null },
      licence: { type: String, default: null },
      inferenceLatencyMs: { type: Number, default: null },
      detections: { type: Array, default: [] },
      limitations: { type: Array, default: [] }
    },
    privacySafeguard: {
      facesPlatesPolicy: { type: String, default: 'NO_PII_EXTRACTED_NO_ANPR_PERFORMED' },
      redactionApplied: { type: Boolean, default: false }
    },
    isSampleDemo: { type: Boolean, default: false, index: true },
    provenanceStatus: {
      type: String,
      enum: ['OBSERVED', 'FIELD_VERIFIED', 'SYNTHETIC_DEMO'],
      default: 'OBSERVED'
    },
    notes: { type: String, default: '', maxlength: 600 },
    capturedAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);
roadImageEvidenceSchema.index({ location: '2dsphere' });

const roadDesignAssessmentSchema = new mongoose.Schema(
  {
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', required: true, index: true },
    segmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadSegment', required: true, index: true },
    segmentCode: { type: String, required: true, index: true },
    alignmentRole: {
      type: String,
      enum: [
        'CURRENT_NH332_4LANE_BYPASS',
        'BYPASSED_OLD_HIGHWAY_SETTLEMENT',
        'STATE_HIGHWAY_UNDIVIDED',
        'RURAL_VILLAGE_CONNECTOR',
        'VILLAGE_INTERNAL_HABITATION',
        'GENERAL_HIGHWAY_CORRIDOR'
      ],
      default: 'GENERAL_HIGHWAY_CORRIDOR'
    },
    curveClassification: {
      type: String,
      enum: ['TANGENT_OR_GENTLE', 'MODERATE_CURVE', 'SHARP_CURVE', 'SUCCESSIVE_REVERSE_CURVES', 'HAIRPIN_CANDIDATE'],
      default: 'TANGENT_OR_GENTLE'
    },
    junctionClassification: {
      type: String,
      enum: ['NO_MAPPED_JUNCTION', 'VILLAGE_ACCESS_JUNCTION', 'T_JUNCTION_3WAY', 'CROSSROAD_4WAY', 'BYPASS_INTERCHANGE_MERGE'],
      default: 'NO_MAPPED_JUNCTION'
    },
    agriculturalExposureProxy: { type: String, enum: ['HIGH', 'MODERATE', 'LOW', 'UNKNOWN'], default: 'UNKNOWN' },
    designRiskScore: { type: Number, min: 0, max: 100, default: 0 },
    identifiedConcerns: [{ type: String }],
    supportingEvidence: [{ type: String }],
    missingInfrastructureData: [{ type: String }],
    recommendedFieldInspections: [{ type: String }],
    candidateEngineeringTreatments: [{ type: mongoose.Schema.Types.Mixed }],
    confidence: { type: Number, min: 0, max: 1, default: 0.5 }
  },
  { timestamps: true }
);

const transitionZoneSchema = new mongoose.Schema(
  {
    transitionCode: { type: String, required: true, index: true },
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', required: true, index: true },
    settlementName: { type: String, default: 'Rural Settlement Frontage' },
    transitionDirection: { type: String, enum: ['HIGH_TO_LOW_SPEED_ENTRY', 'LOW_TO_HIGH_SPEED_RELEASE'], default: 'HIGH_TO_LOW_SPEED_ENTRY' },
    upstreamSegmentCode: { type: String, required: true },
    downstreamSegmentCode: { type: String, required: true },
    segmentCodes: [{ type: String }],
    startCoordinate: { type: [Number], required: true },
    endCoordinate: { type: [Number], required: true },
    advanceWarningCoordinate: { type: [Number], required: true },
    geometry: {
      type: { type: String, enum: ['LineString', 'Polygon'], default: 'LineString' },
      coordinates: { type: mongoose.Schema.Types.Mixed, required: true }
    },
    upstreamBenchmarkKmh: { type: Number, required: true },
    downstreamBenchmarkKmh: { type: Number, required: true },
    speedDropKmh: { type: Number, required: true },
    pedestrianConflictPoints: [{ type: mongoose.Schema.Types.Mixed }],
    candidateGatewayTreatments: [{ type: String }],
    supportingEvidence: [{ type: String }],
    verificationRequirements: [{ type: String }],
    approvalDisclaimer: {
      type: String,
      default: 'Candidate engineering screening zone only — sign placement, gateway dimensions, and speed limits require site SSD survey and NHAI/PWD approval.'
    }
  },
  { timestamps: true }
);
transitionZoneSchema.index({ geometry: '2dsphere' });

export const RoadSurvey = mongoose.models.RoadSurvey || mongoose.model('RoadSurvey', roadSurveySchema);
export const RoadInfrastructureObservation =
  mongoose.models.RoadInfrastructureObservation ||
  mongoose.model('RoadInfrastructureObservation', roadInfrastructureObservationSchema);
export const RoadImageEvidence =
  mongoose.models.RoadImageEvidence || mongoose.model('RoadImageEvidence', roadImageEvidenceSchema);
export const RoadDesignAssessment =
  mongoose.models.RoadDesignAssessment || mongoose.model('RoadDesignAssessment', roadDesignAssessmentSchema);
export const TransitionZone =
  mongoose.models.TransitionZone || mongoose.model('TransitionZone', transitionZoneSchema);
