import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAppStore } from '../../store/useAppStore.js';

const AnalyticsStudioContext = createContext(null);

const DEFAULT_MAP_TITLES = {
  decision: 'Corridor Safety Map',
  exceedance: 'Benchmark Exceedance Map',
  night: 'Night-Attention Map',
};

export function AnalyticsStudioProvider({ activeTab, corridorId, children }) {
  const setAnalyticsSelectedSegment = useAppStore((s) => s.setAnalyticsSelectedSegment);
  const focusAnalyticsMapSegment = useAppStore((s) => s.focusAnalyticsMapSegment);
  const clearAnalyticsSelection = useAppStore((s) => s.clearAnalyticsSelection);

  // Desktop Safety Overview starts with the single corridor map open in split view;
  // other sections open the map instantaneously on demand via Locate on Map or Map toggle.
  const [mapOpen, setMapOpen] = useState(() => {
    if (typeof window === 'undefined') return activeTab === 'overview';
    return activeTab === 'overview' && window.innerWidth >= 1200;
  });
  const [mapVisualMode, setMapVisualMode] = useState('decision');
  const [mapTitle, setMapTitle] = useState(DEFAULT_MAP_TITLES.decision);
  const [mapContextNote, setMapContextNote] = useState(null);
  const [highlightedSegmentIds, setHighlightedSegmentIds] = useState(null);
  const [focusGroupSeq, setFocusGroupSeq] = useState(0);

  // Single active suspended detail panel (Explore-style floating card, max 1 open at a time)
  const [detailPanel, setDetailPanel] = useState(null);

  // Separate explicit inspector visibility so selecting/locating on the map never unexpectedly
  // covers the split-view map with a fixed overlay unless the user explicitly inspects details.
  const [inspectorOpen, setInspectorOpen] = useState(false);

  // Sync default visual mode and cleanly dismiss transient detail panels when changing tabs
  useEffect(() => {
    setDetailPanel(null);
    setHighlightedSegmentIds(null);
    setMapContextNote(null);

    if (activeTab === 'overview') {
      setMapVisualMode('decision');
      setMapTitle(DEFAULT_MAP_TITLES.decision);
      if (typeof window !== 'undefined' && window.innerWidth >= 1200) {
        setMapOpen(true);
      }
    } else if (activeTab === 'speed') {
      setMapVisualMode('exceedance');
      setMapTitle(DEFAULT_MAP_TITLES.exceedance);
      setMapOpen(false);
    } else if (activeTab === 'nightsight') {
      setMapVisualMode('night');
      setMapTitle(DEFAULT_MAP_TITLES.night);
      setMapOpen(false);
    } else {
      setMapVisualMode('decision');
      setMapTitle(DEFAULT_MAP_TITLES.decision);
      setMapOpen(false);
    }
  }, [activeTab]);

  // Reset highlighted group & detail panel on corridor change
  useEffect(() => {
    setDetailPanel(null);
    setHighlightedSegmentIds(null);
    setMapContextNote(null);
    setInspectorOpen(false);
  }, [corridorId]);

  const locateOnMap = useCallback(
    ({
      segmentId = null,
      segmentIds = null,
      visualMode = null,
      title = null,
      contextNote = null,
      keepInspector = false,
    } = {}) => {
      const nextMode =
        visualMode ||
        (activeTab === 'speed' ? 'exceedance' : activeTab === 'nightsight' ? 'night' : 'decision');

      setMapVisualMode(nextMode);
      setMapTitle(title || DEFAULT_MAP_TITLES[nextMode] || 'Corridor Safety Map');
      setMapContextNote(contextNote || null);

      if (!keepInspector) {
        setInspectorOpen(false);
      }
      setDetailPanel(null);

      if (Array.isArray(segmentIds) && segmentIds.length > 0) {
        setHighlightedSegmentIds(segmentIds);
        if (segmentIds.length === 1) {
          setAnalyticsSelectedSegment(segmentIds[0], { focusMap: true });
        } else {
          setFocusGroupSeq((n) => n + 1);
        }
      } else if (segmentId) {
        setHighlightedSegmentIds([segmentId]);
        setAnalyticsSelectedSegment(segmentId, { focusMap: true });
        focusAnalyticsMapSegment(segmentId);
      } else {
        setHighlightedSegmentIds(null);
        setFocusGroupSeq((n) => n + 1);
      }

      setMapOpen(true);
    },
    [activeTab, setAnalyticsSelectedSegment, focusAnalyticsMapSegment]
  );

  const closeMap = useCallback(() => {
    setMapOpen(false);
    setHighlightedSegmentIds(null);
    setMapContextNote(null);
  }, []);

  const toggleMap = useCallback(
    (preferredMode) => {
      setMapOpen((prev) => {
        const next = !prev;
        if (next) {
          const mode =
            preferredMode ||
            (activeTab === 'speed'
              ? 'exceedance'
              : activeTab === 'nightsight'
                ? 'night'
                : 'decision');
          setMapVisualMode(mode);
          setMapTitle(DEFAULT_MAP_TITLES[mode] || 'Corridor Safety Map');
          setDetailPanel(null);
          setFocusGroupSeq((n) => n + 1);
        }
        return next;
      });
    },
    [activeTab]
  );

  const openSegmentInspector = useCallback(
    (segmentId, { focusMap = false } = {}) => {
      if (!segmentId) return;
      setDetailPanel(null);
      setAnalyticsSelectedSegment(segmentId, { focusMap });
      setInspectorOpen(true);
      if (focusMap) {
        setMapOpen(true);
      }
    },
    [setAnalyticsSelectedSegment]
  );

  const closeSegmentInspector = useCallback(() => {
    setInspectorOpen(false);
    clearAnalyticsSelection();
  }, [clearAnalyticsSelection]);

  const openDetailPanel = useCallback((panelConfig) => {
    setInspectorOpen(false);
    setDetailPanel((prev) => {
      if (prev && panelConfig && prev.id === panelConfig.id) {
        return null;
      }
      return panelConfig;
    });
  }, []);

  const closeDetailPanel = useCallback(() => {
    setDetailPanel(null);
  }, []);

  const value = useMemo(
    () => ({
      mapOpen,
      mapVisualMode,
      mapTitle,
      mapContextNote,
      highlightedSegmentIds,
      focusGroupSeq,
      locateOnMap,
      closeMap,
      toggleMap,
      detailPanel,
      openDetailPanel,
      closeDetailPanel,
      inspectorOpen,
      openSegmentInspector,
      closeSegmentInspector,
    }),
    [
      mapOpen,
      mapVisualMode,
      mapTitle,
      mapContextNote,
      highlightedSegmentIds,
      focusGroupSeq,
      locateOnMap,
      closeMap,
      toggleMap,
      detailPanel,
      openDetailPanel,
      closeDetailPanel,
      inspectorOpen,
      openSegmentInspector,
      closeSegmentInspector,
    ]
  );

  return (
    <AnalyticsStudioContext.Provider value={value}>
      {children}
    </AnalyticsStudioContext.Provider>
  );
}

export function useAnalyticsStudio() {
  const ctx = useContext(AnalyticsStudioContext);
  if (!ctx) {
    throw new Error('useAnalyticsStudio must be used inside AnalyticsStudioProvider');
  }
  return ctx;
}
