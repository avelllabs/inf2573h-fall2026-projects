import type { FormeWatchModule } from './index';

// Web and Device Studio cannot pair with a physical watch.
const nativeModule: FormeWatchModule | null = null;
export default nativeModule;
