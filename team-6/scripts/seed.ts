import { createClient } from '@supabase/supabase-js';
import { demoWorkspace } from '../src/lib/seed';
const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54321';
if (!/localhost|127\.0\.0\.1/.test(url) && process.env.SEED_ALLOW_REMOTE !== 'true')
  throw new Error('Seeding is local-only unless SEED_ALLOW_REMOTE=true.');
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!key) throw new Error('Set SUPABASE_SERVICE_ROLE_KEY and NEXT_PUBLIC_SUPABASE_URL.');
const db = createClient(url, key, { auth: { persistSession: false } });
const email = process.env.STEEP_SEED_EMAIL || 'demo@steep.example';
const password = process.env.STEEP_SEED_PASSWORD || 'local-steep-only-change-me';
const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
if (error) throw error;
const s = demoWorkspace(data.user.id);
for (const [table, rows, upsert] of [
  ['profiles', [s.profile], true],
  ['people', s.people, false],
  ['chats', s.chats, false],
  ['action_items', s.action_items, false],
  ['person_memory', s.person_memory, false],
  ['chat_scores', s.chat_scores, false],
  ['chat_usage', s.chat_usage || [], false],
  ['subscriptions', [{ ...s.subscription, status: 'seed' }], true],
] as const) {
  const q = upsert
    ? db.from(table).upsert(rows as unknown as Record<string, unknown>[])
    : db.from(table).insert(rows as unknown as Record<string, unknown>[]);
  const { error } = await q;
  if (error) throw new Error(`${table}: ${error.message}`);
}
console.log(
  `Seeded ${email}: 3 people, 3 debriefed chats, actions, memory, and reflections. Use a magic link or the seed password on a local Supabase auth client.`,
);
