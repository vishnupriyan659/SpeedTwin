import { z } from 'zod';

export function validateBody(schema) {
  return (req, _res, next) => {
    try {
      req.validatedBody = schema.parse(req.body);
      next();
    } catch (err) {
      next(err);
    }
  };
}

export const createCorridorSchema = z.object({
  name: z.string().min(3).max(160),
  highwayRef: z.string().max(40).optional().default(''),
  stateRegion: z.string().max(120).optional().default('Tamil Nadu, India'),
  description: z.string().max(500).optional().default(''),
  bbox: z.array(z.number()).length(4).optional(),
  geometry: z
    .object({
      type: z.enum(['LineString', 'MultiLineString']),
      coordinates: z.any()
    })
    .optional(),
  fetchLiveOsm: z.boolean().optional().default(false)
});

export const confirmVerificationSchema = z.object({
  confirmedValue: z.union([z.string(), z.number(), z.boolean()]),
  confirmedBy: z.string().min(2).max(100).optional().default('Authorised Highway Safety Engineer'),
  evidenceSourceNote: z.string().min(3).max(300).optional().default('Field verification / imagery check')
});

export const evaluateScenarioSchema = z.object({
  segmentId: z.string().min(8),
  name: z.string().max(120).optional().default('Hypothetical Engineering Scenario'),
  modifications: z
    .object({
      hypotheticalOperatingSpeedKmh: z.number().min(15).max(140).nullable().optional(),
      pedestrianSeparation: z
        .enum(['CONFIRMED_PRESENT', 'CONFIRMED_ABSENT', 'UNKNOWN'])
        .optional(),
      crossingFacility: z.enum(['CONTROLLED', 'MARKED', 'NONE_OBSERVED', 'UNKNOWN']).optional(),
      medianAvailable: z.enum(['YES', 'NO', 'UNKNOWN']).optional(),
      pavedShoulder: z.enum(['YES', 'NO', 'UNKNOWN']).optional(),
      postedSpeedKmh: z.number().min(15).max(130).nullable().optional()
    })
    .optional()
    .default({}),
  selectedTreatmentIds: z.array(z.string()).optional().default([]),
  effectivenessPosition: z.number().min(0).max(1).optional().default(0.5),
  persistScenario: z.boolean().optional().default(false)
});

export const optimiseBudgetSchema = z.object({
  corridorId: z.string().min(8),
  budgetINR: z.number().min(0).max(5000000000),
  persistPlan: z.boolean().optional().default(true)
});

export function validateObjectIdParam(paramName = 'id') {
  return (req, res, next) => {
    const val = req.params[paramName];
    if (!val || !/^[a-fA-F0-9]{24}$/.test(String(val))) {
      return res.status(400).json({
        success: false,
        error: `Invalid ${paramName} parameter; expected 24-character hex ObjectId.`
      });
    }
    next();
  };
}

export const updateSettingsSchema = z.object({
  monteCarloIterations: z.number().min(100).max(5000).optional(),
  randomSeed: z.number().int().optional(),
  segmentLengthMetres: z.number().min(50).max(500).optional(),
  scoreWeights: z.record(z.number().min(0).max(1)).optional(),
  exposureWeights: z.record(z.number().min(0).max(1)).optional(),
  decisionThresholds: z.record(z.union([z.number(), z.string()])).optional()
});

export const importSpeedObservationsSchema = z.object({
  corridorId: z.string().min(8),
  csvContent: z.string().min(10),
  provenanceStatus: z.enum(['OBSERVED', 'SYNTHETIC']).optional().default('OBSERVED'),
  reanalyseAfterImport: z.boolean().optional().default(true)
});

export const liveMatchAssessSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  timestamp: z.union([z.string(), z.number()]).optional(),
  accuracyMetres: z.number().min(0).max(5000).nullable().optional(),
  speedMs: z.number().min(-1).max(120).nullable().optional(),
  headingDeg: z.number().min(0).max(360).nullable().optional(),
  altitudeM: z.number().nullable().optional(),
  prevState: z.any().optional(),
  prevMatch: z.any().optional(),
  recentAlertKeys: z.array(z.string()).optional().default([]),
  lookAheadMetres: z.number().min(100).max(1500).optional().default(450),
  isSynthetic: z.boolean().optional().default(false),
  radiusMetres: z.number().min(250).max(2500).optional().default(900)
});

export const customCorridorSchema = z.object({
  name: z.string().min(3).max(160),
  startCoord: z.array(z.number()).length(2),
  endCoord: z.array(z.number()).length(2),
  startLabel: z.string().max(120).optional().default('Start Point'),
  endLabel: z.string().max(120).optional().default('End Point')
});

export const verifiedSpeedLimitSchema = z.object({
  roadKey: z.string().min(2).max(120),
  maxspeedKmh: z.number().min(10).max(140),
  provenanceClass: z.enum(['AUTHORITY_VERIFIED_LIMIT', 'FIELD_VERIFIED_LIMIT']),
  sourceTag: z.string().min(3).max(200),
  direction: z.enum(['BOTH', 'FORWARD', 'BACKWARD']).optional().default('BOTH'),
  conditionalRaw: z.string().max(120).optional().nullable()
});

export const startJourneySchema = z.object({
  anonymousSessionId: z.string().min(6).max(120),
  consentGranted: z.boolean(),
  mode: z.enum(['REAL_GPS', 'SYNTHETIC_DEMO']).optional().default('REAL_GPS'),
  retentionDays: z.number().min(1).max(365).optional().default(30)
});

export const chennaiIncidentSchema = z.object({
  incidentType: z.enum([
    'ACCIDENT',
    'ROAD_CLOSURE',
    'BROKEN_DOWN_VEHICLE',
    'ROADWORKS',
    'ROAD_OBSTRUCTION',
    'SEVERE_CONGESTION',
    'OTHER_HAZARD'
  ]),
  title: z.string().min(4).max(180),
  description: z.string().max(500).optional().default(''),
  roadName: z.string().max(140).optional().nullable(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  severity: z.enum(['LOW', 'MODERATE', 'MAJOR', 'CRITICAL', 'UNKNOWN']).optional().default('MODERATE')
});
