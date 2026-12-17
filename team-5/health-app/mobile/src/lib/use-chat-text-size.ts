import { useCallback, useEffect, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { chatTextPoints, createChatTextStore, type ChatTextSize, type ChatTextSnapshot } from './chat-text-size';
import { useSession } from './session';
const store = createChatTextStore(AsyncStorage);
export const clearChatTextForDeletedAccount = (account: string) => store.clear(account);
const guest: ChatTextSnapshot = { size: 'default', ready: true, error: null };
const server: ChatTextSnapshot = { ...guest, ready: false };
export function useChatTextSize() {
  const { session } = useSession(); const account = session?.user.id;
  const subscribe = useCallback((listener: () => void) => account ? store.subscribe(account, listener) : () => {}, [account]);
  const snapshot = useCallback(() => account ? store.snapshot(account) : guest, [account]);
  const state = useSyncExternalStore(subscribe, snapshot, () => account ? server : guest);
  useEffect(() => { if (account) void store.load(account); }, [account]);
  const setSize = useCallback(async (size: ChatTextSize) => { if (!account) throw new Error('ACCOUNT_REQUIRED'); await store.save(account, size); }, [account]);
  return { ...state, scale: chatTextPoints[state.size] / 16, points: chatTextPoints[state.size], setSize, account };
}
