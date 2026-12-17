/*
 * The plan limits in code must match the limits the database enforces. The migration lives in the
 * team's app repository (INF2573-Team-6/supabase), next to the app there but not next to this
 * copy, so the file is found through GRID_MIGRATIONS_DIR or the app's original ../supabase path.
 * When neither exists the check is skipped and says why, instead of failing on a missing file.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { plans } from '../src/lib/entitlements';

const FILE = '202610150004_usage.sql';
const dir = [process.env.GRID_MIGRATIONS_DIR, '../supabase/migrations'].find(
  (d): d is string => !!d && existsSync(join(d, FILE)),
);

describe.skipIf(!dir)('database entitlement contract (needs the Supabase migrations)', () => {
  it('ships generated database limits that match the single product config', () => {
    const sql = readFileSync(join(dir!, FILE), 'utf8');
    expect(sql).toContain(`('free',${plans.free.cycles},${plans.free.people})`);
    expect(sql).toContain("('pro',null,null)");
    expect(sql).toContain('if exists(select 1 from chats where id=new.id) then return new;end if;');
    expect(sql).toContain('references public.profiles(id) on delete cascade');
  });
});
