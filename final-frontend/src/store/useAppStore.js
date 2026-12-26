import { create } from 'zustand';
import { CORRIDORS_CATALOG, previewDataAdapter } from '../adapters/previewDataAdapter.js';
import {
  DEFAULT_EXPLORE_LAYERS,
  SUPPORTED_LAYER_KEYS,
} from '../adapters/exploreNetworkAdapter.js';
import { SATELLITE_PROVIDER } from '../adapters/tileTextureLoader.js';
import { FEATURE_FLAGS } from '../config/featureFlags.js';
import {
  CONCEPT_BY_ID,
  buildSegmentBaselineScenario,
  validateBudgetINR,
  validateIndicativeCostINR,
} from '../adapters/strategyAdapter.js';
import {
  CSV_COLUMN_DEFINITIONS,
  REPORT_TEMPLATE_MAP,
  loadLocalReportHistory,
  saveLocalReportHistory,
} from '../adapters/reportsAdapter.js';
import {
  isBackendConfigured,
  registerAuthTokenGetter,
  speedtwinApi,
} from '../services/speedtwinApiClient.js';

/**
 * SpeedTwin Application Store (Zustand)
 *
 * Preserves full compatibility with existing SpeedTwin state fields:
 * - corridors, activeCorridorId, mapBundle, selectedSegmentId,
 * - loadingCorridors, loadingBundle, busyMessage, errorMessage,
 * - reviewerRole, actorName
 */
