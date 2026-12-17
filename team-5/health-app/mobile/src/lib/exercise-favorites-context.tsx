import React, { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { exerciseCatalog } from '../../../shared/exercises';
import { createExerciseFavoritesStore, type FavoriteSnapshot } from './exercise-favorites';

const ids = new Set(exerciseCatalog.exercises.map(exercise => exercise.id));
const store = createExerciseFavoritesStore(AsyncStorage, ids);
export const clearExerciseFavoritesForDeletedAccount = (owner: string) => store.clear(owner);
type FavoritesContext = FavoriteSnapshot & { available: boolean; preview: boolean; toggle: (id: string) => Promise<void>; retry: () => void };
const empty: FavoriteSnapshot = { ids: [], ready: true, busy: false, error: null };
const pending: FavoriteSnapshot = { ...empty, ready: false };
const Context = createContext<FavoritesContext>({ ...empty, available: false, preview: false, toggle: async () => {}, retry: () => {} });

/** Preview is explicitly memory-only even if an authenticated session exists above it. */
export function ExerciseFavoritesProvider({ account, preview = false, children }: { account?: string; preview?: boolean; children: React.ReactNode }) {
  return preview ? <PreviewFavorites>{children}</PreviewFavorites> : account ? <AccountFavorites key={account} account={account}>{children}</AccountFavorites> : <Context.Provider value={{ ...empty, available: false, preview: false, toggle: async () => {}, retry: () => {} }}>{children}</Context.Provider>;
}
function PreviewFavorites({ children }: { children: React.ReactNode }) {
  const [favorites, setFavorites] = useState<readonly string[]>([]);
  const toggle = useCallback(async (id: string) => { if (ids.has(id)) setFavorites(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]); }, []);
  return <Context.Provider value={{ ...empty, ids: favorites, available: true, preview: true, toggle, retry: () => {} }}>{children}</Context.Provider>;
}
function AccountFavorites({ account, children }: { account: string; children: React.ReactNode }) {
  const subscribe = useCallback((listener: () => void) => store.subscribe(account, listener), [account]);
  const snapshot = useCallback(() => store.snapshot(account), [account]);
  const state = useSyncExternalStore(subscribe, snapshot, () => pending);
  useEffect(() => { void store.load(account); }, [account]);
  const toggle = useCallback((id: string) => store.toggle(account, id), [account]);
  return <Context.Provider value={{ ...state, available: true, preview: false, toggle, retry: () => { void store.load(account); } }}>{children}</Context.Provider>;
}
export const useExerciseFavorites = () => useContext(Context);
