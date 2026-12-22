import { describe, it, expect } from 'vitest';
import {
  loadManifestFile,
  computeLocalFileIntegrity
} from '../../server/src/services/v11/datasetRegistryService.js';
import {
  matchSegmentToOsmWays,
  DEFAULT_GEOSPATIAL_MATCH_POLICY
} from '../../server/src/services/v11/ruralRoadEnrichmentService.js';
import {
  buildHistoricalWeatherAndNightChecklistReport,
  generateCitKundrathurStudentCsvTemplate,
  MORTH_TAMIL_NADU_CONTEXTUAL_EVIDENCE
} from '../../server/src/services/v11/phase2DomainDataService.js';

describe('SpeedTwin V11 Phase 2 — Dataset Manifest, Parallel-Road Rejection & Weather Unit Suite', () => {
  it('loads reproducible Phase 2 dataset manifest and verifies SHA-256 integrity of all locally downloaded open datasets', () => {
    const manifest = loadManifestFile();
    expect(manifest.datasets.length).toBeGreaterThanOrEqual(15);

    const downloaded = manifest.datasets.filter((d) => d.localCachePath);
    expect(downloaded.length).toBeGreaterThanOrEqual(8);
    for (const d of downloaded) {
      const check = computeLocalFileIntegrity(d.localCachePath);
      expect(check.exists, `${d.datasetId} missing at ${d.localCachePath}`).toBe(true);
      expect(check.fileChecksumSha256).toMatch(/^[a-f0-9]{64}$/);
      expect(check.fileSizeBytes).toBeGreaterThan(100);
    }

    // International GTSRB must never be marked directly usable for Indian validation
    const gtsrb = manifest.datasets.find((d) => d.datasetId === 'DS-GTSRB-BENCHMARK');
    expect(gtsrb.classification).toBe('INCOMPATIBLE_WITH_VALIDATION');
  });

  it('rejects adjacent parallel service roads and perpendicular cross-streets during geospatial enrichment matching', () => {
    const segment = {
      segmentCode: 'NH332K-S010',
      roadClassification: 'primary',
      highwayName: 'Villupuram - Puducherry Saalai',
      osmWayIds: ['way/100'],
      centroid: { coordinates: [79.545, 11.927] },
      geometry: {
        type: 'LineString',
        coordinates: [
          [79.5445, 11.927],
          [79.5455, 11.927]
        ]
      }
    };

    // 1. Parallel service road 14m north (0.000126 deg lat)
    const parallelServiceRoad = {
      osmId: 'way/999',
      highway: 'service',
      name: 'Side Access Lane',
      surface: 'unpaved',
      coordinates: [
        [79.5445, 11.927126],
        [79.5455, 11.927126]
      ]
    };

    // 2. Perpendicular cross-street intersecting midpoint (90 deg bearing delta)
    const crossStreet = {
      osmId: 'way/888',
      highway: 'secondary',
      name: 'Village Cross Road',
      surface: 'concrete',
      coordinates: [
        [79.545, 11.9265],
        [79.545, 11.9275]
      ]
    };

    // 3. True matching primary highway way
    const matchingMainWay = {
      osmId: 'way/100',
      highway: 'primary',
      name: 'Villupuram - Puducherry Saalai',
      surface: 'asphalt',
      lanes: 2,
      coordinates: [
        [79.5444, 11.927],
        [79.5456, 11.927]
      ]
    };

    // Without main way: both parallel service road & perpendicular cross-street must be rejected!
    const onlyBad = matchSegmentToOsmWays(segment, [parallelServiceRoad, crossStreet], DEFAULT_GEOSPATIAL_MATCH_POLICY);
    expect(onlyBad.matched).toBe(false);
    expect(onlyBad.rejectedParallelCandidates).toBe(1);
    expect(onlyBad.rejectedBearingCandidates).toBe(1);

    // With main way present: exact match selected with high confidence
    const withGood = matchSegmentToOsmWays(
      segment,
      [parallelServiceRoad, crossStreet, matchingMainWay],
      DEFAULT_GEOSPATIAL_MATCH_POLICY
    );
    expect(withGood.matched).toBe(true);
    expect(withGood.bestWay.osmId).toBe('way/100');
    expect(withGood.bestWay.surface).toBe('asphalt');
    expect(withGood.matchingConfidence).toBeGreaterThanOrEqual(0.8);
  });

  it('loads real Open-Meteo ERA5 30-day weather archive with strict reanalysis caveats, MoRTH state context, and isolated CIT student template', () => {
    const weather = buildHistoricalWeatherAndNightChecklistReport();
    expect(weather.available).toBe(true);
    expect(weather.licence).toContain('CC BY 4.0');
    expect(weather.measurementOrModelStatus).toBe('METEOROLOGICAL_REANALYSIS_MODEL');
    expect(weather.corridors.length).toBe(2);
    expect(weather.corridors[0].hourlyObservationCount).toBe(720);
    expect(weather.nightVisibilityFieldInspectionChecklist.length).toBeGreaterThanOrEqual(4);

    // MoRTH state aggregate must stay strictly contextual
    expect(MORTH_TAMIL_NADU_CONTEXTUAL_EVIDENCE.evidenceCategory).toBe('CONTEXTUAL_EVIDENCE_ONLY');
    expect(MORTH_TAMIL_NADU_CONTEXTUAL_EVIDENCE.annualFigures.length).toBe(2);

    // CIT Kundrathur student template isolated from NH-332/SH-58
    const cit = generateCitKundrathurStudentCsvTemplate();
    expect(cit.pilotScope).toBe('CIT_KUNDRATHUR_STUDENT_PILOT');
    expect(cit.csv).toContain('CIT_KUNDRATHUR_STUDENT_PILOT');
    expect(cit.csv).toContain('DEMONSTRATION_FIXTURE');
  });
});
