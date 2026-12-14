import { describe, it, expect } from 'vitest';
import { segmentCorridorGeometry } from '../../server/src/services/geospatial/segmentationService.js';
import { classifySegmentContextRules } from '../../server/src/services/context/contextClassifier.js';
import { evaluateSafeSpeedBenchmark } from '../../server/src/services/context/benchmarkService.js';
import { buildSegmentEvidenceRecords } from '../../server/src/services/context/evidenceLedgerService.js';
import { loadCountryPack } from '../../server/src/config/countryPack.js';

describe('Geospatial Segmentation, Context, Benchmark & Evidence Ledger', () => {
  const pack = loadCountryPack('india');

  it('segments a highway LineString into ~100m segments without degenerate slivers', () => {
    const geom = {
      type: 'LineString',
      coordinates: [
        [79.540, 11.927],
        [79.546, 11.927],
        [79.552, 11.927]
      ]
    };
    const res = segmentCorridorGeometry(geom, {
      nominalLengthMetres: 100,
      corridorSlug: 'TEST1'
    });
    expect(res.segmentCount).toBeGreaterThanOrEqual(10);
    expect(res.totalLengthKm).toBeGreaterThan(1.0);
    for (const seg of res.segments) {
      expect(seg.lengthMetres).toBeGreaterThanOrEqual(38);
      expect(seg.segmentCode).toMatch(/^TEST1-S\d{3}$/);
    }
  });

  it('supports multi-label coexisting contexts and separation-gated benchmarks', () => {
    const seg = {
      roadClassification: 'primary',
      contextualFeatures: {
        nearestSchoolDistM: 65,
        nearestHospitalDistM: null,
        marketPoiCount120m: 2,
        busStopCount100m: 1,
        buildingCount60m: 9,
        frontageContinuityRatio: 0.7,
        settlementTransition: 'CORE',
        junctionCount75m: 1,
        curvatureDegPer100m: 4
      },
      infrastructure: {
        pedestrianSeparation: 'UNKNOWN',
        medianAvailable: 'NO'
      }
    };

    const ctx = classifySegmentContextRules(seg);
    expect(ctx.contexts).toContain('school_zone');
    expect(ctx.contexts).toContain('village_core');
    expect(ctx.contexts).toContain('junction');
    expect(ctx.primaryContext).toBe('school_zone');

    const benchUnsep = evaluateSafeSpeedBenchmark({ ...seg, ...ctx }, pack);
    expect(benchUnsep.candidateBenchmarkKmh).toBe(30);
    expect(benchUnsep.alternativeScenarios.ifPedestrianSeparatedKmh).toBe(40);
    expect(benchUnsep.missingAttributes).toContain('pedestrianSeparation');

    const benchSep = evaluateSafeSpeedBenchmark(
      {
        ...seg,
        ...ctx,
        infrastructure: { ...seg.infrastructure, pedestrianSeparation: 'CONFIRMED_PRESENT' }
      },
      pack
    );
    expect(benchSep.candidateBenchmarkKmh).toBe(40);
  });

  it('records missing OSM attributes strictly as MISSING instead of fabricating absence', () => {
    const seg = {
      _id: '507f1f77bcf86cd799439011',
      roadClassification: 'primary',
      contextualFeatures: { buildingCount60m: 0, junctionCount75m: 0, curvatureDegPer100m: 2 },
      infrastructure: {
        laneCount: null,
        medianAvailable: 'UNKNOWN',
        pedestrianSeparation: 'UNKNOWN',
        footpathAvailable: 'UNKNOWN',
        crossingFacility: 'UNKNOWN',
        pavedShoulder: 'UNKNOWN',
        postedSpeedKmh: null
      }
    };
    const records = buildSegmentEvidenceRecords({
      corridorId: '507f1f77bcf86cd799439012',
      segment: seg
    });
    const posted = records.find((r) => r.attribute === 'postedSpeedKmh');
    const pedSep = records.find((r) => r.attribute === 'pedestrianSeparation');
    expect(posted.status).toBe('MISSING');
    expect(posted.value).toBeNull();
    expect(pedSep.status).toBe('MISSING');
  });
});
