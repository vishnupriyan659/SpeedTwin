import { describe, it, expect } from 'vitest';
import { buildSegmentSpeedIntelligence } from '../../server/src/services/v9/speedIntelligenceService.js';
import { hashPassword, verifyPassword, signAuthToken, verifyAuthToken } from '../../server/src/controllers/authController.js';
import { validateFieldObservationRow } from '../../server/src/services/v10/speedPredictionValidationService.js';
import { generateFieldCsvTemplate, VALIDATION_STATUS_TAXONOMY } from '../../server/src/services/v10/comprehensiveValidationService.js';

describe('SpeedTwin Master Phases 0-9 — Unit Verification Suite', () => {
  it('Phase 0: driverGuidance caps advisory at verified legal limit and suppresses on OSM conflict or insufficient evidence', async () => {
    const baseSeg = {
      segmentCode: 'NH332-UNIT-1',
      primaryContext: 'rural_open_highway',
      roadClassification: 'highway',
      benchmark: { candidateBenchmarkKmh: 70, rangeKmh: [60, 75] },
      speedFusion: { operatingSpeedKmh: 68, observedSource: 'ESTIMATED' },
      infrastructure: {
        postedSpeedKmh: 50,
        laneCount: 2,
        medianAvailable: 'NO',
        pavedShoulder: 'YES',
        surfaceType: 'ASPHALT',
        pedestrianSeparation: 'NO'
      },
      contextualFeatures: { curvatureDegPer100m: 4 },
      quickSummary: { evidenceCompleteness: 0.85 }
    };

    // Case 1: Authority-verified limit (50) < advisory benchmark (70) -> MUST cap at 50 km/h
    const verifiedCap = await buildSegmentSpeedIntelligence({
      segment: baseSeg,
      verifiedOverrideInput: {
        maxspeedKmh: 50,
        provenanceClass: 'AUTHORITY_VERIFIED_LIMIT',
        sourceTag: 'TN_HIGHWAYS_GAZETTE'
      }
    });
    expect(verifiedCap.driverGuidance.guidanceStatus).toBe('CAPPED_AT_VERIFIED_LEGAL_LIMIT');
    expect(verifiedCap.driverGuidance.driverFacingAdvisoryKmh).toBe(50);
    expect(verifiedCap.driverGuidance.cappedByVerifiedLegalLimit).toBe(true);
    expect(verifiedCap.driverGuidance.doesNotGuaranteeSafeDriving).toBe(true);

    // Case 2: Unverified OSM maxspeed (50) < advisory benchmark (70) -> MUST suppress numeric advisory
    const osmConflict = await buildSegmentSpeedIntelligence({ segment: baseSeg });
    expect(osmConflict.driverGuidance.guidanceStatus).toBe('SUPPRESSED_CONFLICT_WITH_OSM_LIMIT');
    expect(osmConflict.driverGuidance.driverFacingAdvisoryKmh).toBeNull();
    expect(osmConflict.driverGuidance.numericGuidanceSuppressed).toBe(true);

    // Case 3: Insufficient evidence -> MUST suppress numeric advisory
    const lowEv = await buildSegmentSpeedIntelligence({
      segment: {
        segmentCode: 'NH332-UNIT-LOW',
        primaryContext: 'rural_open_highway',
        benchmark: { candidateBenchmarkKmh: 60 },
        infrastructure: { postedSpeedKmh: null },
        contextualFeatures: {},
        quickSummary: { evidenceCompleteness: 0.05 }
      }
    });
    expect(lowEv.driverGuidance.guidanceStatus).toBe('SUPPRESSED_INSUFFICIENT_EVIDENCE');
    expect(lowEv.driverGuidance.driverFacingAdvisoryKmh).toBeNull();
  });

  it('Phase 0: password hashing and HMAC-SHA256 JWT tokens verify cleanly and reject tampering', () => {
    const hash = hashPassword('SpeedTwin#2027!');
    expect(verifyPassword('SpeedTwin#2027!', hash)).toBe(true);
    expect(verifyPassword('WrongPassword', hash)).toBe(false);

    const token = signAuthToken({ sub: 'user-1', email: 'eng@tn.gov.in', role: 'engineer', name: 'TN Engineer' });
    const decoded = verifyAuthToken(token);
    expect(decoded.email).toBe('eng@tn.gov.in');
    expect(decoded.role).toBe('engineer');

    const tampered = `${token.slice(0, -4)}AAAA`;
    expect(verifyAuthToken(tampered)).toBeNull();
  });

  it('Phase 0: GPS field observation validator classifies accuracy confidence tiers and rejects > 120m', () => {
    const high = validateFieldObservationRow({ observedSpeedKmh: 52, latitude: 11.92, longitude: 79.54, gpsAccuracyMetres: 12 });
    expect(high.valid).toBe(true);
    expect(high.gpsConfidenceTier).toBe('HIGH');

    const mod = validateFieldObservationRow({ observedSpeedKmh: 52, latitude: 11.92, longitude: 79.54, gpsAccuracyMetres: 45 });
    expect(mod.valid).toBe(true);
    expect(mod.gpsConfidenceTier).toBe('MODERATE');

    const low = validateFieldObservationRow({ observedSpeedKmh: 52, latitude: 11.92, longitude: 79.54, gpsAccuracyMetres: 85 });
    expect(low.valid).toBe(true);
    expect(low.gpsConfidenceTier).toBe('LOW_PARALLEL_ROAD_RISK');

    const reject = validateFieldObservationRow({ observedSpeedKmh: 52, latitude: 11.92, longitude: 79.54, gpsAccuracyMetres: 145 });
    expect(reject.valid).toBe(false);
    expect(reject.errors).toContain('POOR_GPS_ACCURACY_GT_120M');
  });

  it('Phase 9: generates all 7 field collection CSV templates and validates 6-state taxonomy', () => {
    expect(VALIDATION_STATUS_TAXONOMY).toHaveLength(6);
    const types = ['speeds', 'gps_journeys', 'road_geometry', 'signs', 'night_visibility', 'crashes', 'intervention_outcomes'];
    for (const t of types) {
      const out = generateFieldCsvTemplate(t);
      expect(out.filename).toContain(t);
      expect(out.csv.split('\n').length).toBeGreaterThanOrEqual(2);
    }
    expect(() => generateFieldCsvTemplate('nonexistent_type')).toThrow();
  });
});
