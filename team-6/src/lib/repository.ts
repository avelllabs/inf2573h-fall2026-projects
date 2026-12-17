import 'server-only';
import { supabase } from './supabase/server';
import { emptyWorkspace } from './seed';
import type { Workspace } from './types';
import type { Command } from './commands';
type Db = Awaited<ReturnType<typeof supabase>>;
/** Every query filters by user id, so a service client (the MCP route) can pass its own `db`. */
export async function loadWorkspace(id: string, client?: Db): Promise<Workspace> {
  const db = client ?? (await supabase());
  const tables = [
    'profiles',
    'people',
    'chats',
    'action_items',
    'person_memory',
    'chat_scores',
    'subscriptions',
    'chat_usage',
    'moments',
    'practice_sessions',
  ] as const;
  const results = await Promise.all(
    tables.map(async (t) => {
      const all: Record<string, unknown>[] = [];
      for (let offset = 0; ; offset += 1000) {
        const result = await db
          .from(t)
          .select('*')
          .eq(t === 'profiles' ? 'id' : 'user_id', id)
          .range(offset, offset + 999);
        if (result.error) return { data: null, error: result.error };
        all.push(...result.data);
        if (result.data.length < 1000) return { data: all, error: null };
      }
    }),
  );
  for (const r of results)
    if (r.error)
      throw new Error('Your workspace could not be loaded. Check the database migration.');
  const base = emptyWorkspace(id);
  return {
    profile: results[0].data?.[0] || base.profile,
    people: results[1].data || [],
    chats: results[2].data || [],
    action_items: results[3].data || [],
    person_memory: results[4].data || [],
    chat_scores: results[5].data || [],
    subscription: results[6].data?.[0] || base.subscription,
    chat_usage: results[7].data || [],
    moments: results[8].data || [],
    practice_sessions: results[9].data || [],
  } as Workspace;
}
export async function execute(command: Command, id: string) {
  const db = await supabase();
  let result;
  switch (command.action) {
    case 'person': {
      const { data } = await db
        .from('people')
        .select('id')
        .eq('id', command.payload.id)
        .maybeSingle();
      result = data
        ? await db
            .from('people')
            .update(command.payload)
            .eq('id', command.payload.id)
            .eq('user_id', id)
        : await db.rpc('add_person', {
            // The table's text and array columns are NOT NULL; the function writes missing keys as
            // null, so a new person always gets the empty defaults first.
            payload: {
              interests: [],
              looking_for: '',
              can_help_with: '',
              rhythm_days: null,
              ...command.payload,
              user_id: id,
              created_at: new Date().toISOString(),
            },
          });
      break;
    }
    case 'deletePerson':
      result = await db.from('people').delete().eq('id', command.payload.id).eq('user_id', id);
      // Moments hold person ids in an array, so they are cleaned in the database function.
      if (!result.error)
        result = await db.rpc('forget_person_moments', { pid: command.payload.id });
      break;
    case 'moment':
      result = await db
        .from('moments')
        .upsert({ ...command.payload, user_id: id }, { onConflict: 'id' });
      break;
    case 'deleteMoment':
      result = await db.from('moments').delete().eq('id', command.payload.id).eq('user_id', id);
      break;
    case 'merge':
      result = await db.rpc('merge_people', {
        source_id: command.payload.source,
        target_id: command.payload.target,
      });
      if (!result.error)
        result = await db.rpc('merge_person_moments', {
          source_id: command.payload.source,
          target_id: command.payload.target,
        });
      break;
    case 'profile':
      result = await db.from('profiles').update(command.payload).eq('id', id);
      break;
    case 'memory': {
      const { data } = await db
        .from('person_memory')
        .select('*')
        .eq('person_id', command.payload.person_id)
        .maybeSingle();
      result = await db.from('person_memory').upsert({
        ...data,
        ...command.payload,
        user_id: id,
        open_loops: data?.open_loops || [],
        edited: true,
        updated_at: new Date().toISOString(),
      });
      break;
    }
    case 'action':
      result = await db
        .from('action_items')
        .update({
          done: command.payload.done,
          completed_at: command.payload.done ? new Date().toISOString() : null,
          ...(command.payload.due_at !== undefined ? { due_at: command.payload.due_at } : {}),
        })
        .eq('id', command.payload.id)
        .eq('user_id', id);
      break;
    case 'chat':
      result = await db
        .from('chats')
        .update(command.payload)
        .eq('id', command.payload.id)
        .eq('user_id', id);
      break;
    case 'practice':
      result = await db.from('practice_sessions').upsert({ ...command.payload, user_id: id });
      break;
    case 'deletePractice':
      result = await db
        .from('practice_sessions')
        .delete()
        .eq('id', command.payload.id)
        .eq('user_id', id);
      break;
    case 'dismiss': {
      const { data } = await db.from('profiles').select('dismissed').eq('id', id).maybeSingle();
      const dismissed = { ...((data?.dismissed as Record<string, string>) || {}) };
      if (command.payload.until === null) delete dismissed[command.payload.id];
      else dismissed[command.payload.id] = command.payload.until;
      result = await db.from('profiles').update({ dismissed }).eq('id', id);
      break;
    }
    case 'learning':
      result = await db.from('profiles').update({ learning: command.payload }).eq('id', id);
      break;
  }
  if (result?.error) throw new Error(result.error.message);
}
