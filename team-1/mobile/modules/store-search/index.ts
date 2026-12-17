import { requireOptionalNativeModule } from 'expo-modules-core';

export interface AppleStore { id: string; name: string; address: string; latitude: number; longitude: number }

// Apple Maps place search (MapKit), on iOS only. Missing in builds made before this module was added.
export default requireOptionalNativeModule<{ search?: (latitude: number, longitude: number, radius: number) => Promise<AppleStore[]> }>('StoreSearch');
