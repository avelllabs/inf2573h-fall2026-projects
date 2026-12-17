import { decodeSpec, type NudgeActionId, type NudgeSpec } from '@/lib/nudgeCopy';

// What a banner button does. In the app a button opens the right screen; it never changes the fridge
// on its own, because Used it and Tossed carry rewards and a reason that the fridge screen owns.

export type NudgeActionResult =
  | { type: 'route'; href: string }
  | { type: 'shopping_mode' }
  | { type: 'dismiss' };

export function resolveNudgeAction(id: NudgeActionId, spec: Pick<NudgeSpec, 'itemIds'>): NudgeActionResult {
  const one = spec.itemIds?.length === 1 ? spec.itemIds[0] : null;
  switch (id) {
    case 'used':
    case 'tossed':
    case 'still_good':
      return { type: 'route', href: one ? `/item/${one}` : '/' };
    case 'ideas':
    case 'cook':
    case 'other_recipe':
      return { type: 'route', href: '/?tab=recipes' };
    case 'show':
    case 'check_fridge':
      return { type: 'route', href: '/' };
    case 'scan':
      return { type: 'route', href: '/add' };
    case 'shopping_mode':
      return { type: 'shopping_mode' };
    // No shopping list on this branch yet, and snoozing needs the notification scheduler.
    case 'add_to_list':
    case 'not_now':
    case 'not_tonight':
    case 'snooze':
      return { type: 'dismiss' };
  }
}

// What a tap on a notification button should do. `null` means it wasn't a button on one of our
// nudges (a plain tap on the message, or a push from the server), so the usual handling applies.
export function resolveNotificationAction(actionIdentifier: string, defaultIdentifier: string, data: Record<string, unknown> | undefined): NudgeActionResult | null {
  if (actionIdentifier === defaultIdentifier) return null;
  const spec = decodeSpec(data?.spec);
  if (!spec || !spec.actions.some((a) => a.id === actionIdentifier)) return null;
  return resolveNudgeAction(actionIdentifier as NudgeActionId, spec);
}
