import { create } from 'zustand';

import { supabase } from '@/lib/supabase';

// FridgePal-wide totals of food used in time, plus your own share, from the global_impact()
// database function. Only counts come back; nothing about anyone's fridge is shared.

export interface GlobalImpact {
  total: number;
  thisMonth: number;
  mine: number;
  mineThisMonth: number;
  people: number;
}

interface CommunityState {
  status: 'idle' | 'loading' | 'ready' | 'unavailable';
  global: GlobalImpact | null;
  load: () => Promise<void>;
  reset: () => void;
}

export const useCommunityStore = create<CommunityState>((set, get) => ({
  status: 'idle',
  global: null,
  load: async () => {
    if (!supabase) return set({ status: 'unavailable' });
    set({ status: get().status === 'ready' ? 'ready' : 'loading' });
    const { data, error } = await supabase.rpc('global_impact');
    // Older databases don't have the function yet; the screens hide the card instead of erroring.
    const row = data?.[0];
    if (error || !row) return set({ status: 'unavailable' });
    set({
      status: 'ready',
      global: { total: Number(row.total), thisMonth: Number(row.this_month), mine: Number(row.mine), mineThisMonth: Number(row.mine_this_month), people: Number(row.people) },
    });
  },
  reset: () => set({ status: 'idle', global: null }),
}));
