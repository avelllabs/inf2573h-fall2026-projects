import { expect, test } from 'bun:test';

const m = await import('../src/lib/shoppingMode.ts');
const g = await import('../src/lib/groceryStores.ts');

const t0 = new Date('2026-11-30T15:00:00Z');
const later = (min) => new Date(t0.getTime() + min * 60 * 1000);

test('arriving at a store turns shopping mode on; leaving that store turns it off', () => {
  const on = m.arriveAtStore(m.SHOPPING_MODE_OFF, 'a', t0);
  expect(on).toEqual({ on: true, since: t0.toISOString(), source: 'location', storeId: 'a' });
  expect(m.leaveStore(on, 'b', later(5))).toBeNull(); // a different store
  expect(m.leaveStore(on, 'a', later(20))).toEqual(m.SHOPPING_MODE_OFF);
});

test('a manual start is not changed by arriving or leaving', () => {
  const manual = m.startShoppingMode(t0);
  expect(manual.source).toBe('manual');
  expect(m.arriveAtStore(manual, 'a', later(1))).toBeNull();
  expect(m.leaveStore(manual, 'a', later(30))).toBeNull();
});

test('switched off by hand at the store: stays off until they leave, then works again', () => {
  const on = m.arriveAtStore(m.SHOPPING_MODE_OFF, 'a', t0);
  const off = m.stopShoppingMode(on, later(2));
  expect(off).toEqual({ on: false, since: null, pausedStoreId: 'a' });
  expect(m.arriveAtStore(off, 'a', later(3))).toBeNull(); // GPS jitter re-entry
  const left = m.leaveStore(off, 'a', later(10));
  expect(left.pausedStoreId).toBeNull();
  expect(m.arriveAtStore(left, 'a', later(60)).on).toBe(true);
});

test('the widget turning it off at the store also pauses that store', () => {
  const on = m.arriveAtStore(m.SHOPPING_MODE_OFF, 'a', t0);
  expect(m.reconcileShoppingMode(false, on, later(1))).toEqual({ on: false, since: null, pausedStoreId: 'a' });
});

test('the 3-hour timeout still applies to a location start', () => {
  const on = m.arriveAtStore(m.SHOPPING_MODE_OFF, 'a', t0);
  expect(m.shoppingModeOn(on, later(179))).toBe(true);
  expect(m.shoppingModeOn(on, later(181))).toBe(false);
  expect(m.arriveAtStore(on, 'b', later(200)).storeId).toBe('b');
});

test('Overpass results become named stores, nearest first, without duplicates', () => {
  const origin = { latitude: 43.6629, longitude: -79.3957 };
  const json = {
    elements: [
      { type: 'way', id: 2, center: { lat: 43.67, lon: -79.39 }, tags: { shop: 'supermarket', name: 'Loblaws', 'addr:housenumber': '60', 'addr:street': 'Carlton Street', 'addr:city': 'Toronto' } },
      { type: 'node', id: 1, lat: 43.6635, lon: -79.3960, tags: { shop: 'supermarket', name: 'No Frills' } },
      { type: 'node', id: 3, lat: 43.67001, lon: -79.39001, tags: { shop: 'supermarket', name: 'Loblaws' } },
      { type: 'node', id: 4, lat: 43.664, lon: -79.397, tags: { shop: 'supermarket' } },
    ],
  };
  const stores = g.parseOverpass(json, origin);
  expect(stores.map((s) => s.name)).toEqual(['No Frills', 'Loblaws']);
  expect(stores[0].id).toBe('osm:node/1');
  expect(stores[1].address).toBe('60 Carlton Street, Toronto');
  expect(stores[0].distance).toBeLessThan(100);
});

test('the search only sends a rounded point', () => {
  const q = g.overpassQuery(43.662912, -79.395712);
  expect(q).toContain('around:5000,43.663,-79.396');
  expect(q).not.toContain('43.6629');
});

test('picking stores stops at the iOS region limit', () => {
  let list = [];
  for (let i = 0; i < g.MAX_STORES; i++) list = g.toggleStore(list, { id: `s${i}`, name: 'S', address: '', latitude: 0, longitude: 0, distance: 5 });
  expect(list.length).toBe(g.MAX_STORES);
  expect(list[0].distance).toBeUndefined(); // only what's needed is kept
  expect(g.toggleStore(list, { id: 'extra', name: 'X', address: '', latitude: 0, longitude: 0 })).toBeNull();
  expect(g.toggleStore(list, list[0]).length).toBe(g.MAX_STORES - 1);
  expect(g.storeRegions(list)[0]).toEqual({ identifier: 's0', latitude: 0, longitude: 0, radius: g.STORE_RADIUS_M, notifyOnEnter: true, notifyOnExit: true });
});

test('distances read naturally', () => {
  expect(g.formatDistance(20)).toBe('50 m');
  expect(g.formatDistance(430)).toBe('450 m');
  expect(g.formatDistance(1234)).toBe('1.2 km');
  expect(g.formatDistance(12500)).toBe('13 km');
});

test('Apple Maps results are sorted, trimmed to the search area and de-duplicated', () => {
  const origin = { latitude: 43.6629, longitude: -79.3957 };
  const s = (id, name, lat, lon) => ({ id, name, address: '', latitude: lat, longitude: lon });
  const out = g.nearestFirst([s('a', 'Metro', 43.67, -79.39), s('b', 'Metro', 43.67002, -79.39), s('c', 'FreshCo', 43.663, -79.396), s('d', 'Far', 44.5, -79.4)], origin);
  expect(out.map((x) => x.id)).toEqual(['c', 'a']);
});
