import { writeFileSync } from 'node:fs';
import { plans } from '../src/lib/entitlements';
const number = (n: number) => (Number.isFinite(n) ? String(n) : 'null');
const values = (['free', 'pro'] as const)
  .map((p) => `('${p}',${number(plans[p].cycles)},${number(plans[p].people)})`)
  .join(',');
const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
const file = `../supabase/migrations/${stamp}_sync_entitlements.sql`;
writeFileSync(
  file,
  `-- Generated from steep/src/lib/entitlements.ts.\ninsert into public.steep_plan_limits(plan,cycles,people) values ${values} on conflict(plan) do update set cycles=excluded.cycles,people=excluded.people;\n`,
);
console.log(`Wrote ${file}. Apply this migration with Supabase before deploying changed limits.`);
