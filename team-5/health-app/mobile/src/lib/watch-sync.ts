import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { randomUUID } from 'expo-crypto';
import { accountRequest } from './account-request';
import { finishWorkout } from './workouts-api';
import { createWatchSync, type WatchPhoneRecord } from './watch-sync-engine';
import { createWatchStorage } from './watch-storage';
import { sendPlan, sendAck, revoke, clearResult } from './watch-native';

const storage = createWatchStorage({
  get: key => Platform.OS === 'web' ? Promise.resolve(null) : SecureStore.getItemAsync(key),
  set: async (key, value) => {
    if (Platform.OS === 'web') throw new Error('Use the installed phone app to connect a watch.');
    await SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  },
  remove: key => SecureStore.deleteItemAsync(key),
}, randomUUID);
async function ownerAccount(owner: string) {
  const account = await accountRequest();
  if (account.userId !== owner) throw new Error('Your account changed. Open Watch again.');
  return account;
}
const controller = createWatchSync({
  read: async owner => { const raw = await storage.read(owner); return raw ? JSON.parse(raw) as WatchPhoneRecord : null; },
  write: (owner, record) => storage.write(owner, record === null ? null : JSON.stringify(record)),
  assertOwner: async owner => { await ownerAccount(owner); },
  uuid: randomUUID, now: Date.now, sendPlan, sendAck, revoke, clearResult, finish: finishWorkout,
});
export type { WatchPhoneState } from './watch-sync-engine';
export const loadWatchState = controller.load;
export const dispatchRoutineToWatch = controller.dispatch;
export const retryWatchDispatch = controller.retryDispatch;
export const reviewWatchResult = controller.review;
export const saveWatchResult = controller.save;
export const disconnectWatch = controller.disconnect;
export const clearWatchForDeletedAccount = controller.retire;
