import { create } from 'zustand';
import { corridorApi, setReviewerHeaders } from '../api/client.js';

export const useAppStore = create((set, get) => ({
  corridors: [],
  activeCorridorId: null,
  mapBundle: null,
  selectedSegmentId: null,
  loadingCorridors: false,
  loadingBundle: false,
  busyMessage: null,
  errorMessage: null,
  reviewerRole: 'engineer',
  actorName: 'Highway Safety Engineer',

  setRole: (role, actorName) => {
    setReviewerHeaders({ role, actor: actorName });
    set({ reviewerRole: role, actorName });
  },

  clearError: () => set({ errorMessage: null }),

  fetchCorridors: async (preferredId = null) => {
    set({ loadingCorridors: true, errorMessage: null });
    try {
      const data = await corridorApi.list();
      const list = data.corridors || [];
      const current = get().activeCorridorId;
      const nextId =
        preferredId && list.some((c) => c._id === preferredId)
          ? preferredId
          : current && list.some((c) => c._id === current)
            ? current
            : list[0]?._id || null;

      set({ corridors: list, activeCorridorId: nextId, loadingCorridors: false });
      if (nextId) {
        await get().fetchMapBundle(nextId);
      }
      return list;
    } catch (err) {
      set({
        loadingCorridors: false,
        errorMessage: err.response?.data?.error || err.message || 'Failed to load corridors'
      });
      return [];
    }
  },

  selectCorridor: async (corridorId) => {
    set({ activeCorridorId: corridorId, selectedSegmentId: null });
    if (corridorId) {
      await get().fetchMapBundle(corridorId);
    }
  },

  fetchMapBundle: async (corridorId) => {
    const targetId = corridorId || get().activeCorridorId;
    if (!targetId) return null;
    set({ loadingBundle: true, errorMessage: null });
    try {
      const bundle = await corridorApi.getMapBundle(targetId);
      set({ mapBundle: bundle, loadingBundle: false });
      // Also update corridor summary in list
      if (bundle?.corridor) {
        set((state) => ({
          corridors: state.corridors.map((c) =>
            c._id === bundle.corridor._id ? { ...c, ...bundle.corridor } : c
          )
        }));
      }
      return bundle;
    } catch (err) {
      set({
        loadingBundle: false,
        errorMessage: err.response?.data?.error || err.message || 'Failed to load corridor map data'
      });
      return null;
    }
  },

  setSelectedSegmentId: (segmentId) => set({ selectedSegmentId: segmentId }),

  setBusyMessage: (busyMessage) => set({ busyMessage }),

  refreshAll: async () => {
    const id = get().activeCorridorId;
    await get().fetchCorridors(id);
  }
}));
