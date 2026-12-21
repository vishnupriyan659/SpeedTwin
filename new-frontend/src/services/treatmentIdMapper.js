/**
 * Shared Frontend Concept <-> Backend Country-Pack Treatment ID Mapper
 *
 * Bridges SpeedTwin UI planning concepts (`concept-*`) with canonical backend
 * treatment IDs (`TRT_*` in `country-packs/india.json` and `GET /api/interventions`).
 */

import { isBackendConfigured, speedtwinApi } from './speedtwinApiClient.js';

export const CONCEPT_TO_BACKEND_TREATMENT_ID = {
  'concept-speed-zones': 'TRT_SPEED_LIMIT_REVIEW',
  'concept-speed-feedback': 'TRT_ENFORCEMENT_PATROL_SURVEY',
  'concept-gateway-treatments': 'TRT_GATEWAY_TREATMENT',
  'concept-traffic-calming': 'TRT_RUMBLE_STRIPS',
  'concept-speed-transitions': 'TRT_GATEWAY_TREATMENT',
  'concept-ped-separation': 'TRT_PHYSICAL_PED_SEPARATION',
  'concept-crossing-facilities': 'TRT_PED_CROSSING',
  'concept-shoulder-improvements': 'TRT_PAVED_SHOULDERS',
  'concept-median-provision': 'TRT_MEDIAN_IMPROVEMENT',
  'concept-junction-improvements': 'TRT_JUNCTION_VISIBILITY',
  'concept-virtual-checkpoints': 'TRT_ENFORCEMENT_PATROL_SURVEY',
  'concept-targeted-monitoring': 'TRT_ENFORCEMENT_PATROL_SURVEY',
  'concept-enforcement-planning': 'TRT_ENFORCEMENT_PATROL_SURVEY',
  'concept-compliance-assessment': 'TRT_ENFORCEMENT_PATROL_SURVEY',
  'concept-missing-sign-verification': 'TRT_SIGN_REPLACEMENT_CLEARANCE',
  'concept-school-warning-signs': 'TRT_SCHOOL_SIGNAGE',
  'concept-curve-warnings': 'TRT_ROADSIDE_BARRIER',
  'concept-speed-limit-review': 'TRT_SPEED_LIMIT_REVIEW',
  'concept-directional-signage': 'TRT_SIGN_REPLACEMENT_CLEARANCE',
  'concept-lighting-assessments': 'TRT_SOLAR_JUNCTION_LIGHTING',
  'concept-reflective-delineators': 'TRT_NIGHT_CHEVRONS_DELINEATORS',
  'concept-road-markings': 'TRT_ROAD_MARKINGS',
  'concept-visibility-verification': 'TRT_NIGHT_CHEVRONS_DELINEATORS',
  'concept-night-inspection-priorities': 'TRT_SOLAR_JUNCTION_LIGHTING',
};

/**
 * Converts a mixed list of UI `concept-*` IDs and/or canonical `TRT_*` IDs into
 * deduplicated canonical backend `TRT_*` treatment IDs.
 */
export function mapConceptIdsToBackendTreatments(ids = []) {
  const mapped = [];
  for (const raw of ids || []) {
    const id = String(raw || '').trim();
    if (!id) continue;
    if (id.startsWith('TRT_')) {
      mapped.push(id);
    } else if (CONCEPT_TO_BACKEND_TREATMENT_ID[id]) {
      mapped.push(CONCEPT_TO_BACKEND_TREATMENT_ID[id]);
    }
  }
  return Array.from(new Set(mapped));
}

let cachedInterventionsPromise = null;

/**
 * Fetches and caches the canonical intervention catalogue from `GET /api/interventions`.
 */
export async function fetchBackendInterventionCatalogue(forceRefresh = false) {
  if (!isBackendConfigured()) {
    return { ok: false, treatments: [], error: 'Backend not configured.' };
  }
  if (!forceRefresh && cachedInterventionsPromise) {
    return cachedInterventionsPromise;
  }
  cachedInterventionsPromise = speedtwinApi.strategy
    .interventions()
    .then((res) => {
      if (!res.ok) {
        cachedInterventionsPromise = null;
        return { ok: false, treatments: [], error: res.error || 'Failed to load interventions.' };
      }
      const list = Array.isArray(res.data?.interventions)
        ? res.data.interventions
        : Array.isArray(res.data?.treatments)
          ? res.data.treatments
          : [];
      return { ok: true, treatments: list, error: null };
    })
    .catch((err) => {
      cachedInterventionsPromise = null;
      return { ok: false, treatments: [], error: err?.message || 'Failed to load interventions.' };
    });
  return cachedInterventionsPromise;
}
