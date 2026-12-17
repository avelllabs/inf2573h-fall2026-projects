import { nativeAuthReturnPath } from '../lib/auth-links';

export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  // Expo Router uses this for both cold starts and links opened while the app is active.
  return nativeAuthReturnPath(path) ?? path;
}
