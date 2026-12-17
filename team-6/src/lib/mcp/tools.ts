/*
 * Grid as an MCP server: the tools Claude (Desktop, Code, claude.ai) can call.
 *
 * Reads are pure functions over the user's workspace, so they are tested without a database.
 * Writes return a small, explicit change for the route to apply with the user's id on every
 * query. Grid never sends a message on your behalf: there is no tool that emails or posts.
 */
import { z } from 'zod';
import { recommend, REC_LABEL } from '../recommend';
import { stageOf, STAGES, STAGE_IDS } from '../board';
import type { Workspace } from '../types';

export type Change =
  | { table: 'action_items'; id: string; set: { done: boolean; completed_at: string | null } }
  | { table: 'chats'; id: string; set: { board_stage: string | null } };

export type ToolResult = { text: string; data?: unknown; change?: Change; isError?: boolean };

type Tool<S extends z.ZodTypeAny> = {
  name: string;
  title: string;
  description: string;
  input: S;
  readOnly: boolean;
  run: (w: Workspace, args: z.infer<S>, now: number) => ToolResult;
};
const tool = <S extends z.ZodTypeAny>(t: Tool<S>) => t;

const day = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : null);
const personName = (w: Workspace, id: string) => w.people.find((p) => p.id === id)?.name ?? null;
const find = (w: Workspace, q: string) => {
  const s = q.trim().toLowerCase();
  return (
    w.people.find((p) => p.id === q) ||
    w.people.find((p) => p.name.toLowerCase() === s) ||
    w.people.find((p) => p.name.toLowerCase().includes(s))
  );
};
const chatSummary = (w: Workspace, c: Workspace['chats'][number]) => ({
  id: c.id,
  person: personName(w, c.person_id),
  goal: c.goal,
  kind: c.kind ?? 'coffee',
  date: day(c.scheduled_at),
  status: STAGES.find((s) => s.id === stageOf(c))?.label,
  has_plan: !!c.prep_json,
  has_notes: c.status === 'debriefed',
  follow_up_sent: c.follow_up_sent,
});
const promise = (w: Workspace, a: Workspace['action_items'][number]) => ({
  id: a.id,
  text: a.text,
  owner: a.owner === 'me' ? 'you' : 'them',
  person: personName(w, a.person_id),
  due: day(a.due_at) ?? a.due_hint,
  done: a.done,
});
const json = (text: string, data: unknown): ToolResult => ({ text, data });

