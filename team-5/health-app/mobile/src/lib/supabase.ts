import 'react-native-url-polyfill/auto';
import { AppState, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { createClient, processLock } from '@supabase/supabase-js';
import { cleanWebAuthReturn } from './auth-links';
import { createAccountAuthStorage, createMemoryAuthStorage } from './account-auth-storage';

if (Platform.OS === 'web') cleanWebAuthReturn();

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const configured = Boolean(url && key);
const secureStorage = {
  getItem: (name: string) => SecureStore.getItemAsync(name),
  setItem: (name: string, value: string) => SecureStore.setItemAsync(name, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
  removeItem: (name: string) => SecureStore.deleteItemAsync(name),
};
// Keep the SDK's existing default key so this release retains installed sessions.
const legacySessionKey = url ? `sb-${new URL(url).hostname.split('.')[0]}-auth-token` : 'forme-auth-token';
// Supabase broadcasts sessions under storageKey. A per-tab key also prevents
// another tab's SDK from distributing bearer tokens or changing this account.
const sessionKey = Platform.OS === 'web' ? legacySessionKey + '.tab.' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) : legacySessionKey;
const retirementPrefix = legacySessionKey + '.deleted.';
const webStorage = createMemoryAuthStorage(legacySessionKey, () => [
  ...(typeof localStorage === 'undefined' ? [] : [localStorage]),
  ...(typeof sessionStorage === 'undefined' ? [] : [sessionStorage]),
], retirementPrefix);
const authStorage = createAccountAuthStorage(Platform.OS === 'web' ? webStorage : secureStorage, sessionKey, {
  retirementPrefix,
});
export const isAccountSessionRetired = authStorage.isRetired;
export const retireDeletedAccountSession = authStorage.retire;
export function subscribeAccountSessionRetirement(listener: (owner: string) => void) {
  const stop = authStorage.subscribe(listener);
  const onStorage = (event: StorageEvent) => authStorage.observeStorageChange(event.key, event.newValue);
  if (Platform.OS === 'web' && typeof window !== 'undefined') window.addEventListener('storage', onStorage);
  return () => { stop(); if (Platform.OS === 'web' && typeof window !== 'undefined') window.removeEventListener('storage', onStorage); };
}
function makeClient() { return configured ? createClient(url!, key!, {
  auth: {
    storage: authStorage.createStorage(), storageKey: sessionKey,
    // Confirmation links verify email on the server. Only explicit password login creates a session here.
    persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, lock: processLock,
  },
}) : null; }
export let supabase = makeClient();
const clientListeners = new Set<() => void>();
export function subscribeSupabaseClient(listener: () => void) {
  clientListeners.add(listener); return () => { clientListeners.delete(listener); };
}
authStorage.subscribeGeneration(() => {
  const previous = supabase;
  // dispose stops background listeners, while the storage generation also blocks
  // in-flight old SDK work that dispose intentionally does not abort.
  void previous?.auth.dispose().catch(() => {});
  supabase = makeClient();
  clientListeners.forEach(listener => listener());
});

export function watchAppState() {
  const client = supabase;
  if (!client || Platform.OS === 'web') return () => {};
  if (AppState.currentState === 'active') client.auth.startAutoRefresh();
  const subscription = AppState.addEventListener('change', state => {
    if (state === 'active') client.auth.startAutoRefresh();
    else client.auth.stopAutoRefresh();
  });
  return () => { subscription.remove(); client.auth.stopAutoRefresh(); };
}
