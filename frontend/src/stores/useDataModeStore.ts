import { create } from 'zustand';

interface DataModeState {
  isFallback: boolean;
  setFallback: (isFallback: boolean) => void;
}

/** Tracks the result of the shared API client's most recent request. */
export const useDataModeStore = create<DataModeState>((set) => ({
  isFallback: false,
  setFallback: (isFallback) => set({ isFallback }),
}));
