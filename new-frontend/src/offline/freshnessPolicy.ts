/**
 * SpeedTwin V11 — Phase 4: Offline Data Freshness & Expiry Policy Manager
 *
 * Enforces source-specific retention, staleness labeling, and suppression rules
 * across all 8 offline data categories without inventing universal expiry limits.
 * Protects active offline journeys from unexpected package auto-deletion.
 */

export type OfflineDataCategory =
  | 'STATIC_GEOMETRY'
  | 'MAPPED_INFRASTRUCTURE'
  | 'VERIFIED_REGULATORY_DATA'
  | 'HISTORICAL_TRAFFIC'
  | 'LIVE_TRAFFIC'
  | 'WEATHER'
  | 'INCIDENT'
  | 'USER_OBSERVATION';

export type FreshnessStatus =
  | 'FRESH'
  | 'STALE_USABLE_WITH_WARNING'
  | 'EXPIRED_REFRESH_RECOMMENDED'
  | 'SUPPRESSED_UNAVAILABLE_OFFLINE';

export interface CategoryFreshnessRule {
  category: OfflineDataCategory;
  offlinePermitted: boolean;
  recommendedMaxAgeHours: number;
  hardSuppressionHours: number | null;
  basis: string;
}

export const OFFLINE_FRESHNESS_POLICY_VERSION = 'speedtwin-v11-freshness-1.0.0';

export const OFFLINE_FRESHNESS_RULES: Record<OfflineDataCategory, CategoryFreshnessRule> = {
  STATIC_GEOMETRY: {
    category: 'STATIC_GEOMETRY',
    offlinePermitted: true,
    recommendedMaxAgeHours: 720, // 30 days
    hardSuppressionHours: null,
    basis: 'OSM ODbL 1.0 rural highway geometry changes slowly; monthly refresh recommended.',
  },
  MAPPED_INFRASTRUCTURE: {
    category: 'MAPPED_INFRASTRUCTURE',
    offlinePermitted: true,
    recommendedMaxAgeHours: 336, // 14 days
    hardSuppressionHours: 1440, // 60 days
    basis: 'Mapped schools, villages, crossings, junctions and speed breakers need bi-weekly refresh.',
  },
  VERIFIED_REGULATORY_DATA: {
    category: 'VERIFIED_REGULATORY_DATA',
    offlinePermitted: true,
    recommendedMaxAgeHours: 168, // 7 days
    hardSuppressionHours: 720, // 30 days
    basis: 'Verified posted speed limits remain informative locally but require periodic re-confirmation.',
  },
  HISTORICAL_TRAFFIC: {
    category: 'HISTORICAL_TRAFFIC',
    offlinePermitted: true,
    recommendedMaxAgeHours: 720, // 30 days
    hardSuppressionHours: 2160, // 90 days
    basis: 'Aggregated historical speed statistics provide context only, never live congestion.',
  },
  LIVE_TRAFFIC: {
    category: 'LIVE_TRAFFIC',
    offlinePermitted: false,
    recommendedMaxAgeHours: 0.05, // 3 min
    hardSuppressionHours: 0.25, // 15 min
    basis: 'Live probe speeds are transient and prohibited from offline storage under provider terms.',
  },
  WEATHER: {
    category: 'WEATHER',
    offlinePermitted: true,
    recommendedMaxAgeHours: 1,
    hardSuppressionHours: 3,
    basis: 'Open-Meteo (CC-BY 4.0) weather forecasts expire rapidly; suppressed after 3h offline.',
  },
  INCIDENT: {
    category: 'INCIDENT',
    offlinePermitted: false,
    recommendedMaxAgeHours: 0.25,
    hardSuppressionHours: 0.5,
    basis: 'Third-party live road incidents are transient and excluded from offline storage.',
  },
  USER_OBSERVATION: {
    category: 'USER_OBSERVATION',
    offlinePermitted: true,
    recommendedMaxAgeHours: 168,
    hardSuppressionHours: null,
    basis: 'Consent-granted offline field observations persist locally until confirmed server sync or explicit deletion.',
  },
};

export interface FreshnessEvaluation {
  category: OfflineDataCategory;
  status: FreshnessStatus;
  ageHours: number | null;
  usableForRealtimeDecision: boolean;
  offerRefresh: boolean;
  label: string;
  reason: string;
}

