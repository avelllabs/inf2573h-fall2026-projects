import { Platform, useWindowDimensions } from 'react-native';

export const WEB_COLUMN = 430;

// The space the app really has: the window, or the phone-width column in a wide browser.
export function useAppSize() {
  const { width, height } = useWindowDimensions();
  return { width: Platform.OS === 'web' ? Math.min(width, WEB_COLUMN) : width, height };
}
