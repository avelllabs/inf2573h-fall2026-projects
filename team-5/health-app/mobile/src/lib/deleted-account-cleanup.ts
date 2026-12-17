import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearOnboardingForDeletedAccount, clearDraft } from './onboarding-draft';
import { clearWorkoutForDeletedAccount } from './workout-context';
import { clearChatTextForDeletedAccount } from './use-chat-text-size';
import { clearAppearanceForDeletedAccount } from './use-coach-appearance';
import { clearBodyReviewForAccount } from './body-advice';
import { clearRemindersAfterAccountDeletion } from './notifications';
import { retireDeletedAccountSession } from './supabase';
import { clearExerciseFavoritesForDeletedAccount } from './exercise-favorites-context';
import { clearWatchForDeletedAccount } from './watch-sync';

const prefix = 'form.deleted-account.cleanup.v1.';
const queues = new Map<string, Promise<void>>();
/** Only a verified server deletion receipt reaches this function; no bearer or health data is retained. */
export function finishDeletedAccountCleanup(account: string): Promise<void> {
  const operation = (queues.get(account) ?? Promise.resolve()).catch(() => {}).then(async () => {
    if (!account) throw new Error('ACCOUNT_REQUIRED');
    // Persist the cleanup intent before touching device copies. A restart can finish it.
    await AsyncStorage.setItem(prefix + account, JSON.stringify({ version: 1, user_id: account }));
    clearBodyReviewForAccount(account);
    const results = await Promise.allSettled([
      clearOnboardingForDeletedAccount(account), clearWorkoutForDeletedAccount(account),
      clearChatTextForDeletedAccount(account), clearAppearanceForDeletedAccount(account),
      clearRemindersAfterAccountDeletion(account),
      clearExerciseFavoritesForDeletedAccount(account),
      clearWatchForDeletedAccount(account),
    ]);
    if (results.some(result => result.status === 'rejected')) throw new Error('DEVICE_CLEANUP_PENDING');
    // Owner comparison, guest cleanup and session removal share the auth-storage
    // lock with every sign-in write. Public signOut cannot pin an owner.
    await retireDeletedAccountSession(account, clearDraft);
    await AsyncStorage.removeItem(prefix + account);
  });
  queues.set(account, operation); return operation;
}

/** Safe startup recovery reads only deletion markers, never unrelated stored records. */
export async function resumeDeletedAccountCleanup() {
  const keys = (await AsyncStorage.getAllKeys()).filter(key => key.startsWith(prefix));
  for (const key of keys) {
    const account = key.slice(prefix.length);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(account)) continue;
    let value: unknown;
    try { value = JSON.parse(await AsyncStorage.getItem(key) ?? 'null'); } catch { continue; }
    if (value && typeof value === 'object' && (value as Record<string, unknown>).version === 1 && (value as Record<string, unknown>).user_id === account) await finishDeletedAccountCleanup(account);
  }
}
