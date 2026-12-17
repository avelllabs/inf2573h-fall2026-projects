// iPhone widgets only exist on iOS, so on the web and Android there is nothing to keep in step.
import type { ShoppingModeState } from '@/lib/shoppingMode';

// The real version is widgetSync.ios.ts; Metro picks it on iOS.
export function startWidgetSync(): () => void {
  return () => {};
}

export async function setWidgetSwitch(_shopping: ShoppingModeState): Promise<void> {}