export const TOOLS = [
  tool({
    name: 'list_people',
    title: 'List people',
    description:
      'People in the user’s Grid network, with role, company and when they last talked. Optional search by name, company or role.',
    input: z.object({ query: z.string().max(100).optional() }),
    readOnly: true,
    run: (w, { query }) => {
      const s = query?.toLowerCase();
      const list = w.people
        .filter((p) => !s || `${p.name} ${p.role} ${p.company}`.toLowerCase().includes(s))
        .map((p) => {
          const last = w.chats
            .filter((c) => c.person_id === p.id && c.scheduled_at)
            .map((c) => c.scheduled_at!)
            .sort()
            .pop();
          return { id: p.id, name: p.name, role: p.role, company: p.company, last_chat: day(last) };
        });
      return json(`${list.length} ${list.length === 1 ? 'person' : 'people'}`, list);
    },
  }),
  tool({
    name: 'get_person',
    title: 'Get a person',
    description:
      'Everything Grid knows about one person: notes, what they are looking for and can help with, past chats and open promises. Accepts a name or id.',
    input: z.object({ person: z.string().min(1).max(100) }),
    readOnly: true,
    run: (w, { person }) => {
      const p = find(w, person);
      if (!p) return { text: `No one called “${person}” in Grid.`, isError: true };
      const memory = w.person_memory.find((m) => m.person_id === p.id);
      return json(p.name, {
        id: p.id,
        name: p.name,
        role: p.role,
        company: p.company,
        met: p.met,
        notes: p.notes,
        looking_for: p.looking_for ?? null,
        can_help_with: p.can_help_with ?? null,
        interests: p.interests ?? [],
        memory: memory ?? null,
        chats: w.chats.filter((c) => c.person_id === p.id).map((c) => chatSummary(w, c)),
        open_promises: w.action_items
          .filter((a) => a.person_id === p.id && !a.done)
          .map((a) => promise(w, a)),
      });
    },
  }),
  tool({
    name: 'list_chats',
    title: 'List conversations',
    description:
      'Conversations on the user’s board (To plan, Prepared, Follow up, Closed), newest first. Optional filter by status.',
    input: z.object({ status: z.enum(STAGE_IDS).optional() }),
    readOnly: true,
    run: (w, { status }) => {
      const list = w.chats
        .filter((c) => !status || stageOf(c) === status)
        .sort((a, b) =>
          (b.scheduled_at || b.created_at).localeCompare(a.scheduled_at || a.created_at),
        )
        .map((c) => chatSummary(w, c));
      return json(`${list.length} conversations`, list);
    },
  }),
  tool({
    name: 'get_chat',
    title: 'Get a conversation',
    description:
      'One conversation: the goal, Grid’s prep plan (opener, questions, ask), the notes summary and the promises that came out of it.',
    input: z.object({ chat_id: z.string().min(1).max(64) }),
    readOnly: true,
    run: (w, { chat_id }) => {
      const c = w.chats.find((x) => x.id === chat_id);
      if (!c) return { text: 'No conversation with that id.', isError: true };
      return json(`Chat with ${personName(w, c.person_id) ?? 'someone'}`, {
        ...chatSummary(w, c),
        prep: c.prep_json,
        summary: c.debrief_json?.summary ?? null,
        follow_up_draft: c.follow_up_draft_edit ?? c.debrief_json?.follow_up_draft ?? null,
        promises: w.action_items.filter((a) => a.chat_id === c.id).map((a) => promise(w, a)),
      });
    },
  }),
  tool({
    name: 'list_promises',
    title: 'List promises',
    description:
      'Open promises from the user’s conversations: things they said they would do, and things the other person offered. Includes due dates.',
    input: z.object({
      owner: z.enum(['you', 'them', 'all']).default('all'),
      include_done: z.boolean().default(false),
    }),
    readOnly: true,
    run: (w, { owner, include_done }) => {
      const list = w.action_items
        .filter((a) => include_done || !a.done)
        .filter((a) => owner === 'all' || (owner === 'you') === (a.owner === 'me'))
        .map((a) => promise(w, a));
      return json(`${list.length} promises`, list);
    },
  }),
  tool({
    name: 'next_up',
    title: 'What to do next',
    description:
      'Grid’s recommendations right now (at most three), each with why it matters and why now. The same list as Grid Insights on Home.',
    input: z.object({}),
    readOnly: true,
    run: (w, _args, now) => {
      const muted = w.profile.engagement?.mutedKinds || [];
      const list = recommend(w, { now })
        .shown.filter((r) => !muted.includes(r.kind))
        .map((r) => ({
          kind: REC_LABEL[r.kind],
          title: r.title,
          why: r.why,
          why_now: r.whyNow,
          people: r.people,
          open_in_grid: r.action.href,
        }));
      return json(
        list.length ? `${list.length} suggestions` : 'Nothing needs you right now.',
        list,
      );
    },
  }),
  tool({
    name: 'complete_promise',
    title: 'Mark a promise done',
    description:
      'Mark one of the user’s promises as done (or reopen it). Only use when the user says it is done.',
    input: z.object({ promise_id: z.string().min(1).max(64), done: z.boolean().default(true) }),
    readOnly: false,
    run: (w, { promise_id, done }, now) => {
      const a = w.action_items.find((x) => x.id === promise_id);
      if (!a) return { text: 'No promise with that id.', isError: true };
      return {
        text: `${done ? 'Done' : 'Reopened'}: “${a.text}”`,
        change: {
          table: 'action_items',
          id: a.id,
          set: { done, completed_at: done ? new Date(now).toISOString() : null },
        },
      };
    },
  }),
  tool({
    name: 'move_chat',
    title: 'Move a conversation on the board',
    description:
      'Set a conversation’s board status (plan, ready, followup, closed), like dragging the card. Use "auto" to let Grid place it again.',
    input: z.object({
      chat_id: z.string().min(1).max(64),
      status: z.enum([...STAGE_IDS, 'auto']),
    }),
    readOnly: false,
    run: (w, { chat_id, status }) => {
      const c = w.chats.find((x) => x.id === chat_id);
      if (!c) return { text: 'No conversation with that id.', isError: true };
      const label =
        status === 'auto' ? 'Grid’s suggestion' : STAGES.find((s) => s.id === status)!.label;
      return {
        text: `Moved the chat with ${personName(w, c.person_id) ?? 'someone'} to ${label}.`,
        change: {
          table: 'chats',
          id: c.id,
          set: { board_stage: status === 'auto' ? null : status },
        },
      };
    },
  }),
];

export type AnyTool = (typeof TOOLS)[number];
