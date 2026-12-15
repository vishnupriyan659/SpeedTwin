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
