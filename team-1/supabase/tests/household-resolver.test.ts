import { expect, test } from 'bun:test';
import { activeHouseholdFor } from '../functions/_shared/household.ts';

test('recipes and emails use the same database resolver with the intended user', async () => {
  const calls: unknown[] = [];
  const admin = { rpc: async (...args: unknown[]) => { calls.push(args); return { data: 'selected-fridge', error: null }; } };
  expect(await activeHouseholdFor(admin as never, 'alice')).toBe('selected-fridge');
  expect(calls).toEqual([['get_active_household', { target_user_id: 'alice' }]]);
});
test('no remaining membership resolves to null', async () => {
  const admin = { rpc: async () => ({ data: null, error: null }) };
  expect(await activeHouseholdFor(admin as never, 'alice')).toBeNull();
});
test('resolver errors never silently select a different fridge', async () => {
  const admin = { rpc: async () => ({ data: null, error: { message: 'offline' } }) };
  await expect(activeHouseholdFor(admin as never, 'alice')).rejects.toEqual({ message: 'offline' });
});
