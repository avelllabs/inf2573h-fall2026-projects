import { expect, test } from 'bun:test';

const { resolveNudgeAction } = await import('../src/lib/nudgeActions.ts');

test('buttons open the right screen and never touch the fridge themselves', () => {
  expect(resolveNudgeAction('used', { itemIds: ['abc'] })).toEqual({ type: 'route', href: '/item/abc' });
  expect(resolveNudgeAction('tossed', { itemIds: ['abc'] })).toEqual({ type: 'route', href: '/item/abc' });
  expect(resolveNudgeAction('used', { itemIds: ['a', 'b'] })).toEqual({ type: 'route', href: '/' }); // several: pick in the fridge
  expect(resolveNudgeAction('used', {})).toEqual({ type: 'route', href: '/' });
  expect(resolveNudgeAction('ideas', {})).toEqual({ type: 'route', href: '/?tab=recipes' });
  expect(resolveNudgeAction('scan', {})).toEqual({ type: 'route', href: '/add' });
  expect(resolveNudgeAction('shopping_mode', {})).toEqual({ type: 'shopping_mode' });
  expect(resolveNudgeAction('not_now', {})).toEqual({ type: 'dismiss' });
});

test('a button on a nudge resolves to its action; a plain tap or foreign data does not', async () => {
  const c = await import('../src/lib/nudgeCopy.ts');
  const a = await import('../src/lib/nudgeActions.ts');
  const spec = c.eatSoonSpec([{ name: 'Milk', category: 'dairy', daysLeft: 1 }]);
  const data = { spec: c.encodeSpec(spec) };
  expect(a.resolveNotificationAction('ideas', 'DEFAULT', data)).toEqual({ type: 'route', href: '/?tab=recipes' });
  expect(a.resolveNotificationAction('DEFAULT', 'DEFAULT', data)).toBeNull();
  expect(a.resolveNotificationAction('shopping_mode', 'DEFAULT', data)).toBeNull(); // not a button on this nudge
  expect(a.resolveNotificationAction('ideas', 'DEFAULT', { kind: 'smart-reminder' })).toBeNull();
});
