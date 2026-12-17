// The grocery stores someone picked, and finding stores near them. Pure apart from searchNearbyStores,
// so the parsing and distance rules can be tested without a device.
//
// On iPhone, stores come from Apple Maps (modules/store-search). Elsewhere, or if that finds nothing, they
// come from OpenStreetMap (Overpass API): free and keyless but often slow. Only a rounded point (about
// 100 m) is sent to OpenStreetMap; the stores picked stay on this phone.

export interface GroceryStore {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
}

export interface NearbyStore extends GroceryStore {
  distance: number; // metres from where we searched
}

// iOS watches at most 20 regions per app; keep one spare.
export const MAX_STORES = 19;
// Big enough to cover a supermarket and its car park, small enough not to fire from the street behind.
export const STORE_RADIUS_M = 150;
export const SEARCH_RADIUS_M = 5000;

// The main server is often busy, so a public mirror is tried next.
const OVERPASS_URLS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const SHOP_TYPES = ['supermarket', 'grocery', 'greengrocer', 'wholesale'];

export function distanceMeters(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function formatDistance(m: number): string {
  if (m < 950) return `${Math.max(50, Math.round(m / 50) * 50)} m`;
  return `${(m / 1000).toFixed(m < 9500 ? 1 : 0)} km`;
}

// About 100 m: enough to find nearby stores, not enough to say which house someone is in.
export function roundForSearch(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function overpassQuery(latitude: number, longitude: number, radius = SEARCH_RADIUS_M): string {
  const lat = roundForSearch(latitude);
  const lon = roundForSearch(longitude);
  return `[out:json][timeout:15];nwr["shop"~"^(${SHOP_TYPES.join('|')})$"]["name"](around:${radius},${lat},${lon});out center 60;`;
}

interface OverpassElement {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

function addressOf(tags: Record<string, string>): string {
  const street = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ');
  const parts = [street, tags['addr:city'] ?? tags['addr:suburb']].filter(Boolean);
  return parts.join(', ');
}

// Turns an Overpass answer into stores, nearest first. Drops anything without a name or a point, and the
// same store mapped twice (as a building and a point) when they sit within 60 m of each other.
export function parseOverpass(json: unknown, origin: { latitude: number; longitude: number }): NearbyStore[] {
  const elements = ((json as { elements?: OverpassElement[] })?.elements ?? []);
  const stores: NearbyStore[] = [];
  for (const el of elements) {
    const tags = el.tags ?? {};
    const name = (tags.name ?? tags.brand ?? '').trim();
    const latitude = el.lat ?? el.center?.lat;
    const longitude = el.lon ?? el.center?.lon;
    if (!name || latitude === undefined || longitude === undefined) continue;
    const store = { id: `osm:${el.type}/${el.id}`, name, address: addressOf(tags), latitude, longitude };
    stores.push({ ...store, distance: distanceMeters(origin, store) });
  }
  stores.sort((a, b) => a.distance - b.distance);
  return stores.filter((s, i) => !stores.slice(0, i).some((t) => t.name === s.name && distanceMeters(s, t) < 60));
}

export async function searchNearbyStores(origin: { latitude: number; longitude: number }): Promise<NearbyStore[]> {
  const body = `data=${encodeURIComponent(overpassQuery(origin.latitude, origin.longitude))}`;
  let lastError: unknown = null;
  for (const url of OVERPASS_URLS) {
    // Give up on a busy server after 15 seconds and try the next one.
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 15000);
    try {
      // Overpass turns away requests without a User-Agent, and any Accept other than the default.
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'FridgePal/1.0' }, body, signal: abort.signal });
      if (!res.ok) throw new Error(`Store search failed (${res.status})`);
      return parseOverpass(await res.json(), origin);
    } catch (e) {
      lastError = e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError;
}

// Stores from any source, within the search radius, nearest first, each listed once.
export function nearestFirst(stores: GroceryStore[], origin: { latitude: number; longitude: number }, radius = SEARCH_RADIUS_M): NearbyStore[] {
  const sorted = stores
    .map((s) => ({ ...s, distance: distanceMeters(origin, s) }))
    .filter((s) => s.distance <= radius)
    .sort((a, b) => a.distance - b.distance);
  return sorted.filter((s, i) => !sorted.slice(0, i).some((t) => t.name === s.name && distanceMeters(s, t) < 60));
}

// Adds or removes a store, keeping the list under the iOS region limit. Returns null when full.
export function toggleStore(list: GroceryStore[], store: GroceryStore): GroceryStore[] | null {
  if (list.some((s) => s.id === store.id)) return list.filter((s) => s.id !== store.id);
  if (list.length >= MAX_STORES) return null;
  const { id, name, address, latitude, longitude } = store;
  return [...list, { id, name, address, latitude, longitude }];
}

export function storeRegions(stores: GroceryStore[]) {
  return stores.slice(0, MAX_STORES).map((s) => ({
    identifier: s.id,
    latitude: s.latitude,
    longitude: s.longitude,
    radius: STORE_RADIUS_M,
    notifyOnEnter: true,
    notifyOnExit: true,
  }));
}

export function storesSummary(stores: GroceryStore[]): string {
  if (stores.length === 0) return 'None yet';
  if (stores.length === 1) return stores[0].name;
  return `${stores.length} stores`;
}
