import mongoose from 'mongoose';

const roadSegmentSchema = new mongoose.Schema(
  {
    segmentCode: { type: String, required: true, index: true },
    corridorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Corridor', required: true, index: true },
    sequenceIndex: { type: Number, required: true },
    chainageStartKm: { type: Number, required: true },
    chainageEndKm: { type: Number, required: true },
    lengthMetres: { type: Number, required: true },
    geometry: {
      type: {
        type: String,
        enum: ['LineString'],
        required: true
      },
      coordinates: {
        type: [[Number]],
        required: true
      }
    },
    centroid: {
      type: {
        type: String,
        enum: ['Point'],
        required: true
      },
      coordinates: {
        type: [Number],
        required: true
      }
    },
    startCoordinate: { type: [Number], required: true },
    endCoordinate: { type: [Number], required: true },
    boundaryReason: { type: String, default: '100m_nominal_grid' },
    roadClassification: { type: String, default: 'primary' },
    indiaClass: { type: String, default: 'National / Primary State Highway (NH/SH)' },
    highwayName: { type: String, default: '' },
    osmWayIds: [{ type: String }],
    contextualFeatures: {
      buildingCount60m: { type: Number, default: 0 },
      buildingCount120m: { type: Number, default: 0 },
      buildingDensityPerHa: { type: Number, default: 0 },
      frontageContinuityRatio: { type: Number, default: 0 },
      minCentrelineBuildingDistM: { type: Number, default: null },
      estimatedSetbackFromEdgeM: { type: Number, default: null },
      nearestSchoolDistM: { type: Number, default: null },
      nearestSchoolName: { type: String, default: null },
      nearestHospitalDistM: { type: Number, default: null },
      nearestHospitalName: { type: String, default: null },
      busStopCount100m: { type: Number, default: 0 },
      marketPoiCount120m: { type: Number, default: 0 },
      junctionCount75m: { type: Number, default: 0 },
      majorJunctionNearby: { type: Boolean, default: false },
      curvatureDegPer100m: { type: Number, default: 0 },
      estimatedCurveRadiusM: { type: Number, default: null },
      settlementTransition: {
        type: String,
        enum: ['NONE', 'ENTRY', 'CORE', 'EXIT'],
        default: 'NONE'
      },
      populationProxyPerSqKm: { type: Number, default: null }
    },
    infrastructure: {
      laneCount: { type: Number, default: null },
      medianAvailable: { type: String, enum: ['YES', 'NO', 'UNKNOWN'], default: 'UNKNOWN' },
      pedestrianSeparation: {
        type: String,
        enum: ['CONFIRMED_PRESENT', 'CONFIRMED_ABSENT', 'UNKNOWN'],
        default: 'UNKNOWN'
      },
      footpathAvailable: { type: String, enum: ['YES', 'NO', 'UNKNOWN'], default: 'UNKNOWN' },
      crossingFacility: { type: String, enum: ['CONTROLLED', 'MARKED', 'NONE_OBSERVED', 'UNKNOWN'], default: 'UNKNOWN' },
      pavedShoulder: { type: String, enum: ['YES', 'NO', 'UNKNOWN'], default: 'UNKNOWN' },
      roadsideHazards: { type: String, enum: ['HIGH', 'MODERATE', 'LOW', 'UNKNOWN'], default: 'UNKNOWN' },
      postedSpeedKmh: { type: Number, default: null },
      speedSignObserved: { type: Boolean, default: false }
    },
    contexts: [{ type: String }],
    primaryContext: { type: String, default: 'open_undivided_highway' },
    mlContextComparison: {
      evaluated: { type: Boolean, default: false },
      predictedPrimaryContext: { type: String, default: null },
      confidence: { type: Number, default: null },
      agreesWithRuleBaseline: { type: Boolean, default: null },
      note: { type: String, default: '' }
    },
    benchmark: {
      candidateBenchmarkKmh: { type: Number, default: null },
      benchmarkRangeKmh: { type: [Number], default: [] },
      alternativeScenarios: { type: mongoose.Schema.Types.Mixed, default: {} },
      applicableRules: [{ type: String }],
      guidelineReferences: [{ type: String }],
      missingAttributes: [{ type: String }],
      engineeringReviewRequired: { type: Boolean, default: true },
      separationStatus: { type: String, default: 'UNKNOWN' }
    },
    speedEstimate: {
      mode: {
        type: String,
        enum: ['OBSERVED', 'SUPPLEMENTARY_GPS', 'PROBABILISTIC_FUSION', 'CONTEXT_PRIOR_UNOBSERVED', 'UNKNOWN'],
        default: 'UNKNOWN'
      },
      provenanceStatus: {
        type: String,
        enum: ['OBSERVED', 'INFERRED', 'SYNTHETIC', 'MISSING'],
        default: 'MISSING'
      },
      centralEstimateKmh: { type: Number, default: null },
      meanSpeedKmh: { type: Number, default: null },
      medianSpeedKmh: { type: Number, default: null },
      v85SpeedKmh: { type: Number, default: null },
      stdSpeedKmh: { type: Number, default: null },
      uncertaintyIntervalKmh: { type: [Number], default: [] },
      sampleSize: { type: Number, default: 0 },
      calibrationStatus: { type: String, default: 'UNCALIBRATED' },
      limitations: [{ type: String }]
    },
    mismatch: {
      operatingSpeedGapKmh: { type: Number, default: null },
      postedLimitGapKmh: { type: Number, default: null },
      operatingExplanation: { type: String, default: '' },
      postedExplanation: { type: String, default: '' }
    },
    exposure: {
      relativeExposureIndex: { type: Number, default: 0 },
      isProxyEstimated: { type: Boolean, default: true },
      trafficVolumeAnchorAadt: { type: Number, default: null },
      components: { type: mongoose.Schema.Types.Mixed, default: {} },
      explanation: { type: String, default: '' }
    },
    latestRiskId: { type: mongoose.Schema.Types.ObjectId, ref: 'RiskAssessment', default: null },
    latestUncertaintyId: { type: mongoose.Schema.Types.ObjectId, ref: 'UncertaintyResult', default: null },
    quickSummary: {
      safetyPriorityScore: { type: Number, default: null },
      scoreType: { type: String, default: 'CONTEXT_PARTIAL' },
      vruRisk: { type: Number, default: 0 },
      openHighwayRisk: { type: Number, default: 0 },
      personalRisk: { type: Number, default: 0 },
      collectiveHarm: { type: Number, default: 0 },
      evidenceCompleteness: { type: Number, default: 0 },
      confidenceScore: { type: Number, default: 0 },
      uncertaintyLower: { type: Number, default: null },
      uncertaintyUpper: { type: Number, default: null },
      robustnessLabel: {
        type: String,
        enum: ['ROBUST', 'LIKELY', 'CONTESTED'],
        default: 'CONTESTED'
      },
      decisionClass: {
        type: String,
        enum: ['PRIORITY_REVIEW', 'VERIFY_FIRST', 'MONITOR', 'CANNOT_ASSESS'],
        default: 'CANNOT_ASSESS'
      },
      actionCategories: [{ type: String }],
      explanation: { type: String, default: '' }
    },
    analysisVersion: { type: Number, default: 1 }
  },
  { timestamps: true }
);

roadSegmentSchema.index({ geometry: '2dsphere' });
roadSegmentSchema.index({ centroid: '2dsphere' });
roadSegmentSchema.index({ corridorId: 1, sequenceIndex: 1 });

export const RoadSegment =
  mongoose.models.RoadSegment || mongoose.model('RoadSegment', roadSegmentSchema);
