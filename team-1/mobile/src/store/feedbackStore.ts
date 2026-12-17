import { create } from 'zustand';

import type { Reward } from '@/components/RewardOverlay';
import type { Achievement } from '@/lib/badges';

// Kept above individual routes so navigating back from item details cannot
// unmount the reward, and a level-up waits until it has been dismissed.
export const useFeedbackStore = create<{
  reward: Reward | null;
  badge: Achievement | null;
  setBadge: (badge: Achievement | null) => void;
  notice: string | null;
  acting: boolean;
  setReward: (reward: Reward | null) => void;
  setNotice: (notice: string | null) => void;
  setActing: (acting: boolean) => void;
  clear: () => void;
}>((set) => ({
  reward: null,
  badge: null,
  setBadge: (badge) => set({ badge }),
  notice: null,
  acting: false,
  setReward: (reward) => set({ reward, notice: null }),
  setNotice: (notice) => set({ notice }),
  setActing: (acting) => set({ acting }),
  clear: () => set({ reward: null, badge: null, notice: null, acting: false }),
}));
