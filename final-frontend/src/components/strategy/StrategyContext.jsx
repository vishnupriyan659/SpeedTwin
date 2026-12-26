import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAppStore } from '../../store/useAppStore.js';

const StrategyStudioContext = createContext(null);

export function StrategyStudioProvider({ corridorId, activeTab, children }) {
  const focusStrategyMapSegment = useAppStore((s) => s.focusStrategyMapSegment);
  const setStrategySelectedSegment = useAppStore((s) => s.setStrategySelectedSegment);

  const [mapOpen, setMapOpen] = useState(false);
  const [mapTitle, setMapTitle] = useState('Corridor Engineering Map');
  const [mapContextNote, setMapContextNote] = useState(
    'Solid line: existing risk classification · Dashed overlay: proposed draft'
  );
  const [fitTriggerSeq, setFitTriggerSeq] = useState(0);
  const [detailPanel, setDetailPanel] = useState(null);

  // Close transient detail sheet when switching corridor or Strategy tab
  useEffect(() => {
    setDetailPanel(null);
  }, [corridorId, activeTab]);

  // Auto-open the single persistent split map on desktop when entering Digital Twin
  useEffect(() => {
    if (activeTab === 'digital-twin') {
      if (typeof window !== 'undefined' && window.innerWidth >= 1200) {
        setMapOpen(true);
      }
      setMapTitle('Digital Twin Corridor Map');
      setMapContextNote('Click any corridor segment or marker to inspect tracked interventions and baselines');
    } else if (activeTab === 'planner') {
      setMapTitle('Intervention Planning Map');
      setMapContextNote('Solid line: existing risk · Dashed overlay: drafted & previewed measures');
    } else if (activeTab === 'budget') {
      setMapTitle('Budget Allocation Map');
      setMapContextNote('Click a category in the breakdown to highlight matching corridor drafts');
    } else {
      setMapTitle('Corridor Engineering Map');
      setMapContextNote('Solid line: existing risk classification · Dashed overlay: proposed draft');
    }
  }, [activeTab]);

  // Escape closes suspended detail sheet first
  useEffect(() => {
    if (!detailPanel) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setDetailPanel(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [detailPanel]);

  const locateOnMap = useCallback(
    (segmentId, opts = {}) => {
      if (opts.title) setMapTitle(opts.title);
      if (opts.note) setMapContextNote(opts.note);
      setMapOpen(true);
      if (segmentId) {
        setStrategySelectedSegment(segmentId, { focusMap: true });
        focusStrategyMapSegment(segmentId);
      }
    },
    [focusStrategyMapSegment, setStrategySelectedSegment]
  );

  const toggleMap = useCallback((opts = {}) => {
    setMapOpen((prev) => {
      const next = typeof opts.force === 'boolean' ? opts.force : !prev;
      if (next && opts.title) setMapTitle(opts.title);
      if (next && opts.note) setMapContextNote(opts.note);
      return next;
    });
  }, []);

  const closeMap = useCallback(() => setMapOpen(false), []);

  const triggerFit = useCallback(() => {
    setFitTriggerSeq((n) => n + 1);
  }, []);

  const openDetailPanel = useCallback((panelConfig) => {
    if (!panelConfig) {
      setDetailPanel(null);
      return;
    }
    setDetailPanel((prev) => {
      if (prev && prev.id === panelConfig.id && !panelConfig.forceOpen) {
        return null;
      }
      return {
        ...panelConfig,
        openedAt: Date.now(),
      };
    });
  }, []);

  const closeDetailPanel = useCallback(() => setDetailPanel(null), []);

  const value = useMemo(
    () => ({
      mapOpen,
      mapTitle,
      mapContextNote,
      fitTriggerSeq,
      detailPanel,
      locateOnMap,
      toggleMap,
      closeMap,
      triggerFit,
      openDetailPanel,
      closeDetailPanel,
    }),
    [
      mapOpen,
      mapTitle,
      mapContextNote,
      fitTriggerSeq,
      detailPanel,
      locateOnMap,
      toggleMap,
      closeMap,
      triggerFit,
      openDetailPanel,
      closeDetailPanel,
    ]
  );

  return <StrategyStudioContext.Provider value={value}>{children}</StrategyStudioContext.Provider>;
}

export function useStrategyStudio() {
  const ctx = useContext(StrategyStudioContext);
  if (!ctx) {
    throw new Error('useStrategyStudio must be used within StrategyStudioProvider');
  }
  return ctx;
}
