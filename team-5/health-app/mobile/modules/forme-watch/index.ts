import { requireOptionalNativeModule, NativeModule } from 'expo';

export type WatchNativeState = {
  supported: boolean;
  activated: boolean;
  reachable: boolean;
  paired: boolean;
  bindingPairingId: string | null;
  pendingResults: string[];
  error?: string;
};

type WatchEvents = {
  onWatchMessage: (event: { json: string }) => void;
  onWatchStatus: (event: WatchNativeState) => void;
};

export declare class FormeWatchModule extends NativeModule<WatchEvents> {
  getState(): Promise<WatchNativeState>;
  setActiveOwner(ownerId: string | null): Promise<void>;
  sendPlan(json: string): Promise<void>;
  sendAck(json: string): Promise<void>;
  revoke(json: string): Promise<void>;
  clearResult(sessionId: string): Promise<void>;
}

export default requireOptionalNativeModule<FormeWatchModule>('FormeWatch');
