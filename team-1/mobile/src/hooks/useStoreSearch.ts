import { useCallback, useState } from 'react';

import StoreSearch from '../../modules/store-search';
import { nearestFirst, SEARCH_RADIUS_M, searchNearbyStores, type NearbyStore } from '@/lib/groceryStores';
import { currentPosition, placeFromText, requestWhileUsingLocation } from '@/lib/storeGeofence';

// Apple Maps first (fast, iPhone only), OpenStreetMap when it isn't there or finds nothing.
async function findStores(origin: { latitude: number; longitude: number }): Promise<NearbyStore[]> {
  if (StoreSearch?.search) {
    const apple = await StoreSearch.search(origin.latitude, origin.longitude, SEARCH_RADIUS_M).catch(() => []);
    const near = nearestFirst(apple, origin);
    if (near.length) return near;
  }
  return searchNearbyStores(origin);
}

export type StoreSearchStatus = 'idle' | 'searching' | 'ready' | 'noLocation' | 'noPlace' | 'error';

// Finding grocery stores to pick from, near the phone or near an address. Shared by the onboarding step
// and Settings > Grocery stores.
export function useStoreSearch() {
  const [status, setStatus] = useState<StoreSearchStatus>('idle');
  const [results, setResults] = useState<NearbyStore[]>([]);
  const [near, setNear] = useState<string | null>(null);

  const run = useCallback(async (origin: { latitude: number; longitude: number }, label: string) => {
    try {
      const stores = await findStores(origin);
      setResults(stores);
      setNear(label);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, []);

  const searchNearMe = useCallback(async () => {
    setStatus('searching');
    if (!(await requestWhileUsingLocation())) return setStatus('noLocation');
    const here = await currentPosition();
    if (!here) return setStatus('noLocation');
    await run(here, 'you');
  }, [run]);

  const searchNear = useCallback(async (text: string) => {
    const query = text.trim();
    if (!query) return;
    setStatus('searching');
    const place = await placeFromText(query);
    if (!place) return setStatus('noPlace');
    await run(place, query);
  }, [run]);

  return { status, results, near, searchNearMe, searchNear };
}

export function storeSearchMessage(status: StoreSearchStatus): string | null {
  switch (status) {
    case 'noLocation':
      return 'Location is off for FridgePal, so we can’t look nearby. Search by address or postal code instead.';
    case 'noPlace':
      return 'We couldn’t find that place. Try a street address or postal code.';
    case 'error':
      return 'Store search isn’t working right now. Check your connection and try again.';
    default:
      return null;
  }
}
