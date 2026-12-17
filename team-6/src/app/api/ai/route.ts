import { NextResponse } from 'next/server';
import { z } from 'zod';
import { identity, supabase } from '@/lib/supabase/server';
import { loadWorkspace } from '@/lib/repository';
import {
  generatePrepBrief,
  generateDebrief,
  updatePersonMemory,
  scoreChat,
  provider,
} from '@/lib/ai/provider';
import { cleanNotes, rateLimit, safeRequest } from '@/lib/security';
import { canCreate, monthlyCycles } from '@/lib/entitlements';
import { chatKinds, debriefSchema, type Workspace, type Chat } from '@/lib/types';
const requestSchema = z.object({
  kind: z.enum(['prep', 'debrief']),
  chat_kind: z.enum(chatKinds).optional(),
  person_id: z.uuid(),
  chat_id: z.uuid().optional(),
  goal: z.string().trim().max(1500).default(''),
  duration: z.number().int().min(5).max(120).default(30),
  nerves: z.string().max(2000).default(''),
  scheduled_at: z.iso.datetime().nullable().optional(),
  notes: z.string().max(100000).default(''),
  demoState: z.unknown().optional(),
  /** Debrief only: return Grid's draft for review without saving anything. */
  preview: z.boolean().optional(),
  /** Debrief only: the draft as the person reviewed it. Saved as-is; no new draft is written. */
  reviewed: debriefSchema.optional(),
});
export const maxDuration = 180;
export async function POST(req: Request) {
  const user = await identity();
  if (!user) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  try {
    safeRequest(req);
    if (!rateLimit(user.id))
      return NextResponse.json(
        {
          error:
            'Let’s take a short break. You can make 20 AI requests per hour. Your input is saved.',
        },
        { status: 429 },
      );
    const input = requestSchema.parse(await req.json());
    // No-key output is allowed in development/demo; private production accounts fail explicitly.
    if (!process.env.AI_API_KEY && process.env.NODE_ENV === 'production' && !user.demo)
      throw new Error(
        'AI is not configured yet. Your notes are preserved. Please try again later.',
      );
    const s = user.demo ? (input.demoState as Workspace) : await loadWorkspace(user.id);
    if (!s?.profile || !Array.isArray(s.people) || !Array.isArray(s.chats))
      throw new Error('Please reload your workspace.');
    const person = s.people.find((p) => p.id === input.person_id);
    if (!person) throw new Error('Choose a person first.');
    const prior = s.chats
      .filter((c) => c.person_id === person.id && c.status === 'debriefed')
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const existingMemory = s.person_memory.find((m) => m.person_id === person.id);
    const plan = s.subscription.plan;
    const history = plan === 'pro' ? prior : prior.slice(0, 1);
    let memory =
      plan === 'pro' || existingMemory?.edited
        ? existingMemory
        : existingMemory
          ? {
              ...existingMemory,
              summary: prior[0]?.debrief_json?.summary || '',
              open_loops: s.action_items
                .filter((a) => a.person_id === person.id && !a.done)
                .map((a) => a.text),
            }
          : undefined;
    if (memory)
      memory = {
        ...memory,
        open_loops: memory.open_loops.filter(
          (loop) =>
            !s.action_items.some((a) => a.person_id === person.id && a.done && a.text === loop),
        ),
      };
    const existing = input.chat_id
      ? s.chats.find((c) => c.id === input.chat_id && c.person_id === person.id)
      : undefined;
    if (input.chat_id && !existing) throw new Error('This chat could not be found.');
    if (!existing && !canCreate(plan, 'cycles', monthlyCycles(s.chat_usage || s.chats)))
      return NextResponse.json(
        {
          error:
            'You have used this month’s 3 conversation preps. Your draft is saved, and existing conversations and exports stay available.',
          upgrade: true,
        },
        { status: 403 },
      );
    const now = new Date().toISOString();
    const base: Chat = existing || {
      id: crypto.randomUUID(),
      user_id: user.id,
      person_id: person.id,
      kind: input.chat_kind || 'coffee',
      goal: input.goal,
      duration: input.duration,
      nerves: input.nerves,
      scheduled_at: input.scheduled_at || null,
      status: 'prepped',
      prep_json: null,
      debrief_json: null,
      notes_raw: '',
      created_at: now,
      debriefed_at: null,
      checked_questions: [],
      follow_up_sent: false,
    };
    let bundle;
    if (input.kind === 'prep') {
      if (input.goal.length < 8)
        throw new Error('Give your chat a specific goal, at least a few words.');
      if (existing)
        throw new Error('This chat already has a preparation. Start a new chat for a new brief.');
      const prep = await generatePrepBrief(
        s.profile,
        person,
        input.goal,
        history,
        memory,
        input.duration,
        input.nerves,
      );
      bundle = { chat: { ...base, prep_json: prep }, mode: provider().mode, truncated: false };
    } else {
      if (existing?.status === 'debriefed')
        throw new Error('This chat already has a debrief. Your original notes are safe.');
      const { notes, truncated } = cleanNotes(input.notes);
      if (input.preview) {
        const draft = await generateDebrief(s.profile, person, base.prep_json, notes);
        return NextResponse.json({ draft, mode: provider().mode, truncated });
      }
      if (input.reviewed && !notes.trim()) throw new Error('Add your notes before saving.');
      const debrief =
        input.reviewed || (await generateDebrief(s.profile, person, base.prep_json, notes));
      const previous = s.action_items.filter(
        (a) =>
          a.person_id === person.id &&
          a.owner === 'me' &&
          a.chat_id !== base.id &&
          (!a.completed_at || a.completed_at <= now),
      );
      const [nextMemory, scores] = await Promise.all([
        updatePersonMemory(person, debrief, memory),
        scoreChat(base.prep_json, debrief, notes, base.goal, previous, history),
      ]);
      bundle = {
        chat: {
          ...base,
          status: 'debriefed' as const,
          debrief_json: debrief,
          notes_raw: input.notes,
          debriefed_at: now,
        },
        memory: {
          person_id: person.id,
          user_id: user.id,
          ...nextMemory,
          edited: memory?.edited || false,
          updated_at: now,
        },
        actions: debrief.action_items.map((a) => ({
          id: crypto.randomUUID(),
          user_id: user.id,
          person_id: person.id,
          chat_id: base.id,
          text: a.text,
          owner: a.owner,
          due_hint: a.due_hint,
          due_at: null,
          done: false,
          completed_at: null,
        })),
        score: { chat_id: base.id, user_id: user.id, scores, created_at: now },
        mode: provider().mode,
        truncated,
      };
    }
    bundle.chat.ai_mode = base.ai_mode === 'mock' || provider().mode === 'mock' ? 'mock' : 'live';
    if (!user.demo) {
      const { error } = await (await supabase()).rpc('save_chat_bundle', { payload: bundle });
      if (error) throw new Error(error.message);
    }
    return NextResponse.json(bundle);
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof Error
            ? e.message
            : 'Something went wrong. Your input is preserved; please try again.',
      },
      { status: 400 },
    );
  }
}