export const useAppStore = create((set, get) => ({
  // Existing SpeedTwin compatibility fields
  corridors: CORRIDORS_CATALOG,
  activeCorridorId: 'nh-332',
  mapBundle: null,
  selectedSegmentId: null,
  loadingCorridors: false,
  loadingBundle: false,
  busyMessage: '',
  errorMessage: '',
  reviewerRole: 'Senior Road Safety Engineer',
  actorName: 'Harshini K.',

  // Three genuinely different viewing modes: 'street' | 'satellite' | '3d'
  mapMode: 'street',
  hoveredSegmentId: null,
  hoverSource: null, // 'map' | 'timeline' | 'marker' | 'list' | null
  activeNav: 'home',
  colourMode: 'decision', // 6 modes
  showSafetyZones: true,
  showPois: true,
  showSchoolsHospitals: true,
  showJunctions: true,
  showLabels: true,
  labelMode: 'minimal', // 'hidden' | 'minimal' | 'detailed' | 'selected'
  labelFontSize: 11, // 10px - 16px
  autoRotate3D: false,
  workspaceCollapsed: true,
  inspectorCollapsed: false,
  decisionFilter: 'ALL',
  hoveredDecisionCategory: null,
  useSyntheticSpeedDemo: false,
  inspectorDrawerOpen: false,
  inspectorActiveTab: 'risk',
  analysisWorkspaceOpen: false,
  mobileSheetExpanded: false,
  reducedMotionOverride: false,
  customCursorEnabled: true,
  introComplete: false,
  introChromeReveal: false,
  introWordmarkDocked: false,

  // Live map camera & imagery telemetry (real values reported directly from MapLibre & Three.js tile loader)
  cameraState: {
    zoom: 13.5,
    bearing: 0,
    pitch: 0,
  },
  imageryStatus: {
    provider: SATELLITE_PROVIDER.name,
    attribution: SATELLITE_PROVIDER.attribution,
    activeTileZoom: null,
    satelliteLoadState: 'idle', // 'idle' | 'loading' | 'loaded' | 'error'
    satelliteTilesLoaded: 0,
    satelliteErrorCategory: null,
    primaryProviderNotice: null,
    elevatedTextureStatus: 'idle', // 'idle' | 'loading' | 'ready' | 'error'
    warning: null,
    retrySeq: 0,
  },

  // Camera command queue (consumed by both 2D MapLibre & 3D Three.js Digital Twin engines)
  cameraCommand: { type: 'idle', seq: 0, payload: null },

  // Persistent Explore (Corridor Explorer) state — preserved when navigating to Overview / Live Drive and returning
  explore: {
    sidebarOpen: true,
    mapMode: 'street', // 'street' | 'satellite'
    selectedCorridorId: null,
    hoveredCorridorId: null,
    comparisonIds: [],
    comparisonOpen: false,
    onboardingOpen: false,
    focusedFeature: null, // { id, title, subtitle, coords, severity, kind }
    savedCamera: null, // { center: [lon, lat], zoom, bearing, pitch }
    filters: {
      context: 'all', // 'all' | 'rural' | 'urban'
      district: 'ALL',
      highwayClass: 'ALL',
      assessmentStatus: 'ALL',
      riskCategory: 'ALL',
      evidenceBand: 'ALL',
      infrastructure: 'ALL',
      speedSignal: 'ALL',
      ruralPreset: 'all',
    },
    layers: { ...DEFAULT_EXPLORE_LAYERS },
  },

  // Persistent Analytics workspace state — preserved across secondary tabs & cross-module jumps
  analytics: {
    activeTab: 'overview', // 'overview' | 'speed' | 'risk' | 'speedguard' | 'nightsight' | 'crashes' | 'validation'
    selectedSegmentId: null,
    hoveredSegmentId: null,
    comparedSegmentIds: [],
    compareOpen: false,
    contextFilter: 'all',
    riskFilter: 'ALL',
    mapMode: 'street', // 'street' | 'satellite'
    nightScenarioMode: 'actual', // 'actual' | 'hypothetical'
    mapFocusSeq: 0,
    mapFocusTargetId: null,
  },

  // Persistent Strategy workspace state — strictly separates existing assessments,
  // manual drafts, hypothetical scenario inputs, budget assumptions, and backend results
  strategy: {
    activeTab: 'planner', // 'planner' | 'simulator' | 'budget' | 'comparison' | 'plan'
    selectedSegmentId: null,
    hoveredSegmentId: null,
    activePreviewConceptId: null,
    mapMode: 'street', // 'street' | 'satellite'
    mapLayerView: 'proposed', // 'proposed' | 'existing'
    catalogueCollapsed: false,
    highlightedCategoryId: null,
    mapFocusSeq: 0,
    mapFocusTargetId: null,

    // Manual planning drafts (local assumptions; never alters existing assessment records)
    draftInterventions: [],
    draftUndoStack: [],

    // Hypothetical Scenario Simulator state (distinct from existing assessments)
    scenario: {
      segmentId: null,
      name: 'Proposed Safety Package',
      modifications: buildSegmentBaselineScenario(null),
      selectedTreatmentIds: [],
      effectivenessPosition: 0.5,
      savedLocalDrafts: [],
      backendResult: null,
      resultStale: false,
      evaluating: false,
      error: null,
    },

    // Budget planning & optimisation state (backend-driven optimisation; persistPlan=false default)
    budget: {
      budgetINR: 2_500_000, // ₹25 lakh default
      backendOptimisation: null,
      resultStale: false,
      optimising: false,
      error: null,
    },

    // Persisted backend plans (read-only cache; never populated locally in Preview Mode)
    persistedPlans: [],
  },

  // Persistent Reports Studio state — strictly read-only consumer of Analytics & Strategy
  reports: {
    activeTab: 'studio', // 'studio' | 'exports' | 'evidence' | 'history'
    reportType: 'detailed',
    title: '',
    preparedBy: 'Harshini K.',
    organisation: '',
    sections: REPORT_TEMPLATE_MAP.detailed.defaultSections.map((s) => ({ ...s })),
    includeCharts: true,
    includeGeoIllustrations: true,
    includeSegmentTables: true,
    landscapeWideTables: false,
    riskCategories: ['PRIORITY_REVIEW', 'VERIFY_FIRST', 'MONITOR', 'CANNOT_ASSESS'],
    selectedSegmentIds: [],
    exportScope: 'entire_corridor',
    csvColumns: CSV_COLUMN_DEFINITIONS.filter((c) => c.defaultEnabled).map((c) => c.id),
    zoomPct: 95,
    fitWidth: true,
    fullscreenPreview: false,
    inspectorOpen: false,
    configSidebarCollapsed: false,
    previewResetSeq: 0,
    lastHighlightedSectionId: null,
    reopenedNotice: null,
    localHistory: loadLocalReportHistory(),
  },

  // --- V10 AUTH & ROLE-BASED ACCESS (Strictly in-memory Bearer token; NEVER localStorage/sessionStorage) ---
  auth: {
    user: null, // { id, name, email, role: 'viewer' | 'engineer' | 'police' | 'reviewer', organisation }
    accessToken: null, // Strictly in-memory only
    isAuthenticated: false,
    modalOpen: false,
    loading: false,
    error: null,
    backendConfigured: isBackendConfigured(),
  },

  // --- V10 DESTINATION NAVIGATION & LIVE DRIVE STATE ---
  navigation: {
    originQuery: 'Ambattur',
    destinationQuery: 'Tiruvallur',
    originPlace: null,
    destinationPlace: null,
    vehicleCategory: 'passenger_car',
    audioLanguage: 'en', // 'en' | 'ta'
    journeyMode: 'simulated', // 'gps' | 'replay' | 'simulated'
    activeCustomRoute: null,
    alternativeRoutes: [],
    selectedRouteIndex: 0,
    calculating: false,
    routeError: null,
  },

  // --- V10 DIGITAL TWIN & MODULE WORKING STATES ---
  digitalTwin: {
    isolatedSimulationEnabled: false,
    simulationDemoVisible: false,
    frozenBaselines: {}, // keyed by draftId / interventionId
  },

  // Actions
  initializeDashboard: async () => {
    set({ loadingCorridors: true, loadingBundle: true, errorMessage: '' });
    try {
      const corridors = await previewDataAdapter.fetchCorridors();
      const prevId = get().activeCorridorId;
      const matched = corridors.find((c) => c.id === prevId || c.slug === prevId);
      const activeId = matched?.id || corridors[0]?.id || 'nh-332';
      const bundle = await previewDataAdapter.fetchCorridorBundle(activeId);
      set((state) => ({
        corridors,
        activeCorridorId: activeId,
        mapBundle: bundle,
        selectedSegmentId: null,
        loadingCorridors: false,
        loadingBundle: false,
        cameraCommand: { type: 'fitCorridor', seq: state.cameraCommand.seq + 1, payload: null },
      }));
    } catch (err) {
      set({
        loadingCorridors: false,
        loadingBundle: false,
        errorMessage: err?.message || 'Unable to load corridor bundle.',
      });
    }
  },

  selectCorridor: async (corridorId) => {
    if (corridorId === get().activeCorridorId && get().mapBundle) return;
    const reqSeq = (get().corridorRequestSeq || 0) + 1;
    set((state) => ({
      corridorRequestSeq: reqSeq,
      loadingBundle: true,
      activeCorridorId: corridorId,
      hoveredSegmentId: null,
      hoverSource: null,
      selectedSegmentId: null,
      decisionFilter: 'ALL',
      hoveredDecisionCategory: null,
      errorMessage: '',
      analytics: {
        ...state.analytics,
        selectedSegmentId: null,
        hoveredSegmentId: null,
        comparedSegmentIds: [],
        compareOpen: false,
        mapFocusTargetId: null,
      },
      strategy: {
        ...state.strategy,
        selectedSegmentId: null,
        hoveredSegmentId: null,
        mapFocusTargetId: null,
        budget: {
          ...state.strategy.budget,
          backendOptimisation: null,
          resultStale: false,
          error: null,
        },
        scenario: {
          ...state.strategy.scenario,
          segmentId: null,
          backendResult: null,
          resultStale: false,
          error: null,
        },
      },
      reports: {
        ...state.reports,
        selectedSegmentIds: [],
        previewResetSeq: state.reports.previewResetSeq + 1,
      },
    }));
    try {
      const bundle = await previewDataAdapter.fetchCorridorBundle(corridorId);
      // Discard stale fetch if user switched corridors again before completion
      if (get().corridorRequestSeq !== reqSeq) return;
      set((state) => ({
        mapBundle: bundle,
        selectedSegmentId: null,
        loadingBundle: false,
        cameraCommand: {
          type: 'fitCorridor',
          seq: state.cameraCommand.seq + 1,
          payload: { isCorridorSwitch: true, corridorId },
        },
      }));
    } catch (err) {
      if (get().corridorRequestSeq !== reqSeq) return;
      set({
        loadingBundle: false,
        errorMessage: err?.message || 'Failed to switch corridor.',
      });
    }
  },

  setMapMode: (mode) => {
    const allowed = mode === 'street' || mode === 'satellite' || mode === '3d' ? mode : 'street';
    const prev = get().mapMode;
    if (prev === allowed) return;
    set((state) => ({
      mapMode: allowed,
      autoRotate3D:
        FEATURE_FLAGS.ENABLE_3D_DIGITAL_TWIN && allowed === '3d' ? state.autoRotate3D : false,
      cameraCommand: {
        type: 'modeTransition',
        seq: state.cameraCommand.seq + 1,
        payload: {
          mode: allowed,
          prevMode: prev,
          selectedSegmentId: state.selectedSegmentId,
        },
      },
    }));
  },

  selectSegment: (segmentId, options = {}) => {
    const { focusCamera = true, enter3D = false } = options;
    set((state) => {
      const nextMode = enter3D ? '3d' : state.mapMode;
      return {
        selectedSegmentId: segmentId,
        hoveredSegmentId: null,
        hoverSource: null,
        mapMode: nextMode,
        workspaceCollapsed: false,
        inspectorCollapsed: false,
        cameraCommand: focusCamera
          ? {
              type: 'focusSegment',
              seq: state.cameraCommand.seq + 1,
              payload: { segmentId, mode: nextMode },
            }
          : state.cameraCommand,
      };
    });
  },

  inspectSegmentIn3D: (segmentId) => {
    const targetId = segmentId || get().selectedSegmentId;
    if (!targetId) return;
    get().selectSegment(targetId, {
      focusCamera: true,
      enter3D: true,
    });
  },

  deselectSegment: () => {
    if (!get().selectedSegmentId) return;
    set((state) => ({
      selectedSegmentId: null,
      hoveredSegmentId: null,
      hoverSource: null,
      cameraCommand: { type: 'fitCorridor', seq: state.cameraCommand.seq + 1, payload: null },
    }));
  },

  setHoveredSegment: (segmentId, source = null) =>
    set({
      hoveredSegmentId: segmentId || null,
      hoverSource: segmentId ? source : null,
    }),
  toggleWorkspaceCollapsed: () => set((s) => ({ workspaceCollapsed: !s.workspaceCollapsed })),
  setWorkspaceCollapsed: (collapsed) => set({ workspaceCollapsed: Boolean(collapsed) }),
  setActiveNav: (navId) => set({ activeNav: navId, hoveredSegmentId: null, hoverSource: null }),
  setActiveNavSection: (navId) => set({ activeNav: navId === 'live' ? 'live-drive' : navId }),
  setColourMode: (mode) => set({ colourMode: mode }),
  toggleSafetyZones: () => set((s) => ({ showSafetyZones: !s.showSafetyZones })),
  togglePois: () => set((s) => ({ showPois: !s.showPois })),
  toggleSchoolsHospitals: () => set((s) => ({ showSchoolsHospitals: !s.showSchoolsHospitals })),
  toggleJunctions: () => set((s) => ({ showJunctions: !s.showJunctions })),
  setAutoRotate3D: (val) =>
    set({ autoRotate3D: FEATURE_FLAGS.ENABLE_3D_DIGITAL_TWIN ? Boolean(val) : false }),
  toggleAutoRotate3D: () =>
    set((s) => ({
      autoRotate3D: FEATURE_FLAGS.ENABLE_3D_DIGITAL_TWIN ? !s.autoRotate3D : false,
    })),
  setLabelMode: (mode) =>
    set({
      labelMode: mode,
      showLabels: mode !== 'hidden',
    }),
  toggleLabels: () =>
    set((s) => {
      const nextShow = !s.showLabels;
      return {
        showLabels: nextShow,
        labelMode: nextShow ? (s.labelMode === 'hidden' ? 'minimal' : s.labelMode) : 'hidden',
      };
    }),
  setLabelFontSize: (size) => set({ labelFontSize: Math.max(10, Math.min(16, Number(size) || 11)) }),
  toggleInspectorCollapsed: () => set((s) => ({ inspectorCollapsed: !s.inspectorCollapsed })),
  setInspectorCollapsed: (collapsed) => set({ inspectorCollapsed: collapsed }),
  setDecisionFilter: (filter) => set({ decisionFilter: filter, hoveredDecisionCategory: null }),
  toggleDecisionFilter: (category) =>
    set((s) => ({
      decisionFilter: s.decisionFilter === category ? 'ALL' : category,
      hoveredDecisionCategory: null,
    })),
  setHoveredDecisionCategory: (category) => set({ hoveredDecisionCategory: category }),
  toggleSyntheticSpeedDemo: () => set((s) => ({ useSyntheticSpeedDemo: !s.useSyntheticSpeedDemo })),
  openInspectorDrawer: (tab = 'risk') =>
    set({ inspectorDrawerOpen: true, inspectorActiveTab: tab }),
  closeInspectorDrawer: () => set({ inspectorDrawerOpen: false }),
  setInspectorActiveTab: (tab) => set({ inspectorActiveTab: tab }),
  setAnalysisWorkspaceOpen: (open) => set({ analysisWorkspaceOpen: open }),
  setMobileSheetExpanded: (expanded) => set({ mobileSheetExpanded: expanded }),
  setReducedMotionOverride: (val) => set({ reducedMotionOverride: val }),
  setCustomCursorEnabled: (val) => set({ customCursorEnabled: Boolean(val) }),
  setIntroChromeReveal: (val) => set({ introChromeReveal: Boolean(val) }),
  setIntroWordmarkDocked: (val) => set({ introWordmarkDocked: Boolean(val) }),
  setIntroComplete: (val) =>
    set((s) => ({
      introComplete: Boolean(val),
      introChromeReveal: val ? true : s.introChromeReveal,
      introWordmarkDocked: val ? true : s.introWordmarkDocked,
    })),
  setReviewerRole: (role) => set({ reviewerRole: role }),
  setCameraState: (cameraState) => set({ cameraState }),
  setImageryStatus: (patch) =>
    set((s) => ({ imageryStatus: { ...s.imageryStatus, ...patch } })),
  retrySatelliteImagery: () =>
    set((s) => ({
      imageryStatus: {
        ...s.imageryStatus,
        satelliteLoadState: 'loading',
        satelliteErrorCategory: null,
        warning: null,
        retrySeq: (s.imageryStatus.retrySeq || 0) + 1,
      },
    })),

  triggerCameraCommand: (type, payload = null) =>
    set((state) => ({
      cameraCommand: { type, seq: state.cameraCommand.seq + 1, payload },
    })),

  runAnalysisPipeline: async () => {
    const corridorId = get().activeCorridorId;
    set({ busyMessage: 'Running corridor safety screening pipeline...' });
    try {
      const updatedBundle = await previewDataAdapter.runScreeningPipeline(corridorId);
      set({ mapBundle: updatedBundle, busyMessage: '' });
    } catch (err) {
      set({
        busyMessage: '',
        errorMessage: err?.message || 'Screening pipeline execution failed.',
      });
    }
  },

  // --- EXPLORE MODULE ACTIONS (Isolated slice; preserves Overview & Live Drive) ---
  setExploreSidebarOpen: (open) =>
    set((s) => ({ explore: { ...s.explore, sidebarOpen: Boolean(open) } })),
  toggleExploreSidebar: () =>
    set((s) => ({ explore: { ...s.explore, sidebarOpen: !s.explore.sidebarOpen } })),
  setExploreMapMode: (mode) =>
    set((s) => ({
      explore: { ...s.explore, mapMode: mode === 'satellite' ? 'satellite' : 'street' },
    })),
  setExploreSelectedCorridor: (corridorId) =>
    set((s) => ({
      explore: {
        ...s.explore,
        selectedCorridorId: corridorId || null,
        focusedFeature: corridorId ? s.explore.focusedFeature : null,
      },
    })),
  setExploreHoveredCorridor: (corridorId) =>
    set((s) => ({ explore: { ...s.explore, hoveredCorridorId: corridorId || null } })),
  setExploreFocusedFeature: (feature) =>
    set((s) => ({ explore: { ...s.explore, focusedFeature: feature || null } })),
  setExploreSavedCamera: (cam) =>
    set((s) => ({ explore: { ...s.explore, savedCamera: cam || null } })),
  setExploreFilter: (key, value) =>
    set((s) => ({
      explore: {
        ...s.explore,
        filters: { ...s.explore.filters, [key]: value },
      },
    })),
  resetExploreFilters: () =>
    set((s) => ({
      explore: {
        ...s.explore,
        filters: {
          context: 'all',
          district: 'ALL',
          highwayClass: 'ALL',
          assessmentStatus: 'ALL',
          riskCategory: 'ALL',
          evidenceBand: 'ALL',
          infrastructure: 'ALL',
          speedSignal: 'ALL',
          ruralPreset: 'all',
        },
      },
    })),
  toggleExploreLayer: (layerKey) =>
    set((s) => {
      if (!SUPPORTED_LAYER_KEYS.includes(layerKey)) return s;
      return {
        explore: {
          ...s.explore,
          layers: { ...s.explore.layers, [layerKey]: !s.explore.layers[layerKey] },
        },
      };
    }),
  setAllExploreLayers: (enabled) =>
    set((s) => {
      const next = { ...s.explore.layers };
      SUPPORTED_LAYER_KEYS.forEach((k) => {
        next[k] = Boolean(enabled);
      });
      return { explore: { ...s.explore, layers: next } };
    }),
  resetExploreLayers: () =>
    set((s) => ({
      explore: { ...s.explore, layers: { ...DEFAULT_EXPLORE_LAYERS } },
    })),
  toggleExploreComparison: (corridorId) =>
    set((s) => {
      const curr = s.explore.comparisonIds;
      if (curr.includes(corridorId)) {
        const next = curr.filter((id) => id !== corridorId);
        return {
          explore: {
            ...s.explore,
            comparisonIds: next,
            comparisonOpen: next.length >= 2 ? s.explore.comparisonOpen : false,
          },
        };
      }
      if (curr.length >= 4) return s;
      return {
        explore: {
          ...s.explore,
          comparisonIds: [...curr, corridorId],
        },
      };
    }),
  clearExploreComparison: () =>
    set((s) => ({
      explore: { ...s.explore, comparisonIds: [], comparisonOpen: false },
    })),
  setExploreComparisonOpen: (open) =>
    set((s) => ({
      explore: {
        ...s.explore,
        comparisonOpen: Boolean(open) && s.explore.comparisonIds.length >= 2,
      },
    })),
  setExploreOnboardingOpen: (open) =>
    set((s) => ({ explore: { ...s.explore, onboardingOpen: Boolean(open) } })),

  /**
   * Seamless transition from Explore -> Overview / Live Drive / Analytics:
   * Automatically selects the exact corridor in Overview while preserving all
   * Explore filters, comparison selection, and saved camera state.
   */
  openCorridorInOverview: async (corridorId, segmentId = null) => {
    set({ activeNav: 'overview' });
    await get().selectCorridor(corridorId);
    if (segmentId) {
      get().selectSegment(segmentId, { focusCamera: true });
    }
  },

  openCorridorInLiveDrive: async (corridorId) => {
    await get().selectCorridor(corridorId);
    set({ activeNav: 'live-drive' });
  },

  openCorridorInAnalytics: async (corridorId, segmentId = null, tab = null) => {
    if (corridorId) {
      await get().selectCorridor(corridorId);
    }
    set((state) => ({
      activeNav: 'analytics',
      analysisWorkspaceOpen: false,
      analytics: {
        ...state.analytics,
        activeTab: tab || state.analytics.activeTab || 'overview',
        selectedSegmentId: segmentId || null,
        mapFocusTargetId: segmentId || null,
        mapFocusSeq: segmentId ? state.analytics.mapFocusSeq + 1 : state.analytics.mapFocusSeq,
      },
    }));
  },

  // --- ANALYTICS WORKSPACE ACTIONS (Isolated slice) ---
  setAnalyticsTab: (tabId) =>
    set((s) => ({
      analytics: { ...s.analytics, activeTab: tabId },
    })),

  setAnalyticsSelectedSegment: (segmentId, { focusMap = true } = {}) =>
    set((s) => ({
      analytics: {
        ...s.analytics,
        selectedSegmentId: segmentId || null,
        mapFocusTargetId: focusMap ? segmentId || null : s.analytics.mapFocusTargetId,
        mapFocusSeq:
          focusMap && segmentId ? s.analytics.mapFocusSeq + 1 : s.analytics.mapFocusSeq,
      },
    })),

  clearAnalyticsSelection: () =>
    set((s) => ({
      analytics: {
        ...s.analytics,
        selectedSegmentId: null,
        hoveredSegmentId: null,
      },
    })),

  setAnalyticsHoveredSegment: (segmentId) =>
    set((s) =>
      s.analytics.hoveredSegmentId === (segmentId || null)
        ? s
        : { analytics: { ...s.analytics, hoveredSegmentId: segmentId || null } }
    ),

  focusAnalyticsMapSegment: (segmentId) =>
    set((s) => ({
      analytics: {
        ...s.analytics,
        selectedSegmentId: segmentId || s.analytics.selectedSegmentId,
        mapFocusTargetId: segmentId || s.analytics.selectedSegmentId,
        mapFocusSeq: s.analytics.mapFocusSeq + 1,
      },
    })),

  setAnalyticsContextFilter: (contextFilter) =>
    set((s) => ({
      analytics: { ...s.analytics, contextFilter: contextFilter || 'all' },
    })),

  setAnalyticsRiskFilter: (riskFilter) =>
    set((s) => ({
      analytics: { ...s.analytics, riskFilter: riskFilter || 'ALL' },
    })),

  resetAnalyticsFilters: () =>
    set((s) => ({
      analytics: {
        ...s.analytics,
        contextFilter: 'all',
        riskFilter: 'ALL',
      },
    })),

  setAnalyticsMapMode: (mode) =>
    set((s) => ({
      analytics: { ...s.analytics, mapMode: mode === 'satellite' ? 'satellite' : 'street' },
    })),

  setAnalyticsNightScenarioMode: (mode) =>
    set((s) => ({
      analytics: {
        ...s.analytics,
        nightScenarioMode: mode === 'hypothetical' ? 'hypothetical' : 'actual',
      },
    })),

  toggleAnalyticsCompareSegment: (segmentId) =>
    set((s) => {
      if (!segmentId) return s;
      const curr = s.analytics.comparedSegmentIds;
      if (curr.includes(segmentId)) {
        const next = curr.filter((id) => id !== segmentId);
        return {
          analytics: {
            ...s.analytics,
            comparedSegmentIds: next,
            compareOpen: next.length >= 2 ? s.analytics.compareOpen : false,
          },
        };
      }
      if (curr.length >= 4) return s;
      return {
        analytics: {
          ...s.analytics,
          comparedSegmentIds: [...curr, segmentId],
        },
      };
    }),

  clearAnalyticsCompare: () =>
    set((s) => ({
      analytics: { ...s.analytics, comparedSegmentIds: [], compareOpen: false },
    })),

  setAnalyticsCompareOpen: (open) =>
    set((s) => ({
      analytics: {
        ...s.analytics,
        compareOpen: Boolean(open) && s.analytics.comparedSegmentIds.length >= 2,
      },
    })),

  openAnalyticsEvidenceDrawer: (segmentId, tab = 'risk') =>
    set((s) => ({
      selectedSegmentId: segmentId || s.analytics.selectedSegmentId || s.selectedSegmentId,
      inspectorDrawerOpen: true,
      inspectorActiveTab: tab,
    })),

  // --- STRATEGY WORKSPACE ACTIONS (Isolated slice; preserves Overview, Explore, Analytics, Live Drive) ---
  setStrategyTab: (tabId) =>
    set((s) => ({
      strategy: { ...s.strategy, activeTab: tabId },
    })),

  setStrategySelectedSegment: (segmentId, { focusMap = true, syncScenarioSegment = null } = {}) =>
    set((s) => {
      const nextScenario =
        syncScenarioSegment && syncScenarioSegment.id === segmentId
          ? {
              ...s.strategy.scenario,
              segmentId,
              modifications: buildSegmentBaselineScenario(syncScenarioSegment),
              selectedTreatmentIds: [],
              effectivenessPosition: 0.5,
              backendResult: null,
              resultStale: false,
              error: null,
            }
          : s.strategy.scenario;
      return {
        strategy: {
          ...s.strategy,
          selectedSegmentId: segmentId || null,
          mapFocusTargetId: focusMap ? segmentId || null : s.strategy.mapFocusTargetId,
          mapFocusSeq:
            focusMap && segmentId ? s.strategy.mapFocusSeq + 1 : s.strategy.mapFocusSeq,
          scenario: nextScenario,
        },
      };
    }),

  clearStrategySelection: () =>
    set((s) => ({
      strategy: {
        ...s.strategy,
        selectedSegmentId: null,
        hoveredSegmentId: null,
        activePreviewConceptId: null,
      },
    })),

  setStrategyHoveredSegment: (segmentId) =>
    set((s) =>
      s.strategy.hoveredSegmentId === (segmentId || null)
        ? s
        : { strategy: { ...s.strategy, hoveredSegmentId: segmentId || null } }
    ),

  setStrategyActivePreviewConcept: (conceptId) =>
    set((s) => ({
      strategy: { ...s.strategy, activePreviewConceptId: conceptId || null },
    })),

  setStrategyMapMode: (mode) =>
    set((s) => ({
      strategy: { ...s.strategy, mapMode: mode === 'satellite' ? 'satellite' : 'street' },
    })),

  setStrategyMapLayerView: (view) =>
    set((s) => ({
      strategy: { ...s.strategy, mapLayerView: view === 'existing' ? 'existing' : 'proposed' },
    })),

  toggleStrategyCatalogueCollapsed: () =>
    set((s) => ({
      strategy: { ...s.strategy, catalogueCollapsed: !s.strategy.catalogueCollapsed },
    })),

  setStrategyHighlightedCategory: (categoryId) =>
    set((s) => ({
      strategy: {
        ...s.strategy,
        highlightedCategoryId:
          s.strategy.highlightedCategoryId === categoryId ? null : categoryId || null,
      },
    })),

  focusStrategyMapSegment: (segmentId, switchToTab = null) =>
    set((s) => ({
      strategy: {
        ...s.strategy,
        activeTab: switchToTab || s.strategy.activeTab,
        selectedSegmentId: segmentId || s.strategy.selectedSegmentId,
        mapFocusTargetId: segmentId || s.strategy.selectedSegmentId,
        mapFocusSeq: s.strategy.mapFocusSeq + 1,
      },
    })),

  addStrategyDraftIntervention: ({ segment, conceptId, indicativeCostINR = null, notes = '' }) =>
    set((s) => {
      if (!segment || !conceptId) return s;
      const concept = CONCEPT_BY_ID[conceptId];
      if (!concept) return s;
      const costCheck = validateIndicativeCostINR(indicativeCostINR);
      const safeCost = costCheck.valid ? costCheck.value : null;

      // Prevent duplicate identical concept on the same segment
      const exists = s.strategy.draftInterventions.some(
        (d) => d.segmentId === segment.id && d.conceptId === conceptId
      );
      if (exists) return s;

      const defaultStatus =
        segment.decision === 'CANNOT_ASSESS' || segment.recordedPostedLimitKmh === null
          ? 'REQUIRES_FIELD_VERIFICATION'
          : 'PROPOSED';

      const newItem = {
        draftId: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        corridorId: segment.corridorId,
        segmentId: segment.id,
        segmentNumber: segment.segmentNumber,
        startKm: segment.startKm,
        endKm: segment.endKm,
        roadContext: segment.roadContext,
        decision: segment.decision,
        priorityScore: segment.priorityScore,
        evidenceCompletenessPct: segment.evidenceCompletenessPct,
        recordedPostedLimitKmh: segment.recordedPostedLimitKmh,
        categoryId: concept.categoryId,
        conceptId: concept.id,
        title: concept.title,
        indicativeCostINR: safeCost,
        status: defaultStatus,
        notes: String(notes || '').trim(),
        assumptionStatus: 'Manual planning draft (Preview Mode)',
        createdAt: new Date().toISOString(),
      };

      const nextUndo = [s.strategy.draftInterventions, ...s.strategy.draftUndoStack].slice(0, 20);
      return {
        strategy: {
          ...s.strategy,
          draftInterventions: [...s.strategy.draftInterventions, newItem],
          draftUndoStack: nextUndo,
          activePreviewConceptId: null,
        },
      };
    }),

  removeStrategyDraftIntervention: (draftId) =>
    set((s) => {
      const next = s.strategy.draftInterventions.filter((d) => d.draftId !== draftId);
      if (next.length === s.strategy.draftInterventions.length) return s;
      const nextUndo = [s.strategy.draftInterventions, ...s.strategy.draftUndoStack].slice(0, 20);
      return {
        strategy: {
          ...s.strategy,
          draftInterventions: next,
          draftUndoStack: nextUndo,
        },
      };
    }),

  updateStrategyDraftItem: (draftId, patch) =>
    set((s) => {
      const next = s.strategy.draftInterventions.map((d) => {
        if (d.draftId !== draftId) return d;
        const updated = { ...d };
        if ('indicativeCostINR' in patch) {
          const check = validateIndicativeCostINR(patch.indicativeCostINR);
          if (check.valid) updated.indicativeCostINR = check.value;
        }
        if ('status' in patch && patch.status) {
          updated.status = patch.status;
        }
        if ('notes' in patch) {
          updated.notes = String(patch.notes || '');
        }
        if ('actualCostINR' in patch) {
          const check = validateIndicativeCostINR(patch.actualCostINR);
          if (check.valid) updated.actualCostINR = check.value;
        }
        if ('implementationDate' in patch) {
          updated.implementationDate = String(patch.implementationDate || '');
        }
        if ('reviewStatus' in patch) {
          updated.reviewStatus = patch.reviewStatus;
        }
        if ('implementationStatus' in patch) {
          updated.implementationStatus = patch.implementationStatus;
        }
        if ('beforeEvidenceNote' in patch) {
          updated.beforeEvidenceNote = String(patch.beforeEvidenceNote || '');
        }
        if ('afterEvidenceNote' in patch) {
          updated.afterEvidenceNote = String(patch.afterEvidenceNote || '');
        }
        if ('completionRecord' in patch) {
          updated.completionRecord = String(patch.completionRecord || '');
        }
        if ('baselineFrozenAt' in patch) {
          updated.baselineFrozenAt = patch.baselineFrozenAt;
        }
        if ('backendTrackerId' in patch) {
          updated.backendTrackerId = patch.backendTrackerId;
        }
        if ('trackerCode' in patch) {
          updated.trackerCode = patch.trackerCode;
        }
        return updated;
      });
      return { strategy: { ...s.strategy, draftInterventions: next } };
    }),

  undoStrategyDraft: () =>
    set((s) => {
      if (!s.strategy.draftUndoStack.length) return s;
      const [previous, ...rest] = s.strategy.draftUndoStack;
      return {
        strategy: {
          ...s.strategy,
          draftInterventions: previous,
          draftUndoStack: rest,
        },
      };
    }),

  clearStrategyDraftsForCorridor: (corridorId) =>
    set((s) => {
      const remaining = s.strategy.draftInterventions.filter((d) => d.corridorId !== corridorId);
      if (remaining.length === s.strategy.draftInterventions.length) return s;
      const nextUndo = [s.strategy.draftInterventions, ...s.strategy.draftUndoStack].slice(0, 20);
      return {
        strategy: {
          ...s.strategy,
          draftInterventions: remaining,
          draftUndoStack: nextUndo,
        },
      };
    }),

  // Scenario Simulator actions — any modification marks previous backend results as stale
  initStrategyScenarioForSegment: (segment) =>
    set((s) => ({
      strategy: {
        ...s.strategy,
        selectedSegmentId: segment?.id || s.strategy.selectedSegmentId,
        scenario: {
          ...s.strategy.scenario,
          segmentId: segment?.id || null,
          name: segment ? `Segment ${segment.segmentNumber} Hypothetical Scenario` : 'Draft Scenario',
          modifications: buildSegmentBaselineScenario(segment),
          selectedTreatmentIds: [],
          effectivenessPosition: 0.5,
          backendResult: null,
          resultStale: false,
          error: null,
        },
      },
    })),

  updateStrategyScenarioField: (field, value) =>
    set((s) => {
      const hasPrevResult = Boolean(s.strategy.scenario.backendResult);
      if (field === 'name' || field === 'effectivenessPosition' || field === 'selectedTreatmentIds') {
        return {
          strategy: {
            ...s.strategy,
            scenario: {
              ...s.strategy.scenario,
              [field]: value,
              resultStale: hasPrevResult ? true : s.strategy.scenario.resultStale,
              error: null,
            },
          },
        };
      }
      return {
        strategy: {
          ...s.strategy,
          scenario: {
            ...s.strategy.scenario,
            modifications: {
              ...s.strategy.scenario.modifications,
              [field]: value,
            },
            resultStale: hasPrevResult ? true : s.strategy.scenario.resultStale,
            error: null,
          },
        },
      };
    }),

  toggleStrategyScenarioTreatment: (treatmentId) =>
    set((s) => {
      const curr = s.strategy.scenario.selectedTreatmentIds || [];
      const next = curr.includes(treatmentId)
        ? curr.filter((id) => id !== treatmentId)
        : [...curr, treatmentId];
      const hasPrevResult = Boolean(s.strategy.scenario.backendResult);
      return {
        strategy: {
          ...s.strategy,
          scenario: {
            ...s.strategy.scenario,
            selectedTreatmentIds: next,
            resultStale: hasPrevResult ? true : s.strategy.scenario.resultStale,
            error: null,
          },
        },
      };
    }),

  saveStrategyScenarioLocalDraft: (segment) =>
    set((s) => {
      if (!segment) return s;
      const sc = s.strategy.scenario;
      const entry = {
        id: `sc-draft-${Date.now()}`,
        corridorId: segment.corridorId,
        segmentId: segment.id,
        segmentNumber: segment.segmentNumber,
        name: sc.name || `Segment ${segment.segmentNumber} Draft`,
        modifications: { ...sc.modifications },
        selectedTreatmentIds: [...(sc.selectedTreatmentIds || [])],
        effectivenessPosition: sc.effectivenessPosition,
        savedAt: new Date().toISOString(),
        isLocalDraft: true,
      };
      return {
        strategy: {
          ...s.strategy,
          scenario: {
            ...sc,
            savedLocalDrafts: [entry, ...sc.savedLocalDrafts].slice(0, 10),
          },
        },
      };
    }),

  deleteStrategyScenarioLocalDraft: (draftId) =>
    set((s) => ({
      strategy: {
        ...s.strategy,
        scenario: {
          ...s.strategy.scenario,
          savedLocalDrafts: s.strategy.scenario.savedLocalDrafts.filter((d) => d.id !== draftId),
        },
      },
    })),

  setStrategyScenarioEvaluationState: (patch) =>
    set((s) => ({
      strategy: {
        ...s.strategy,
        scenario: { ...s.strategy.scenario, ...patch },
      },
    })),

  // Budget Optimiser actions — changing budgetINR strictly invalidates previous optimisation results
  setStrategyBudgetINR: (rawBudget) =>
    set((s) => {
      const check = validateBudgetINR(rawBudget);
      if (!check.valid) return s;
      const changed = check.value !== s.strategy.budget.budgetINR;
      return {
        strategy: {
          ...s.strategy,
          budget: {
            ...s.strategy.budget,
            budgetINR: check.value,
            resultStale:
              changed && s.strategy.budget.backendOptimisation
                ? true
                : s.strategy.budget.resultStale,
            error: null,
          },
        },
      };
    }),

  setStrategyBudgetOptimisationState: (patch) =>
    set((s) => ({
      strategy: {
        ...s.strategy,
        budget: { ...s.strategy.budget, ...patch },
      },
    })),

  resetStrategyPlanningState: (corridorId) =>
    set((s) => ({
      strategy: {
        ...s.strategy,
        selectedSegmentId: null,
        hoveredSegmentId: null,
        activePreviewConceptId: null,
        highlightedCategoryId: null,
        mapLayerView: 'proposed',
        draftInterventions: corridorId
          ? s.strategy.draftInterventions.filter((d) => d.corridorId !== corridorId)
          : [],
        draftUndoStack: [],
        scenario: {
          segmentId: null,
          name: 'Proposed Safety Package',
          modifications: buildSegmentBaselineScenario(null),
          selectedTreatmentIds: [],
          effectivenessPosition: 0.5,
          savedLocalDrafts: [],
          backendResult: null,
          resultStale: false,
          evaluating: false,
          error: null,
        },
        budget: {
          budgetINR: 2_500_000,
          backendOptimisation: null,
          resultStale: false,
          optimising: false,
          error: null,
        },
      },
    })),

  openCorridorInStrategy: async (corridorId, segmentId = null, tab = 'planner') => {
    if (corridorId) {
      await get().selectCorridor(corridorId);
    }
    set((state) => ({
      activeNav: 'strategy',
      analysisWorkspaceOpen: false,
      strategy: {
        ...state.strategy,
        activeTab: tab || 'planner',
        selectedSegmentId: segmentId || null,
        mapFocusTargetId: segmentId || null,
        mapFocusSeq: segmentId ? state.strategy.mapFocusSeq + 1 : state.strategy.mapFocusSeq,
      },
    }));
  },

  // --- REPORTS WORKSPACE ACTIONS (Isolated slice; read-only consumer of Analytics & Strategy) ---
  setReportsTab: (tabId) =>
    set((s) => ({
      reports: { ...s.reports, activeTab: tabId },
    })),

  setReportType: (reportType) =>
    set((s) => {
      const tmpl = REPORT_TEMPLATE_MAP[reportType] || REPORT_TEMPLATE_MAP.detailed;
      return {
        reports: {
          ...s.reports,
          reportType: tmpl.id,
          sections: (tmpl.defaultSections || []).map((sec) => ({ ...sec })),
          lastHighlightedSectionId: null,
          reopenedNotice: null,
          previewResetSeq: s.reports.previewResetSeq + 1,
        },
      };
    }),

  updateReportConfig: (patch) =>
    set((s) => ({
      reports: { ...s.reports, ...patch },
    })),

  toggleReportSection: (sectionId) =>
    set((s) => ({
      reports: {
        ...s.reports,
        sections: s.reports.sections.map((sec) =>
          sec.id === sectionId ? { ...sec, enabled: !sec.enabled } : sec
        ),
        lastHighlightedSectionId: sectionId,
      },
    })),

  moveReportSection: (sectionId, direction) =>
    set((s) => {
      const list = [...s.reports.sections];
      const idx = list.findIndex((sec) => sec.id === sectionId);
      if (idx === -1) return s;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= list.length) return s;
      const [moved] = list.splice(idx, 1);
      list.splice(targetIdx, 0, moved);
      return {
        reports: {
          ...s.reports,
          sections: list,
          lastHighlightedSectionId: sectionId,
        },
      };
    }),

  toggleReportRiskCategory: (category) =>
    set((s) => {
      const curr = s.reports.riskCategories;
      const next = curr.includes(category)
        ? curr.filter((c) => c !== category)
        : [...curr, category];
      return {
        reports: {
          ...s.reports,
          riskCategories: next.length > 0 ? next : curr,
        },
      };
    }),

  toggleReportSelectedSegment: (segmentId) =>
    set((s) => {
      const curr = s.reports.selectedSegmentIds;
      const next = curr.includes(segmentId)
        ? curr.filter((id) => id !== segmentId)
        : [...curr, segmentId];
      return { reports: { ...s.reports, selectedSegmentIds: next } };
    }),

  clearReportSelectedSegments: () =>
    set((s) => ({ reports: { ...s.reports, selectedSegmentIds: [] } })),

  toggleReportCsvColumn: (colId) =>
    set((s) => {
      const curr = s.reports.csvColumns;
      const next = curr.includes(colId)
        ? curr.filter((id) => id !== colId)
        : [...curr, colId];
      return {
        reports: {
          ...s.reports,
          csvColumns: next.length > 0 ? next : curr,
        },
      };
    }),

  resetReportConfiguration: () =>
    set((s) => {
      const tmpl = REPORT_TEMPLATE_MAP[s.reports.reportType] || REPORT_TEMPLATE_MAP.detailed;
      return {
        reports: {
          ...s.reports,
          title: '',
          organisation: '',
          sections: (tmpl.defaultSections || []).map((sec) => ({ ...sec })),
          includeCharts: true,
          includeGeoIllustrations: true,
          includeSegmentTables: true,
          landscapeWideTables: false,
          riskCategories: ['PRIORITY_REVIEW', 'VERIFY_FIRST', 'MONITOR', 'CANNOT_ASSESS'],
          selectedSegmentIds: [],
          exportScope: 'entire_corridor',
          reopenedNotice: null,
        },
      };
    }),

  addReportHistoryEntry: (entry) =>
    set((s) => {
      const next = [entry, ...s.reports.localHistory].slice(0, 30);
      saveLocalReportHistory(next);
      return { reports: { ...s.reports, localHistory: next } };
    }),

  removeReportHistoryEntry: (entryId) =>
    set((s) => {
      const next = s.reports.localHistory.filter((h) => h.id !== entryId);
      saveLocalReportHistory(next);
      return { reports: { ...s.reports, localHistory: next } };
    }),

  clearReportHistory: () =>
    set((s) => {
      saveLocalReportHistory([]);
      return { reports: { ...s.reports, localHistory: [] } };
    }),

  reopenReportFromHistory: async (entry) => {
    if (!entry) return;
    if (entry.corridorId) {
      await get().selectCorridor(entry.corridorId);
    }
    const snap = entry.configSnapshot || {};
    const tmpl = REPORT_TEMPLATE_MAP[entry.reportType] || REPORT_TEMPLATE_MAP.detailed;
    set((s) => ({
      reports: {
        ...s.reports,
        activeTab: 'studio',
        reportType: tmpl.id,
        title: entry.title || '',
        organisation: snap.organisation || '',
        sections: Array.isArray(snap.sections)
          ? snap.sections.map((sec) => ({ ...sec }))
          : (tmpl.defaultSections || []).map((sec) => ({ ...sec })),
        includeCharts: snap.includeCharts ?? true,
        includeGeoIllustrations: snap.includeGeoIllustrations ?? true,
        includeSegmentTables: snap.includeSegmentTables ?? true,
        riskCategories: Array.isArray(snap.riskCategories)
          ? [...snap.riskCategories]
          : ['PRIORITY_REVIEW', 'VERIFY_FIRST', 'MONITOR', 'CANNOT_ASSESS'],
        selectedSegmentIds: Array.isArray(snap.selectedSegmentIds)
          ? [...snap.selectedSegmentIds]
          : [],
        previewResetSeq: s.reports.previewResetSeq + 1,
        reopenedNotice: `Reopened configuration from ${entry.generatedAt?.slice(0, 10) || 'local history'} — preview regenerated live from current corridor data.`,
      },
    }));
  },

  // --- V10 AUTH ACTIONS (In-memory session only; backend enforces all role permissions) ---
  setAuthModalOpen: (open) =>
    set((s) => ({
      auth: { ...s.auth, modalOpen: Boolean(open), error: null },
    })),

  loginWithBackend: async ({ email, password }) => {
    set((s) => ({ auth: { ...s.auth, loading: true, error: null } }));
    const res = await speedtwinApi.auth.login({ email, password });
    if (!res.ok) {
      set((s) => ({
        auth: {
          ...s.auth,
          loading: false,
          error: res.error || 'Unable to sign in.',
        },
      }));
      return res;
    }
    const token = res.data?.token || res.data?.accessToken || null;
    const user = res.data?.user || null;
    set((s) => ({
      actorName: user?.name || s.actorName,
      auth: {
        ...s.auth,
        user,
        accessToken: token,
        isAuthenticated: Boolean(user && token),
        loading: false,
        error: null,
        modalOpen: false,
      },
    }));
    return res;
  },

  registerWithBackend: async ({ name, email, password, organisation }) => {
    set((s) => ({ auth: { ...s.auth, loading: true, error: null } }));
    const res = await speedtwinApi.auth.register({ name, email, password, organisation });
    if (!res.ok) {
      set((s) => ({
        auth: {
          ...s.auth,
          loading: false,
          error: res.error || 'Unable to register account.',
        },
      }));
      return res;
    }
    const token = res.data?.token || res.data?.accessToken || null;
    const user = res.data?.user || null;
    set((s) => ({
      actorName: user?.name || s.actorName,
      auth: {
        ...s.auth,
        user,
        accessToken: token,
        isAuthenticated: Boolean(user && token),
        loading: false,
        error: null,
        modalOpen: false,
      },
    }));
    return res;
  },

  logoutSession: async () => {
    if (isBackendConfigured() && get().auth.accessToken) {
      await speedtwinApi.auth.logout().catch(() => {});
    }
    set((s) => ({
      auth: {
        ...s.auth,
        user: null,
        accessToken: null,
        isAuthenticated: false,
        loading: false,
        error: null,
      },
    }));
  },

  // --- V10 NAVIGATION & DIGITAL TWIN ACTIONS ---
  updateNavigationState: (patch) =>
    set((s) => ({
      navigation: { ...s.navigation, ...patch },
    })),

  setNavigationNightCaution: (enabled) =>
    set((s) => ({
      navigation: { ...s.navigation, nightCautionEnabled: Boolean(enabled) },
    })),

  setDigitalTwinIsolatedSimulation: (enabled) =>
    set((s) => ({
      digitalTwin: {
        ...s.digitalTwin,
        isolatedSimulationEnabled: Boolean(enabled),
        simulationDemoVisible: Boolean(enabled),
      },
    })),

  setDigitalTwinSimulationDemoVisible: (visible) =>
    set((s) => ({
      digitalTwin: {
        ...s.digitalTwin,
        simulationDemoVisible: Boolean(visible),
        isolatedSimulationEnabled: Boolean(visible),
      },
    })),

  freezeDigitalTwinBaseline: (interventionId, baselineSnapshot) =>
    set((s) => ({
      digitalTwin: {
        ...s.digitalTwin,
        frozenBaselines: {
          ...s.digitalTwin.frozenBaselines,
          [interventionId]: {
            ...baselineSnapshot,
            frozenAt: new Date().toISOString(),
          },
        },
      },
    })),
}));

// Bind strictly in-memory Bearer token reader to centralized API client
registerAuthTokenGetter(() => useAppStore.getState().auth.accessToken);

