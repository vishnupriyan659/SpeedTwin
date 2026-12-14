import { env } from '../../config/env.js';

/**
 * Data Availability & Coverage Gate (Sections 8 & 9)
 * Evaluates all 8 dataset dimensions and computes adaptive Evidence Tier (0, 1, or 2).
 */
export function evaluateDataCoverageGate({
  osmFeatures = {},
  segments = [],
  speedObservations = [],
  trafficAnchors = [],
  mapillaryStatus = null,
  hasExternalBuildings = false,
  hasReferenceValidation = false
}) {
  const hasHighway = (osmFeatures.primaryHighways?.length || 0) > 0 || segments.length > 0;
  const buildingCount = osmFeatures.buildings?.length || 0;
  const institutionCount = (osmFeatures.schools?.length || 0) + (osmFeatures.hospitals?.length || 0);

  const segmentsWithPostedLimit = segments.filter((s) => s.infrastructure?.postedSpeedKmh != null).length;
  const postedCoverageRatio = segments.length > 0 ? segmentsWithPostedLimit / segments.length : 0;

  const realSpeedObs = speedObservations.filter(
    (o) => o.acceptedForAnalysis && o.provenanceStatus === 'OBSERVED'
  );
  const syntheticSpeedObs = speedObservations.filter(
    (o) => o.acceptedForAnalysis && o.provenanceStatus === 'SYNTHETIC'
  );

  const segmentsWithRealObs = new Set(realSpeedObs.map((o) => String(o.segmentId))).size;
  const speedSegCoverage = segments.length > 0 ? segmentsWithRealObs / segments.length : 0;

  const roadNetwork = hasHighway ? 'AVAILABLE' : 'UNAVAILABLE';
  const buildingFootprints =
    buildingCount >= 40 || hasExternalBuildings
      ? 'AVAILABLE'
      : buildingCount > 0
        ? 'PARTIALLY_AVAILABLE'
        : 'UNAVAILABLE';
  const institutions =
    institutionCount >= 2 ? 'AVAILABLE' : institutionCount === 1 ? 'PARTIALLY_AVAILABLE' : 'UNAVAILABLE';

  const streetImagery =
    mapillaryStatus?.status ||
    (env.MAPILLARY_ACCESS_TOKEN ? 'UNAVAILABLE' : 'REQUIRES_CONFIGURATION');

  const postedSpeedLimits =
    postedCoverageRatio >= 0.7
      ? 'AVAILABLE'
      : postedCoverageRatio > 0
        ? 'PARTIALLY_AVAILABLE'
        : 'UNAVAILABLE';

  const trafficVolume =
    trafficAnchors.length >= 2
      ? 'AVAILABLE'
      : trafficAnchors.length === 1
        ? 'PARTIALLY_AVAILABLE'
        : 'UNAVAILABLE';

  const operatingSpeeds =
    realSpeedObs.length >= 100 && speedSegCoverage >= 0.5
      ? 'AVAILABLE'
      : realSpeedObs.length > 0
        ? 'PARTIALLY_AVAILABLE'
        : 'UNAVAILABLE';

  const independentValidation = hasReferenceValidation ? 'AVAILABLE' : 'PARTIALLY_AVAILABLE';

  // Determine Adaptive Evidence Tier (Section 8)
  let evidenceTier = 0;
  if (operatingSpeeds === 'AVAILABLE' && (trafficVolume !== 'UNAVAILABLE' || postedSpeedLimits !== 'UNAVAILABLE')) {
    evidenceTier = 2;
  } else if (
    realSpeedObs.length > 0 ||
    trafficAnchors.length > 0 ||
    streetImagery === 'AVAILABLE'
  ) {
    evidenceTier = 1;
  }

  const weights = {
    AVAILABLE: 1.0,
    PARTIALLY_AVAILABLE: 0.55,
    REQUIRES_CONFIGURATION: 0.0,
    UNAVAILABLE: 0.0
  };

  const dims = [
    roadNetwork,
    buildingFootprints,
    institutions,
    streetImagery,
    postedSpeedLimits,
    trafficVolume,
    operatingSpeeds,
    independentValidation
  ];
  const overallCompleteness =
    Math.round((dims.reduce((acc, s) => acc + (weights[s] ?? 0), 0) / dims.length) * 100) / 100;

  const feasibilityNotes = [];
  if (roadNetwork === 'AVAILABLE') {
    feasibilityNotes.push('100m highway geometry segmentation and curvature analysis are fully supported.');
  }
  if (buildingFootprints !== 'UNAVAILABLE') {
    feasibilityNotes.push(
      `Roadside settlement transition and building density screening active (${buildingCount} mapped footprints).`
    );
  } else {
    feasibilityNotes.push(
      'Sparse building footprint coverage: settlement classification may under-detect unmapped rural hamlets (flagged for verification).'
    );
  }

  if (operatingSpeeds === 'UNAVAILABLE') {
    if (syntheticSpeedObs.length > 0) {
      feasibilityNotes.push(
        `SYNTHETIC DEMO MODE notice: ${syntheticSpeedObs.length} synthetic probe points loaded for pipeline demonstration. Real vehicle operating speeds remain UNOBSERVED.`
      );
    } else {
      feasibilityNotes.push(
        'No real operating-speed observations uploaded: Tier 0 context-only screening active; speed-dependent enforcement recommendations are withheld.'
      );
    }
  } else {
    feasibilityNotes.push(
      `Observed vehicle speed samples (${realSpeedObs.length} valid records) integrated via probabilistic fusion.`
    );
  }

  if (postedSpeedLimits !== 'AVAILABLE') {
    feasibilityNotes.push(
      'Official posted speed-limit tags are incomplete in OSM; missing posted limits are left null rather than arbitrarily invented.'
    );
  }

  return {
    evidenceTier,
    tierLabel:
      evidenceTier === 2
        ? 'Tier 2 — Observed Mobility Data'
        : evidenceTier === 1
          ? 'Tier 1 — Enhanced Evidence'
          : 'Tier 0 — Open Geospatial Data',
    overallCompleteness,
    roadNetwork,
    buildingFootprints,
    institutions,
    streetImagery,
    postedSpeedLimits,
    trafficVolume,
    operatingSpeeds,
    independentValidation,
    syntheticObservationCount: syntheticSpeedObs.length,
    realObservationCount: realSpeedObs.length,
    feasibilityNotes,
    contextOnlyScreeningAllowed: hasHighway
  };
}
