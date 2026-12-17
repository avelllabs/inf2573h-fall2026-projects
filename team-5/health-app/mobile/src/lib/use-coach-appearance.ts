import { useCallback, useEffect, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAppearanceStore, defaultAppearance, type AppearanceSnapshot, type CompanionAppearance } from './coach-appearance';
import { useSession } from './session';

const store = createAppearanceStore(AsyncStorage);
export const clearAppearanceForDeletedAccount = (account: string) => store.clear(account);
const guest: AppearanceSnapshot = { appearance: defaultAppearance, ready: true, error: null };
const server: AppearanceSnapshot = { appearance: defaultAppearance, ready: false, error: null };
export function useCoachAppearance() {
  const { session } = useSession(); const account = session?.user.id;
  const subscribe = useCallback((notify: () => void) => account ? store.subscribe(account, notify) : () => {}, [account]);
  const snapshot = useCallback(() => account ? store.snapshot(account) : guest, [account]);
  const state = useSyncExternalStore(subscribe, snapshot, () => account ? server : guest);
  useEffect(() => { if (account) void store.load(account); }, [account]);
  const save = useCallback(async (appearance: CompanionAppearance) => { if (!account) throw new Error('Sign in to personalize your coach.'); await store.save(account, appearance); }, [account]);
  return { ...state, save, account };
}
