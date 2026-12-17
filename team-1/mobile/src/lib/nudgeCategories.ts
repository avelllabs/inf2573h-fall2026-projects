import type { NudgeActionId, NudgeSpec } from '@/lib/nudgeCopy';
import { sampleNudges } from '@/lib/nudgeSamples';

// iPhone notification buttons. A "category" is a named set of buttons; a notification names one, and
// the phone draws its buttons under the message. Pure (no expo imports) so the mapping is tested.

// These only dismiss the notification. They don't open the app, so they work even when it isn't running.
const DISMISS_ONLY: ReadonlySet<NudgeActionId> = new Set(['snooze', 'not_now', 'not_tonight']);

export interface NotificationCategorySpec {
  identifier: string;
  actions: { identifier: string; buttonTitle: string; options: { opensAppToForeground: boolean } }[];
}

// Category ids can't contain ':' or '-', so they are built from action ids, which use '_'.
export function categoryFor(spec: Pick<NudgeSpec, 'actions'>): NotificationCategorySpec | null {
  if (!spec.actions.length) return null;
  return {
    identifier: `nudge_${spec.actions.map((a) => a.id).join('_')}`,
    actions: spec.actions.map((a) => ({ identifier: a.id, buttonTitle: a.label, options: { opensAppToForeground: !DISMISS_ONLY.has(a.id) } })),
  };
}

// Every set of buttons the app can show. The phone forgets categories between launches, so all of them
// are registered each time the app starts.
export function allCategories(): NotificationCategorySpec[] {
  const byId = new Map<string, NotificationCategorySpec>();
  for (const s of sampleNudges()) {
    const c = categoryFor(s.spec);
    if (c) byId.set(c.identifier, c);
  }
  return [...byId.values()];
}
