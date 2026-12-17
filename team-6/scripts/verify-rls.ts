import { demoWorkspace } from '../src/lib/seed';
import { createClient } from '@supabase/supabase-js';
import assert from 'node:assert/strict';
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!,
  anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
if (!url || !anon || !key) throw new Error('Set all Supabase env variables first.');
const admin = createClient(url, key, { auth: { persistSession: false } });
const users: string[] = [];
try {
  const clients = [];
  for (let i = 0; i < 2; i++) {
    const email = `rls-${crypto.randomUUID()}@example.test`,
      password = crypto.randomUUID() + 'A1!';
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (error) throw error;
    users.push(data.user.id);
    const client = createClient(url, anon, { auth: { persistSession: false } });
    const sign = await client.auth.signInWithPassword({ email, password });
    if (sign.error) throw sign.error;
    clients.push(client);
  }
  const id = crypto.randomUUID();
  let result = await clients[0]
    .from('people')
    .insert({ id, user_id: users[0], name: 'Owner-only test' });
  assert.equal(result.error, null);
  const fixture = demoWorkspace(users[0]);
  const chat = { ...fixture.chats[0], id: crypto.randomUUID(), person_id: id };
  const action = {
    ...fixture.action_items[0],
    id: crypto.randomUUID(),
    chat_id: chat.id,
    person_id: id,
  };
  for (const [table, row] of [
    ['chats', chat],
    ['action_items', action],
    ['person_memory', { ...fixture.person_memory[0], person_id: id }],
    ['chat_scores', { ...fixture.chat_scores[0], chat_id: chat.id }],
  ] as const) {
    const inserted: { error: unknown } = await clients[0]
      .from(table)
      .insert(row as unknown as Record<string, unknown>);
    assert.equal(inserted.error, null);
  }
  const read = await clients[1].from('people').select('*').eq('id', id);
  assert.deepEqual(read.data, []);
  const update = await clients[1]
    .from('people')
    .update({ name: 'Not allowed' })
    .eq('id', id)
    .select();
  assert.deepEqual(update.data, []);
  result = await clients[1].from('people').insert({ user_id: users[0], name: 'Forged ownership' });
  assert.ok(result.error);
  const link = await clients[1]
    .from('chats')
    .insert({ user_id: users[1], person_id: id, goal: 'Cross-owner relationship must fail' });
  assert.ok(link.error);
  const plan = await clients[1]
    .from('subscriptions')
    .update({ plan: 'pro' })
    .eq('user_id', users[1])
    .select();
  assert.ok(plan.error || plan.data?.length === 0);
  for (const table of [
    'profiles',
    'chats',
    'action_items',
    'person_memory',
    'chat_scores',
    'subscriptions',
    'chat_usage',
  ]) {
    const field = table === 'profiles' ? 'id' : 'user_id';
    const rows: { data: unknown; error: unknown } = await clients[1]
      .from(table)
      .select('*')
      .eq(field, users[0]);
    assert.deepEqual(rows.data, []);
  }
  console.log('PASS: cross-user select/update/insert/link and subscription escalation rejected.');
} finally {
  for (const id of users) await admin.auth.admin.deleteUser(id);
}
