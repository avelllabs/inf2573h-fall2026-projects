// Shopping mode: on while you're at the store. It comes on by itself when you arrive at one of your
// grocery stores (src/lib/storeGeofence.ts) and goes off when you leave. The manual switch (widget, nudge
// button, Settings > Grocery stores) still works, and always wins over the location.
// Either way it turns itself off after a few hours, so a forgotten switch never leaves the app in store
// mode all week.

export const SHOPPING_MODE_HOURS = 3;

export type ShoppingModeSource = 'manual' | 'location';

export interface ShoppingModeState {
  on: boolean;
  since: string | null;
  // Who turned it on. Only a location start is turned off by leaving the store.
  source?: ShoppingModeSource;
  // The store it came on at (location starts only).
  storeId?: string | null;
  // Turned off by hand while still at this store: don't turn it back on until they've left it.
  pausedStoreId?: string | null;
}
export const SHOPPING_MODE_OFF: ShoppingModeState = { on: false, since: null };

export function shoppingModeOn(state: ShoppingModeState, now: Date = new Date()): boolean {
  if (!state.on || !state.since) return false;
  const age = now.getTime() - new Date(state.since).getTime();
  return age >= 0 && age < SHOPPING_MODE_HOURS * 60 * 60 * 1000;
}

export function startShoppingMode(now: Date = new Date()): ShoppingModeState {
  return { on: true, since: now.toISOString(), source: 'manual' };
}

// Turned off by hand. If the location turned it on, stay off for the rest of this visit.
export function stopShoppingMode(state: ShoppingModeState, now: Date = new Date()): ShoppingModeState {
  const atStore = shoppingModeOn(state, now) && state.source === 'location' ? state.storeId ?? null : null;
  return atStore ? { ...SHOPPING_MODE_OFF, pausedStoreId: atStore } : SHOPPING_MODE_OFF;
}

// The phone arrived at one of the person's stores. Returns null when nothing changes.
export function arriveAtStore(state: ShoppingModeState, storeId: string, now: Date = new Date()): ShoppingModeState | null {
  if (state.pausedStoreId === storeId) return null;
  if (shoppingModeOn(state, now)) return null; // already on: keep whoever turned it on
  return { on: true, since: now.toISOString(), source: 'location', storeId };
}

// The phone left one of the person's stores. Only a location start at that store ends here; a manual
// start keeps going until it's switched off or times out.
export function leaveStore(state: ShoppingModeState, storeId: string, now: Date = new Date()): ShoppingModeState | null {
  const on = shoppingModeOn(state, now);
  if (on && state.source === 'location' && state.storeId === storeId) return SHOPPING_MODE_OFF;
  if (state.pausedStoreId === storeId) return { ...state, pausedStoreId: null };
  return null;
}

// The widget has its own switch, flipped without the app running. When the app next opens it reads the
// widget's value and, if it disagrees with the app, the widget wins: it is the most recent tap.
export function reconcileShoppingMode(widgetOn: boolean | null, app: ShoppingModeState, now: Date = new Date()): ShoppingModeState | null {
  if (widgetOn === null) return null;
  const appOn = shoppingModeOn(app, now);
  if (widgetOn === appOn) return null;
  return widgetOn ? startShoppingMode(now) : stopShoppingMode(app, now);
}
