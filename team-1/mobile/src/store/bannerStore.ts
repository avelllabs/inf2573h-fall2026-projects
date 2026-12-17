import { create } from 'zustand';

import type { NudgeSpec } from '@/lib/nudgeCopy';

// The one in-app nudge banner showing right now, if any. A new one replaces the old.
export const useBannerStore = create<{
  spec: NudgeSpec | null;
  shownAt: number;
  show: (spec: NudgeSpec) => void;
  dismiss: () => void;
}>((set) => ({
  spec: null,
  shownAt: 0,
  show: (spec) => set({ spec, shownAt: Date.now() }),
  dismiss: () => set({ spec: null }),
}));
