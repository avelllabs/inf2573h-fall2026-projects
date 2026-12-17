import type { Session } from '@supabase/supabase-js';
import { create } from 'zustand';

import { supabase } from '@/lib/supabase';

interface AuthState {
  session: Session | null;
  ready: boolean;
}

// Without Supabase configured the app runs local-only, so auth is "ready" immediately.
export const useAuthStore = create<AuthState>(() => ({ session: null, ready: supabase === null }));

export function startAuthListener(): () => void {
  if (!supabase) return () => {};
  supabase.auth.getSession().then(({ data }) => useAuthStore.setState({ session: data.session, ready: true }));
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    useAuthStore.setState({ session, ready: true });
  });
  return () => data.subscription.unsubscribe();
}
