import mongoose from 'mongoose';

/**
 * SpeedTwin V10 — Phases 1, 2 & 3: Destination-Based Navigation, Dynamic Route Safety Segmentation
 * and Route-Aware Live Navigation Session Models.
 */

const geocodeCacheSchema = new mongoose.Schema(
  {
    cacheKey: { type: String, required: true, unique: true, index: true },
    queryType: { type: String, enum: ['GEOCODE', 'AUTOCOMPLETE', 'REVERSE'], required: true },
    provider: { type: String, required: true },
    payload: { type: mongoose.Schema.Types.Mixed, required: true },
    expiresAt: { type: Date, required: true, index: true }
  },
  { timestamps: true }
);

const navigationRouteSchema = new mongoose.Schema(
  {
    routeId: { type: String, required: true, unique: true, index: true },
    cacheKey: { type: String, index: true },
    provider: {
      type: String,
      enum: ['TOMTOM_ROUTING_V1', 'OSRM_PUBLIC_DRIVING'],
      required: true
    },
    dataClassification: { type: String, default: 'LIVE_EXTERNAL_DATA' },
    vehicleCategory: {
      type: String,
      enum: ['car', 'motorcycle', 'bus', 'truck'],
      default: 'car'
    },
    origin: {
      label: { type: String, required: true },
      latitude: { type: Number, required: true },
      longitude: { type: Number, required: true }
    },
    destination: {
      label: { type: String, required: true },
      latitude: { type: Number, required: true },
      longitude: { type: Number, required: true }
    },
    totalDistanceMetres: { type: Number, required: true },
    totalDistanceKm: { type: Number, required: true },
    estimatedDurationSeconds: { type: Number, required: true },
    estimatedDurationMinutes: { type: Number, required: true },
    trafficDelaySeconds: { type: Number, default: 0 },
    geometry: {
      type: { type: String, enum: ['LineString'], default: 'LineString' },
      coordinates: { type: [[Number]], required: true } // [lng, lat]
    },
    bbox: { type: [Number], default: [] }, // [minLng, minLat, maxLng, maxLat]
    instructions: [
      {
        index: { type: Number },
        text: { type: String },
        maneuverType: { type: String },
        routeOffsetMetres: { type: Number },
        distanceToNextMetres: { type: Number },
        roadName: { type: String, default: '' },
        location: { type: [Number], default: [] } // [lng, lat]
      }
    ],
    alternativesSummary: [{ type: mongoose.Schema.Types.Mixed }],
    // Phase 3: Genuine provider-returned alternative routes & normalized safety comparison
    routeVersion: { type: Number, default: 1 },
    alternatives: [{ type: mongoose.Schema.Types.Mixed }],
    alternativeComparison: { type: mongoose.Schema.Types.Mixed, default: null },
    trafficFlowSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    trafficFlowSnapshots: [{ type: mongoose.Schema.Types.Mixed }],
    trafficIncidents: [{ type: mongoose.Schema.Types.Mixed }],
    enrichmentSources: [{ type: mongoose.Schema.Types.Mixed }],
    calculationLatencyMs: { type: Number, default: null },
    analysisLatencyMs: { type: Number, default: null },
    // Populated by Phase 2/3 Dynamic Route Segmentation & Hazard Discovery
    safetyAnalysisCompleted: { type: Boolean, default: false },
    safetyAnalysedAt: { type: Date, default: null },
    safetySegments: [{ type: mongoose.Schema.Types.Mixed }],
    continuousZones: [{ type: mongoose.Schema.Types.Mixed }],
    hazards: [{ type: mongoose.Schema.Types.Mixed }],
    weatherSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    solarSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    safetySummary: { type: mongoose.Schema.Types.Mixed, default: null },
    calculatedAt: { type: Date, default: Date.now },
    // Phase 3.5: Unused route cache expires in 20m; active journey route validity persists 6h
    cacheExpiresAt: { type: Date, default: () => new Date(Date.now() + 20 * 60 * 1000) },
    expiresAt: { type: Date, required: true }
  },
  { timestamps: true }
);

navigationRouteSchema.index({ geometry: '2dsphere' });

const navigationSessionSchema = new mongoose.Schema(
  {
    sessionCode: { type: String, required: true, unique: true, index: true },
    anonymousSessionId: { type: String, required: true, index: true },
    routeId: { type: String, required: true, index: true },
    routeVersion: { type: Number, default: 1 },
    mode: {
      type: String,
      enum: ['LIVE_GPS_MODE', 'RECORDED_JOURNEY_REPLAY', 'SIMULATED_DEMONSTRATION_MODE'],
      default: 'LIVE_GPS_MODE'
    },
    journeySourceType: {
      type: String,
      enum: ['LIVE_GPS', 'RECORDED_JOURNEY', 'SIMULATED_JOURNEY'],
      default: 'LIVE_GPS'
    },
    isEmpiricalEligible: { type: Boolean, default: false },
    preferredLanguage: { type: String, enum: ['en-IN', 'ta-IN'], default: 'en-IN' },
    vehicleCategory: {
      type: String,
      enum: ['car', 'motorcycle', 'bus', 'truck'],
      default: 'car'
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'PAUSED', 'ARRIVED', 'COMPLETED', 'STOPPED', 'ENDED'],
      default: 'ACTIVE'
    },
    consentGranted: { type: Boolean, default: false },
    persistHistoryConsented: { type: Boolean, default: false },
    activeSegmentIndex: { type: Number, default: 0 },
    activeSegmentCode: { type: String, default: null },
    distanceTravelledMetres: { type: Number, default: 0 },
    remainingDistanceMetres: { type: Number, default: null },
    remainingEtaSeconds: { type: Number, default: null },
    consecutiveDeviationCount: { type: Number, default: 0 },
    deviationDetected: { type: Boolean, default: false },
    replayCursorIndex: { type: Number, default: 0 },
    lastFix: { type: mongoose.Schema.Types.Mixed, default: null },
    lastMatchState: { type: mongoose.Schema.Types.Mixed, default: null },
    recentAlertMap: { type: mongoose.Schema.Types.Mixed, default: {} },
    alertLifecycleMap: { type: mongoose.Schema.Types.Mixed, default: {} },
    emittedAlertCount: { type: Number, default: 0 },
    suppressedAlertCount: { type: Number, default: 0 },
    recentAlertAudit: [{ type: mongoose.Schema.Types.Mixed }],
    consentedHistory: [{ type: mongoose.Schema.Types.Mixed }],
    rerouteHistory: [{ type: mongoose.Schema.Types.Mixed }],
    lastRerouteAt: { type: Date, default: null },
    rerouteInProgress: { type: Boolean, default: false },
    startedAt: { type: Date, default: Date.now },
    lastActivityAt: { type: Date, default: Date.now },
    pausedAt: { type: Date, default: null },
    endedAt: { type: Date, default: null },
    inactivityTimeoutMinutes: { type: Number, default: 90 },
    expiresAt: { type: Date, default: () => new Date(Date.now() + 12 * 60 * 60 * 1000) }
  },
  { timestamps: true }
);

export const GeocodeCache =
  mongoose.models.GeocodeCache || mongoose.model('GeocodeCache', geocodeCacheSchema);
export const NavigationRoute =
  mongoose.models.NavigationRoute || mongoose.model('NavigationRoute', navigationRouteSchema);
export const NavigationSession =
  mongoose.models.NavigationSession || mongoose.model('NavigationSession', navigationSessionSchema);
