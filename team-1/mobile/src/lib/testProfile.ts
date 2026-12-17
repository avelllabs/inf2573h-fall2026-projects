// Usability-test profiles: a throwaway anonymous account (no Google, no email) that starts like a
// brand-new user and is erased completely when the session ends. Real accounts are never touched.
import { posthog } from '@/lib/posthog';
import { signOutWithSmartReminders } from '@/lib/smartReminders';
import { supabase } from '@/lib/supabase';
import { useFridgeStore } from '@/store/fridgeStore';

export type TestProfileResult = { ok: true } | { ok: false; message: string };

async function startFresh(): Promise<TestProfileResult> {
  if (!supabase) return { ok: false, message: 'Test profiles need a connection to FridgePal’s server.' };
  useFridgeStore.getState().resetLocal();
  posthog?.reset();
  const { error } = await supabase.auth.signInAnonymously();
  if (error) {
    const disabled = /anonymous/i.test(error.message);
    return {
      ok: false,
      message: disabled
        ? 'Test profiles are turned off on the server. Turn on anonymous sign-ins in Supabase, then try again.'
        : 'Couldn’t start a test profile. Check your connection and try again.',
    };
  }
  posthog?.capture('test_profile_started');
  return { ok: true };
}

// Signs out of the current account and opens a blank test profile.
export async function startTestProfile(): Promise<TestProfileResult> {
  await signOutWithSmartReminders();
  return startFresh();
}

// Deletes the test profile and everything in it, then either opens a new one or signs out.
export async function eraseTestProfile(next: 'restart' | 'exit'): Promise<TestProfileResult> {
  if (!supabase) return { ok: false, message: 'Test profiles need a connection to FridgePal’s server.' };
  posthog?.capture('test_profile_erased', { next });
  const { error } = await supabase.functions.invoke('delete-account', { method: 'POST' });
  if (error) return { ok: false, message: 'Couldn’t erase the test profile. Check your connection and try again.' };
  await signOutWithSmartReminders();
  useFridgeStore.getState().resetLocal();
  posthog?.reset();
  return next === 'restart' ? startFresh() : { ok: true };
}
