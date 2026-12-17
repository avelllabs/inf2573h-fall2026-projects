import FormeWatch, { type WatchNativeState } from '../../modules/forme-watch';

export type { WatchNativeState };
const unavailable: WatchNativeState = { supported: false, activated: false, reachable: false, paired: false, bindingPairingId: null, pendingResults: [] };
let owner: string | null = null;
let ownerUpdate: Promise<void> = Promise.resolve();

function currentResult(raw: string) {
  if (!owner || raw.length > 90_000) return false;
  try { return JSON.parse(raw)?.ownerId === owner; } catch { return false; }
}
function visibleState(state: WatchNativeState): WatchNativeState {
  return { ...state, pendingResults: state.pendingResults.filter(currentResult) };
}
function native() {
  if (!FormeWatch) throw new Error('This build does not include the watch connection. Install the new native Forme build.');
  return FormeWatch;
}

/** Set immediately for JS privacy; serialize native retirement so a late sign-out cannot clear a new owner. */
export function setWatchActiveOwner(nextOwner: string | null): Promise<void> {
  owner = nextOwner;
  const run = ownerUpdate.catch(() => {}).then(() => FormeWatch?.setActiveOwner(nextOwner));
  ownerUpdate = run;
  return run;
}
export async function getWatchNativeState(): Promise<WatchNativeState> {
  await ownerUpdate;
  return FormeWatch ? visibleState(await FormeWatch.getState()) : unavailable;
}
export async function sendPlan(json: string): Promise<void> { await ownerUpdate; await native().sendPlan(json); }
export async function sendAck(json: string): Promise<void> { await ownerUpdate; await native().sendAck(json); }
export async function revoke(json: string): Promise<void> { await ownerUpdate; await native().revoke(json); }
export async function clearResult(sessionId: string): Promise<void> { await ownerUpdate; await native().clearResult(sessionId); }
export function subscribeWatchMessages(callback: (event: { json: string }) => void): () => void {
  const subscription = FormeWatch?.addListener('onWatchMessage', event => { if (currentResult(event.json)) callback(event); });
  return () => subscription?.remove();
}
export function subscribeWatchStatus(callback: (state: WatchNativeState) => void): () => void {
  const subscription = FormeWatch?.addListener('onWatchStatus', state => callback(visibleState(state)));
  return () => subscription?.remove();
}
