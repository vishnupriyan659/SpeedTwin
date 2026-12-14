/**
 * Evidence Ledger Service (Section 11)
 * Builds auditable attribute-level evidence records for each 100m road segment.
 * Strict principle: Never treat missing OSM tags as confirmed absence.
 */
export function buildSegmentEvidenceRecords({
  corridorId,
  segment,
  osmRetrievedAt = new Date(),
  speedEstimate = null
}) {
  const cf = segment.contextualFeatures || {};
  const inf = segment.infrastructure || {};
  const obsDate = osmRetrievedAt ? new Date(osmRetrievedAt) : new Date();
  const records = [];

  const pushRec = ({
    attribute,
    value,
    unit = null,
    status,
    source,
    confidence,
    processingMethod,
    knownLimitations,
    requiresVerification = false
  }) => {
    records.push({
      corridorId,
      segmentId: segment._id,
      attribute,
      value,
      unit,
      status,
      source,
      observationDate: status === 'MISSING' ? null : obsDate,
      confidence,
      processingMethod,
      knownLimitations,
      requiresVerification
    });
  };

  // 1. Road Classification
  pushRec({
    attribute: 'roadClassification',
    value: segment.roadClassification,
    status: 'OBSERVED',
    source: 'OpenStreetMap highway tag',
    confidence: 0.92,
    processingMethod: 'Direct OSM way highway classification lookup',
    knownLimitations: 'Functional administrative NH/SH gazette status may differ from OSM tag.'
  });

  // 2. Lane Count
  if (inf.laneCount != null) {
    pushRec({
      attribute: 'laneCount',
      value: inf.laneCount,
      unit: 'lanes',
      status: segment.hasTagConflict ? 'CONFLICTING' : 'OBSERVED',
      source: 'OpenStreetMap lanes tag',
      confidence: segment.hasTagConflict ? 0.4 : 0.88,
      processingMethod: 'OSM way lanes tag extraction',
      knownLimitations: 'Check whether lanes value reflects single carriageway or full dual cross-section.',
      requiresVerification: Boolean(segment.hasTagConflict)
    });
  } else {
    pushRec({
      attribute: 'laneCount',
      value: null,
      unit: 'lanes',
      status: 'MISSING',
      source: null,
      confidence: null,
      processingMethod: 'Checked OSM lanes tag (absent)',
      knownLimitations: 'Missing lanes tag is not replaced by assumed lane count without verification.',
      requiresVerification: true
    });
  }

  // 3. Median Availability
  if (inf.medianAvailable === 'YES') {
    pushRec({
      attribute: 'medianAvailable',
      value: 'YES',
      status: segment.hasTagConflict ? 'CONFLICTING' : 'OBSERVED',
      source: 'OpenStreetMap dual-carriageway / oneway / divider geometry',
      confidence: segment.hasTagConflict ? 0.45 : 0.86,
      processingMethod: 'Topological dual-way & divider tag analysis',
      knownLimitations: 'Informal median gaps or cut-throughs may not be mapped in OSM.',
      requiresVerification: Boolean(segment.hasTagConflict)
    });
  } else if (inf.medianAvailable === 'NO') {
    pushRec({
      attribute: 'medianAvailable',
      value: 'NO',
      status: 'INFERRED',
      source: 'OpenStreetMap single-carriageway bidirectional tags',
      confidence: 0.76,
      processingMethod: 'Inferred undivided cross-section from bidirectional single way',
      knownLimitations: 'Narrow kerbed median islands on single OSM ways require imagery or site check.',
      requiresVerification: segment.roadClassification === 'trunk' || segment.roadClassification === 'primary'
    });
  } else {
    pushRec({
      attribute: 'medianAvailable',
      value: null,
      status: 'MISSING',
      source: null,
      confidence: null,
      processingMethod: 'Checked OSM dual-carriageway and divider tags',
      knownLimitations: 'Cannot determine whether physical median barrier exists from single untagged way.',
      requiresVerification: true
    });
  }

  // 4. Pedestrian Separation (Critical Safe System gate)
  if (inf.pedestrianSeparation === 'CONFIRMED_PRESENT' || inf.pedestrianSeparation === 'CONFIRMED_ABSENT') {
    pushRec({
      attribute: 'pedestrianSeparation',
      value: inf.pedestrianSeparation,
      status: 'OBSERVED',
      source: 'OpenStreetMap sidewalk & barrier tags',
      confidence: 0.84,
      processingMethod: 'Explicit sidewalk/footway & physical separation tag check',
      knownLimitations: 'Encroachment or discontinuity along kerb must still be audited on site.',
      requiresVerification: false
    });
  } else {
    pushRec({
      attribute: 'pedestrianSeparation',
      value: null,
      status: 'MISSING',
      source: null,
      confidence: null,
      processingMethod: 'Checked OSM sidewalk, footway, and barrier tags (untagged)',
      knownLimitations: 'Unmapped sidewalk in OSM is NEVER treated as confirmed absence; field confirmation required.',
      requiresVerification: true
    });
  }

  // 5. Posted Speed Limit
  if (inf.postedSpeedKmh != null) {
    pushRec({
      attribute: 'postedSpeedKmh',
      value: inf.postedSpeedKmh,
      unit: 'km/h',
      status: 'OBSERVED',
      source: 'OpenStreetMap maxspeed tag',
      confidence: 0.82,
      processingMethod: 'Parsed numeric maxspeed tag',
      knownLimitations: 'Sign visibility and recent PWD/NHAI gazette updates should be verified.',
      requiresVerification: false
    });
  } else {
    pushRec({
      attribute: 'postedSpeedKmh',
      value: null,
      unit: 'km/h',
      status: 'MISSING',
      source: null,
      confidence: null,
      processingMethod: 'Checked OSM maxspeed tag (absent)',
      knownLimitations: 'SpeedTwin never assigns arbitrary legal posted limits when official sign data is missing.',
      requiresVerification: true
    });
  }

  // 6. Crossing Facility
  if (inf.crossingFacility === 'CONTROLLED' || inf.crossingFacility === 'MARKED') {
    pushRec({
      attribute: 'crossingFacility',
      value: inf.crossingFacility,
      status: 'OBSERVED',
      source: 'OpenStreetMap crossing / traffic_signals node',
      confidence: 0.85,
      processingMethod: '55m spatial match along segment centreline',
      knownLimitations: 'Paint wear and signal operation status require field check.'
    });
  } else {
    pushRec({
      attribute: 'crossingFacility',
      value: null,
      status: 'MISSING',
      source: null,
      confidence: null,
      processingMethod: 'Checked OSM highway=crossing nodes within 55m',
      knownLimitations: 'Informal pedestrian crossings or unpainted table-tops may be unmapped in OSM.',
      requiresVerification: cf.buildingCount60m >= 3 || cf.nearestSchoolDistM !== null
    });
  }

  // 7. Paved Shoulder
  if (inf.pavedShoulder === 'YES' || inf.pavedShoulder === 'NO') {
    pushRec({
      attribute: 'pavedShoulder',
      value: inf.pavedShoulder,
      status: 'OBSERVED',
      source: 'OpenStreetMap shoulder tag',
      confidence: 0.8,
      processingMethod: 'Direct shoulder tag lookup',
      knownLimitations: 'Edge drop severity requires on-site inspection.'
    });
  } else {
    pushRec({
      attribute: 'pavedShoulder',
      value: null,
      status: 'MISSING',
      source: null,
      confidence: null,
      processingMethod: 'Checked OSM shoulder tag (absent)',
      knownLimitations: 'Paved shoulder width and edge drop cannot be verified from OSM centreline alone.',
      requiresVerification: cf.buildingCount60m < 3
    });
  }

  // 8. Roadside Building Density
  pushRec({
    attribute: 'buildingDensityPerHa',
    value: cf.buildingDensityPerHa,
    unit: 'buildings/ha',
    status: cf.buildingCount120m > 0 ? 'OBSERVED' : 'INFERRED',
    source: 'OpenStreetMap building footprints (60m corridor buffer)',
    confidence: cf.buildingCount120m > 0 ? 0.83 : 0.58,
    processingMethod: 'Turf.js nearest-point buffer count & 5-bin longitudinal continuity',
    knownLimitations: 'Rural OSM building footprint completeness varies; supplementary Open Buildings import improves recall.',
    requiresVerification: cf.buildingCount120m === 0 && (cf.busStopCount100m > 0 || cf.nearestSchoolDistM !== null)
  });

  // 9. School Proximity
  pushRec({
    attribute: 'schoolProximityM',
    value: cf.nearestSchoolDistM,
    unit: 'm',
    status: cf.nearestSchoolDistM !== null ? 'OBSERVED' : 'INFERRED',
    source: cf.nearestSchoolDistM !== null ? `OpenStreetMap amenity=school (${cf.nearestSchoolName})` : 'OpenStreetMap POI scan (none within 600m)',
    confidence: cf.nearestSchoolDistM !== null ? 0.9 : 0.65,
    processingMethod: 'Euclidean/geodesic distance to mapped school polygons and nodes',
    knownLimitations: 'Unmapped rural primary schools or anganwadis require local verification; gate orientation matters.'
  });

  // 10. Operating Speed Evidence
  if (speedEstimate && speedEstimate.centralEstimateKmh != null) {
    pushRec({
      attribute: 'operatingSpeedKmh',
      value: speedEstimate.centralEstimateKmh,
      unit: 'km/h',
      status: speedEstimate.provenanceStatus,
      source:
        speedEstimate.provenanceStatus === 'SYNTHETIC'
          ? 'SYNTHETIC DEMO MODE Probe Generator (Explicitly Labelled)'
          : speedEstimate.mode === 'OBSERVED'
            ? 'Observed GPS / Spot Speed Measurements'
            : 'Bayesian Normal-Normal Context & Probe Fusion',
      confidence:
        speedEstimate.provenanceStatus === 'OBSERVED'
          ? Math.min(0.92, 0.55 + speedEstimate.sampleSize / 60)
          : speedEstimate.provenanceStatus === 'SYNTHETIC'
            ? 0.35
            : 0.52,
      processingMethod: `Mode: ${speedEstimate.mode} (n=${speedEstimate.sampleSize})`,
      knownLimitations: (speedEstimate.limitations || []).join(' '),
      requiresVerification: speedEstimate.provenanceStatus !== 'OBSERVED' || speedEstimate.sampleSize < 15
    });
  } else {
    pushRec({
      attribute: 'operatingSpeedKmh',
      value: null,
      unit: 'km/h',
      status: 'MISSING',
      source: null,
      confidence: null,
      processingMethod: 'No observed vehicle speeds or calibrated empirical regression uploaded',
      knownLimitations: 'Context-only screening performed; operating speed requires radar/GPS spot survey.',
      requiresVerification: true
    });
  }

  return records;
}

export function computeEvidenceCompleteness(evidenceRecords = []) {
  if (!evidenceRecords.length) return { completeness: 0, confidence: 0 };
  const statusWeight = {
    OBSERVED: 1.0,
    INFERRED: 0.65,
    SYNTHETIC: 0.35,
    CONFLICTING: 0.25,
    MISSING: 0.0
  };
  let totalW = 0;
  let confSum = 0;
  let confCount = 0;

  for (const rec of evidenceRecords) {
    totalW += statusWeight[rec.status] ?? 0;
    if (typeof rec.confidence === 'number') {
      confSum += rec.confidence;
      confCount += 1;
    }
  }

  const completeness = Math.round((totalW / evidenceRecords.length) * 100) / 100;
  const avgConf = confCount > 0 ? confSum / confCount : 0;
  const confidence = Math.round(completeness * avgConf * 100) / 100;
  return { completeness, confidence };
}
