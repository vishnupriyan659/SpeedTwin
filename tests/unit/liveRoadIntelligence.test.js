import { describe, it, expect } from 'vitest';
import { evaluateLiveSpeedSample } from '../../server/src/services/live/liveSpeedService.js';
import { matchGpsPointToRoads } from '../../server/src/services/live/mapMatchingService.js';
import { extractPostedSpeedLimitInfo } from '../../server/src/services/live/postedSpeedLimitService.js';
import { evaluateUpcomingRoadHazards } from '../../server/src/services/live/hazardAlertService.js';
import { classifySelectiveDecision } from '../../server/src/services/risk/dualRiskService.js';
import { loadCountryPack } from '../../server/src/config/countryPack.js';

describe('SpeedTwin v8 Live Road Intelligence Unit Suite', () => {
  const pack = loadCountryPack('india');

  it('handles missing GPS speed, GPS-derived speed, stationary drift, invalid coords, and stale timestamps', () => {
    // Invalid coordinates
    const invalid = evaluateLiveSpeedSample({ latitude: 190, longitude: 79.5, timestamp: 10000 });
    expect(invalid.qualityStatus).toBe('INVALID_COORDS');
    expect(invalid.speedKmh).toBeNull();
    expect(invalid.measurementSource).toBe('UNAVAILABLE');

    // Missing speed on single fix -> NEVER reported as 0
    const first = evaluateLiveSpeedSample({
      latitude: 11.927,
      longitude: 79.545,
      timestamp: 1000000,
      accuracyMetres: 10,
      speedMs: null
    });
    expect(first.speedKmh).toBeNull();
    expect(first.measurementSource).toBe('UNAVAILABLE');

    // Second fix ~163m east in 10 seconds -> ~58.7 km/h GPS_DISTANCE_ESTIMATE
    const second = evaluateLiveSpeedSample(
      {
        latitude: 11.927,
        longitude: 79.5465,
        timestamp: 1010000,
        accuracyMetres: 10,
        speedMs: null
      },
      { latitude: 11.927, longitude: 79.545, timestampMs: 1000000, accuracyMetres: 10, smoothedSpeedKmh: null }
    );
    expect(second.measurementSource).toBe('GPS_DISTANCE_ESTIMATE');
    expect(second.speedKmh).toBeGreaterThan(50);
    expect(second.speedKmh).toBeLessThan(68);

    // Stationary drift (<3m jitter with 15m accuracy) -> 0 km/h STATIONARY_DRIFT
    const drift = evaluateLiveSpeedSample(
      {
        latitude: 11.92701,
        longitude: 79.54651,
        timestamp: 1020000,
        accuracyMetres: 15,
        speedMs: null
      },
      { latitude: 11.927, longitude: 79.5465, timestampMs: 1010000, accuracyMetres: 15, smoothedSpeedKmh: second.smoothedSpeedKmh }
    );
    expect(drift.qualityStatus).toBe('STATIONARY_DRIFT');
    expect(drift.speedKmh).toBe(0);
    expect(drift.isStationary).toBe(true);

    // Stale non-monotonic timestamp
    const stale = evaluateLiveSpeedSample(
      { latitude: 11.9271, longitude: 79.5466, timestamp: 1005000, accuracyMetres: 10 },
      { latitude: 11.927, longitude: 79.5465, timestampMs: 1020000 }
    );
    expect(stale.qualityStatus).toBe('STALE');
  });

  it('performs road map matching and detects parallel-road ambiguity cleanly', () => {
    const mainRoad = {
      roadKey: 'way/100',
      highwayName: 'NH-332 Main Carriageway',
      roadClassification: 'trunk',
      divided: false,
      geometry: {
        type: 'LineString',
        coordinates: [
          [79.540, 11.9270],
          [79.550, 11.9270]
        ]
      }
    };
    const parallelServiceRoad = {
      roadKey: 'way/200',
      highwayName: 'Parallel Service Road',
      roadClassification: 'service',
      divided: false,
      geometry: {
        type: 'LineString',
        coordinates: [
          [79.540, 11.92715],
          [79.550, 11.92715]
        ]
      }
    };

    // Unambiguous snap directly on main road
    const clearMatch = matchGpsPointToRoads(
      { latitude: 11.9270, longitude: 79.545, accuracyMetres: 8, headingDeg: 90 },
      [mainRoad]
    );
    expect(clearMatch.status).toBe('MATCHED');
    expect(clearMatch.selected.candidate.roadKey).toBe('way/100');

    // Equidistant between two differently named parallel roads -> ROAD_MATCH_UNCERTAIN
    const ambiguous = matchGpsPointToRoads(
      { latitude: 11.927075, longitude: 79.545, accuracyMetres: 12, headingDeg: 90 },
      [mainRoad, parallelServiceRoad]
    );
    expect(ambiguous.status).toBe('ROAD_MATCH_UNCERTAIN');
    expect(ambiguous.ambiguityReason).toMatch(/Parallel road/i);
  });

  it('resolves direction-specific OSM speed limits and never invents unknown limits', () => {
    const fwd = extractPostedSpeedLimitInfo(
      { osmId: 'way/1', 'maxspeed:forward': '60', 'maxspeed:backward': '40' },
      { roadClassification: 'primary', travelDirection: 'FORWARD', countryPack: pack }
    );
    expect(fwd.maxspeedKmh).toBe(60);
    expect(fwd.provenanceClass).toBe('OSM_RECORDED_LIMIT');

    const bwd = extractPostedSpeedLimitInfo(
      { osmId: 'way/1', 'maxspeed:forward': '60', 'maxspeed:backward': '40' },
      { roadClassification: 'primary', travelDirection: 'BACKWARD', countryPack: pack }
    );
    expect(bwd.maxspeedKmh).toBe(40);

    const unknown = extractPostedSpeedLimitInfo(
      { osmId: 'way/2' },
      { roadClassification: 'secondary', travelDirection: 'BOTH', countryPack: pack }
    );
    expect(unknown.maxspeedKmh).toBeNull();
    expect(unknown.provenanceClass).toBe('UNKNOWN_LIMIT');
  });

  it('filters upcoming hazard alerts to the matched road and forward heading', () => {
    const matchedRoad = {
      geometry: {
        type: 'LineString',
        coordinates: [
          [79.540, 11.927],
          [79.555, 11.927]
        ]
      },
      postedSpeedLimit: { maxspeedKmh: 60 }
    };
    const osmFeatures = {
      schools: [
        { osmId: 'node/1', name: 'Ahead Highway School', coordinates: [79.547, 11.9271] },
        { osmId: 'node/2', name: 'Behind School', coordinates: [79.542, 11.9271] },
        { osmId: 'node/3', name: 'Parallel Off-Road School', coordinates: [79.547, 11.930] }
      ]
    };

    const res = evaluateUpcomingRoadHazards({
      position: [79.545, 11.927],
      headingDeg: 90, // Eastbound
      matchedRoad,
      osmFeatures,
      lookAheadMetres: 450
    });

    expect(res.alerts.length).toBe(1);
    expect(res.alerts[0].title).toContain('Ahead Highway School');
  });

  it('prevents low-completeness missing-evidence segments (e.g., SH-58 33%) from falsely classifying as MONITOR', () => {
    const decision = classifySelectiveDecision({
      riskResult: {
        safetyPriorityScore: 15.2,
        evidenceCompleteness: 0.33,
        vruModule: { relativeRiskIndicator: 10 },
        openHighwayModule: { relativeRiskIndicator: 22 }
      },
      uncertaintyResult: {
        interdecileSpread: 18,
        probExceedReviewThreshold: 0,
        robustnessLabel: 'CONTESTED'
      },
      segment: {
        contexts: ['junction'],
        infrastructure: { postedSpeedKmh: null },
        speedEstimate: { provenanceStatus: 'MISSING' },
        mismatch: {}
      },
      countryPack: pack
    });

    expect(decision.decisionClass).toBe('VERIFY_FIRST');
    expect(decision.explanation).toMatch(/Missing evidence is not treated as safe/i);
  });
});