export function evaluateCategoryFreshness(
  category: OfflineDataCategory,
  savedAtIso: string | null | undefined,
  options: { isOffline?: boolean; nowMs?: number } = {}
): FreshnessEvaluation {
  const rule = OFFLINE_FRESHNESS_RULES[category];
  const isOffline = Boolean(options.isOffline);
  const nowMs = options.nowMs ?? Date.now();

  if (!rule.offlinePermitted && isOffline) {
    return {
      category,
      status: 'SUPPRESSED_UNAVAILABLE_OFFLINE',
      ageHours: null,
      usableForRealtimeDecision: false,
      offerRefresh: false,
      label: 'Unavailable offline',
      reason: rule.basis,
    };
  }

  if (!savedAtIso) {
    return {
      category,
      status: 'SUPPRESSED_UNAVAILABLE_OFFLINE',
      ageHours: null,
      usableForRealtimeDecision: false,
      offerRefresh: true,
      label: 'Timestamp unavailable',
      reason: 'Missing capture/preparation timestamp; cannot verify freshness.',
    };
  }

  const savedMs = new Date(savedAtIso).getTime();
  if (!Number.isFinite(savedMs)) {
    return {
      category,
      status: 'SUPPRESSED_UNAVAILABLE_OFFLINE',
      ageHours: null,
      usableForRealtimeDecision: false,
      offerRefresh: true,
      label: 'Invalid timestamp',
      reason: 'Unparseable timestamp; excluded from real-time decisions.',
    };
  }

  const ageHours = Math.max(0, (nowMs - savedMs) / (1000 * 60 * 60));

  if (rule.hardSuppressionHours != null && ageHours > rule.hardSuppressionHours) {
    return {
      category,
      status: 'SUPPRESSED_UNAVAILABLE_OFFLINE',
      ageHours: Number(ageHours.toFixed(2)),
      usableForRealtimeDecision: false,
      offerRefresh: true,
      label: 'Expired — suppressed',
      reason: `${category} exceeded hard suppression threshold (${rule.hardSuppressionHours}h).`,
    };
  }

  if (ageHours > rule.recommendedMaxAgeHours) {
    return {
      category,
      status: category === 'STATIC_GEOMETRY' ? 'STALE_USABLE_WITH_WARNING' : 'EXPIRED_REFRESH_RECOMMENDED',
      ageHours: Number(ageHours.toFixed(2)),
      usableForRealtimeDecision: category === 'STATIC_GEOMETRY' || category === 'MAPPED_INFRASTRUCTURE',
      offerRefresh: true,
      label: 'Stale — refresh recommended',
      reason: `${category} is ${Math.round(ageHours)}h old (recommended refresh: ${rule.recommendedMaxAgeHours}h).`,
    };
  }

  return {
    category,
    status: 'FRESH',
    ageHours: Number(ageHours.toFixed(2)),
    usableForRealtimeDecision: true,
    offerRefresh: false,
    label: 'Fresh',
    reason: `Within ${rule.recommendedMaxAgeHours}h validity policy.`,
  };
}

export function evaluatePackageFreshness(
  pkg: { preparedAt?: string; downloadedAt?: string; expiresAt?: string } | null | undefined,
  options: { isOffline?: boolean; isActiveJourney?: boolean; nowMs?: number } = {}
) {
  const nowMs = options.nowMs ?? Date.now();
  if (!pkg) {
    return {
      expired: true,
      status: 'MISSING' as const,
      canContinueActiveJourney: false,
      shouldAutoDelete: false,
      warningBanner: 'No offline package loaded.',
      categories: {},
    };
  }

  const refTs = pkg.preparedAt || pkg.downloadedAt || null;
  const expiresMs = pkg.expiresAt ? new Date(pkg.expiresAt).getTime() : null;
  const expired = Boolean(expiresMs && Number.isFinite(expiresMs) && nowMs > expiresMs);

  const categories = {
    STATIC_GEOMETRY: evaluateCategoryFreshness('STATIC_GEOMETRY', refTs, options),
    MAPPED_INFRASTRUCTURE: evaluateCategoryFreshness('MAPPED_INFRASTRUCTURE', refTs, options),
    VERIFIED_REGULATORY_DATA: evaluateCategoryFreshness('VERIFIED_REGULATORY_DATA', refTs, options),
    LIVE_TRAFFIC: evaluateCategoryFreshness('LIVE_TRAFFIC', null, { ...options, isOffline: true }),
    WEATHER: evaluateCategoryFreshness('WEATHER', refTs, options),
    INCIDENT: evaluateCategoryFreshness('INCIDENT', null, { ...options, isOffline: true }),
  };

  return {
    expired,
    status: expired ? ('EXPIRED' as const) : ('READY' as const),
    // Never auto-delete or interrupt an active journey!
    canContinueActiveJourney: true,
    shouldAutoDelete: false,
    warningBanner: expired
      ? options.isActiveJourney
        ? 'Saved route package is past its recommended refresh date. Active journey continues safely with static geometry; refresh when online.'
        : 'Saved route package has expired. Refresh online before relying on mapped infrastructure.'
      : null,
    categories,
  };
}
