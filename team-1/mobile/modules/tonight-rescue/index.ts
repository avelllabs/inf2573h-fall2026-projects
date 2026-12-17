import { requireOptionalNativeModule } from 'expo-modules-core';

// Absent on web, Android and builds made before the module was added.
export interface TonightRescueNative {
  isSupported(): boolean;
  current(): string | null;
  start(day: string, state: string): Promise<boolean>;
  update(state: string): Promise<void>;
  end(state: string, linger: boolean): Promise<void>;
  takeActions(): { itemId: string; action: string; at: string }[];
}

export default requireOptionalNativeModule<TonightRescueNative>('TonightRescue');
