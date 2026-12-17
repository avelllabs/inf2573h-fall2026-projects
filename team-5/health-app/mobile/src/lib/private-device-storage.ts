import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { createChunkedPrivateStorage, type PrivateStorage } from './sensitive-storage';

// Native values cannot migrate to a different iOS device. Android SecureStore's
// own backup exclusions still need to be present in the installed native binary.
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const memory = new Map<string, string>();
export const privateDeviceStorage: PrivateStorage = Platform.OS === 'web' ? {
  getItem: async key => memory.get(key) ?? null,
  setItem: async (key, value) => { memory.set(key, value); },
  removeItem: async key => { memory.delete(key); },
} : createChunkedPrivateStorage({
  getItem: key => SecureStore.getItemAsync(key, options),
  setItem: (key, value) => SecureStore.setItemAsync(key, value, options),
  removeItem: key => SecureStore.deleteItemAsync(key, options),
}, () => Crypto.randomUUID());
