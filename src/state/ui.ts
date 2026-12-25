import { create } from 'zustand';

export type SidePanel = 'queue' | 'lyrics' | null;

export interface Notice {
  id: number;
  text: string;
  action?: { label: string; to: string };
}

interface UIState {
  fullScreenOpen: boolean;
  panel: SidePanel;
  openFullScreen: () => void;
  closeFullScreen: () => void;
  toggleFullScreen: () => void;
  setPanel: (panel: SidePanel) => void;
  togglePanel: (panel: Exclude<SidePanel, null>) => void;
  closePanel: () => void;
  /** Colour of the cover on the detail page being viewed, if any. */
  pageLamp: string | null;
  setPageLamp: (color: string | null) => void;
  /** Home's now-playing stage is on screen, so phones hide the mini player. */
  stageInView: boolean;
  setStageInView: (inView: boolean) => void;
  notice: Notice | null;
  showNotice: (text: string, action?: Notice['action']) => void;
  dismissNotice: () => void;
}

export const useUIStore = create<UIState>()((set) => ({
  fullScreenOpen: false,
  panel: null,
  openFullScreen: () => set({ fullScreenOpen: true, panel: null }),
  closeFullScreen: () => set({ fullScreenOpen: false }),
  toggleFullScreen: () =>
    set((s) => ({ fullScreenOpen: !s.fullScreenOpen, panel: s.fullScreenOpen ? s.panel : null })),
  setPanel: (panel) => set({ panel }),
  togglePanel: (panel) => set((s) => ({ panel: s.panel === panel ? null : panel })),
  closePanel: () => set({ panel: null }),
  pageLamp: null,
  setPageLamp: (pageLamp) => set({ pageLamp }),
  stageInView: false,
  setStageInView: (stageInView) => set({ stageInView }),
  notice: null,
  showNotice: (text, action) => set({ notice: { id: Date.now(), text, action } }),
  dismissNotice: () => set({ notice: null }),
}));
