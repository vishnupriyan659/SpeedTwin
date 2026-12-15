/**
 * Actual Posted Speed-Limit Retrieval & Provenance Service (Section 8)
 *
 * Strictly distinguishes:
 *  - AUTHORITY_VERIFIED_LIMIT
 *  - FIELD_VERIFIED_LIMIT
 *  - OSM_RECORDED_LIMIT
 *  - STATUTORY_DEFAULT_CANDIDATE (reference only — never presented as verified legal limit)
 *  - CONFLICTING_LIMIT
 *  - UNKNOWN_LIMIT
 */

export function parseRawMaxSpeedValue(raw) {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim().toLowerCase();
  if (!s || s === 'none' || s === 'signals' || s === 'variable') return null;

  const match = s.match(/^(\d+(?:\.\d+)?)\s*(mph|km\/h|kmh|kph)?$/i) || s.match(/(\d+)/);
  if (!match) return null;
  let val = Number(match[1]);
  if (!Number.isFinite(val) || val < 5 || val > 180) return null;
  if (s.includes('mph')) {
    val = Math.round(val * 1.60934);
  }
  return Math.round(val);
}

export function extractPostedSpeedLimitInfo(
  tags = {},
  {
    roadClassification = 'primary',
    travelDirection = 'BOTH', // 'FORWARD' | 'BACKWARD' | 'BOTH'
    verifiedOverride = null,
    countryPack = null,
    osmRetrievedAt = null
  } = {}
) {
  // 1. Check Authority-Verified or Field-Verified override first
  if (verifiedOverride && verifiedOverride.maxspeedKmh != null) {
    return {
      roadKey: tags.osmId || verifiedOverride.roadKey || 'unknown',
      maxspeedKmh: Number(verifiedOverride.maxspeedKmh),
      maxspeedRaw: String(verifiedOverride.maxspeedKmh),
      forwardKmh: verifiedOverride.forwardKmh ?? null,
      backwardKmh: verifiedOverride.backwardKmh ?? null,
      conditionalRaw: verifiedOverride.conditionalRaw || null,
      vehicleLimits: verifiedOverride.vehicleLimits || {},
      source: verifiedOverride.sourceTag || 'Official / Field Verification Record',
      provenanceClass: verifiedOverride.provenanceClass || 'FIELD_VERIFIED_LIMIT',
      verificationStatus: verifiedOverride.verificationStatus || 'VERIFIED',
      confidence: verifiedOverride.confidence ?? 0.95,
      direction: travelDirection,
      observationDate: verifiedOverride.observationDate || new Date().toISOString(),
      statutoryReferenceCandidate: null,
      explanation: `Verified posted limit (${verifiedOverride.maxspeedKmh} km/h) from ${verifiedOverride.sourceTag || 'official/field audit'}.`
    };
  }

  // 2. Parse OpenStreetMap speed-limit tags
  const baseLimit = parseRawMaxSpeedValue(tags.maxspeed);
  const fwdLimit = parseRawMaxSpeedValue(tags['maxspeed:forward']);
  const bwdLimit = parseRawMaxSpeedValue(tags['maxspeed:backward']);
  const conditionalRaw = tags['maxspeed:conditional'] || null;
  const sourceMaxspeed = tags['source:maxspeed'] || tags['maxspeed:source'] || null;

  const vehicleLimits = {};
  for (const k of ['maxspeed:hgv', 'maxspeed:bus', 'maxspeed:motorcycle', 'maxspeed:motorcar']) {
    const parsed = parseRawMaxSpeedValue(tags[k]);
    if (parsed != null) vehicleLimits[k.replace('maxspeed:', '')] = parsed;
  }

  const implausibleConflict =
    (baseLimit != null && roadClassification === 'residential' && baseLimit > 80) ||
    (fwdLimit != null && bwdLimit != null && fwdLimit !== bwdLimit && travelDirection === 'BOTH');

  let selectedLimit = null;
  if (travelDirection === 'FORWARD' && fwdLimit != null) selectedLimit = fwdLimit;
  else if (travelDirection === 'BACKWARD' && bwdLimit != null) selectedLimit = bwdLimit;
  else if (baseLimit != null) selectedLimit = baseLimit;
  else if (fwdLimit != null && bwdLimit == null) selectedLimit = fwdLimit;
  else if (bwdLimit != null && fwdLimit == null) selectedLimit = bwdLimit;

  if (implausibleConflict) {
    return {
      roadKey: tags.osmId || 'unknown',
      maxspeedKmh: selectedLimit,
      maxspeedRaw: tags.maxspeed || null,
      forwardKmh: fwdLimit,
      backwardKmh: bwdLimit,
      conditionalRaw,
      vehicleLimits,
      source: sourceMaxspeed || 'OpenStreetMap maxspeed tags',
      provenanceClass: 'CONFLICTING_LIMIT',
      verificationStatus: 'CONFLICTING_REQUIRES_SIGN_CHECK',
      confidence: 0.35,
      direction: travelDirection,
      observationDate: osmRetrievedAt || null,
      statutoryReferenceCandidate: buildStatutoryNote(roadClassification, countryPack),
      explanation:
        'Directional or classification conflict in OSM maxspeed tags; roadside sign verification required before legal enforcement interpretation.'
    };
  }

  if (selectedLimit != null) {
    return {
      roadKey: tags.osmId || 'unknown',
      maxspeedKmh: selectedLimit,
      maxspeedRaw: tags.maxspeed || tags['maxspeed:forward'] || tags['maxspeed:backward'] || String(selectedLimit),
      forwardKmh: fwdLimit,
      backwardKmh: bwdLimit,
      conditionalRaw,
      vehicleLimits,
      source: sourceMaxspeed ? `OpenStreetMap (${sourceMaxspeed})` : 'OpenStreetMap maxspeed tag',
      provenanceClass: 'OSM_RECORDED_LIMIT',
      verificationStatus: 'OSM_TAG_UNVERIFIED_IN_FIELD',
      confidence: sourceMaxspeed ? 0.8 : 0.72,
      direction: travelDirection,
      observationDate: osmRetrievedAt || null,
      statutoryReferenceCandidate: buildStatutoryNote(roadClassification, countryPack),
      explanation: `OSM recorded maxspeed = ${selectedLimit} km/h${conditionalRaw ? ` (conditional: ${conditionalRaw})` : ''}. Verify physical roadside signage.`
    };
  }

  // 3. No recorded limit — return UNKNOWN_LIMIT (never invent a legal limit!)
  const statutoryCandidate = buildStatutoryNote(roadClassification, countryPack);
  return {
    roadKey: tags.osmId || 'unknown',
    maxspeedKmh: null,
    maxspeedRaw: null,
    forwardKmh: null,
    backwardKmh: null,
    conditionalRaw,
    vehicleLimits,
    source: null,
    provenanceClass: 'UNKNOWN_LIMIT',
    verificationStatus: 'MISSING_ON_OSM_AND_OFFICIAL_LEDGER',
    confidence: 0,
    direction: travelDirection,
    observationDate: null,
    statutoryReferenceCandidate: statutoryCandidate,
    explanation:
      'No posted speed limit recorded in OSM or verified local gazette. Posted speed limit is unknown and is never invented.'
  };
}

function buildStatutoryNote(roadClassification, countryPack) {
  const meta = countryPack?.roadClassifications?.[roadClassification];
  if (!meta) return null;
  return {
    provenanceClass: 'STATUTORY_DEFAULT_CANDIDATE',
    dividedCarMaxKmh: meta.statutoryCarMaxKmh,
    undividedCarMaxKmh: meta.statutoryUndividedMaxKmh,
    reference: meta.statutoryReference,
    verificationStatus: meta.verificationStatus,
    caveat:
      'Reference statutory framework only; local State PWD / NHAI speed notifications and erected roadside signs prevail.'
  };
}
