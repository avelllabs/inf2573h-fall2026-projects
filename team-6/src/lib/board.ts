import type { ActionItem, Chat, Workspace } from './types';

/*
 * The Conversations board as a model, laid out like a Jira Product Discovery board.
 *
 * Four statuses, as in V2: To plan, Prepared, Follow up, Closed. Grid places each card from what
 * has happened (its "suggested" status), and you can drag a card to any column, as you would move
 * an idea between statuses in JPD or Jira. A status you set yourself wins until you reset it.
 *
 *   plan      no plan yet, or no date
 *   ready     planned and dated (including a chat that has happened but has no notes yet)
 *   followup  notes are captured, the follow-up is not marked sent
 *   closed    the follow-up is sent
 *
 * "Needs attention" stays a fact, not a guess: a chat soon with no plan, notes not captured a day
 * after the chat, a follow-up not sent two days after the notes.
 */

export type StageId = 'plan' | 'ready' | 'followup' | 'closed';
export type Stage = { id: StageId; label: string; job: string };
export const STAGES: Stage[] = [
  { id: 'plan', label: 'To plan', job: 'Set a goal and a date' },
  { id: 'ready', label: 'Prepared', job: 'Rehearse, meet, take notes' },
  { id: 'followup', label: 'Follow up', job: 'Send your follow-up' },
  { id: 'closed', label: 'Closed', job: 'Loop closed' },
];
export const STAGE_IDS = STAGES.map((x) => x.id) as [StageId, ...StageId[]];

const HOUR = 3600000;
const DAY = 24 * HOUR;
/** A chat counts as "happened" two hours after its start time. */
export const PASSED_MS = 2 * HOUR;
/** Within this many days, a chat with no prep needs attention. */
export const PREP_SOON_DAYS = 2;
/** Notes are easiest to write while the chat is fresh. */
export const NOTES_FRESH_HOURS = 24;
/** A thank-you lands best within a couple of days. */
export const THANKS_WINDOW_DAYS = 2;
/** Closed keeps the last month; older loops live in Past. */
export const DONE_KEEP_DAYS = 30;

/** Where Grid would put the card, from what has happened. */
export function suggestedStage(c: Chat): StageId {
  if (c.status === 'debriefed') return c.follow_up_sent ? 'closed' : 'followup';
  return c.prep_json && c.scheduled_at ? 'ready' : 'plan';
}
/** The card's column: the status you set by dragging, or Grid's suggestion. */
export function stageOf(c: Chat): StageId {
  return c.board_stage && STAGE_IDS.includes(c.board_stage) ? c.board_stage : suggestedStage(c);
}
/** A chat whose time has passed and has no notes yet. */
export const awaitingNotes = (c: Chat, now = Date.now()) =>
  c.status !== 'debriefed' &&
  !!c.scheduled_at &&
  new Date(c.scheduled_at).getTime() < now - PASSED_MS;

/** Where the chat itself is, whatever column it sits in: drives its next action and flags. */
export type Phase = 'before' | 'notes' | 'followup' | 'closed';
export function phaseOf(c: Chat, now = Date.now()): Phase {
  if (c.status === 'debriefed') return c.follow_up_sent ? 'closed' : 'followup';
  return awaitingNotes(c, now) ? 'notes' : 'before';
}

export type Step = { id: 'prep' | 'practice' | 'notes' | 'followup'; label: string; done: boolean };
export type Card = {
  chat: Chat;
  stage: StageId;
  /** Where the chat itself is (see phaseOf). */
  phase: Phase;
  /** True when you dragged it to this column yourself. */
  moved: boolean;
  steps: Step[];
  openSteps: ActionItem[];
  /** Signed days from now to the chat (negative = past). Null without a date. */
  days: number | null;
  /** What makes this card need you now, in words. Null when it is on track. */
  attention: string | null;
  /** The one thing to do next, and where it happens. */
  next: { label: string; href: string } | null;
  /** Higher = more urgent within its column. */
  urgency: number;
};

const since = (iso: string | null | undefined, now: number) =>
  iso ? (now - new Date(iso).getTime()) / DAY : null;

export function card(w: Workspace, c: Chat, now = Date.now()): Card {
  const stage = stageOf(c);
  const practised = (w.practice_sessions || []).some(
    (s) => s.chat_id === c.id && s.status === 'completed',
  );
  const steps: Step[] = [
    { id: 'prep', label: 'Planned', done: !!c.prep_json },
    { id: 'practice', label: 'Rehearsed', done: practised },
    { id: 'notes', label: 'Notes captured', done: c.status === 'debriefed' },
    { id: 'followup', label: 'Thank-you sent', done: c.follow_up_sent },
  ];
  const openSteps = w.action_items.filter((a) => a.chat_id === c.id && !a.done);
  const days = c.scheduled_at ? (new Date(c.scheduled_at).getTime() - now) / DAY : null;
  const href = (tab: string) => `/app/chats/${c.id}?tab=${tab}`;
  let attention: string | null = null;
  let next: Card['next'] = null;
  let urgency = 0;

  // What the card needs comes from the chat itself, whichever column it was dragged to.
  if (c.status === 'debriefed' && c.follow_up_sent) {
    next = { label: 'Open', href: `/app/chats/${c.id}` };
    urgency = -(since(c.debriefed_at || c.scheduled_at, now) ?? 0);
  } else if (c.status === 'debriefed') {
    next = { label: 'Write your follow-up', href: href('follow-up') };
    const d = since(c.debriefed_at || c.scheduled_at, now) ?? 0;
    urgency = d;
    if (d >= THANKS_WINDOW_DAYS) attention = 'Follow-up not sent yet';
  } else if (awaitingNotes(c, now)) {
    next = { label: 'Add notes', href: href('reflect') };
    const hours = days === null ? 0 : -days * 24;
    urgency = 100 + hours;
    if (hours >= NOTES_FRESH_HOURS) attention = 'Details fade. Add notes soon';
  } else {
    if (!c.prep_json) next = { label: 'Make a plan', href: href('prep') };
    else if (!practised) next = { label: 'Rehearse', href: href('practice') };
    else next = { label: 'Open your plan', href: href('prep') };
    if (days !== null) {
      urgency = 100 - days;
      if (!c.prep_json && days <= PREP_SOON_DAYS)
        attention = days < 1 ? 'Today, and no plan yet' : 'Soon, and no plan yet';
    }
  }
  const phase = phaseOf(c, now);
  const moved = stage !== suggestedStage(c);
  return { chat: c, stage, phase, moved, steps, openSteps, days, attention, next, urgency };
}

/** Cards per status, most urgent first. Closed keeps the last month, newest first. */
export function columns(w: Workspace, now = Date.now()): Record<StageId, Card[]> {
  const out: Record<StageId, Card[]> = { plan: [], ready: [], followup: [], closed: [] };
  for (const c of w.chats) {
    const k = card(w, c, now);
    if (k.stage === 'closed') {
      const age = since(c.debriefed_at || c.scheduled_at || c.created_at, now) ?? 0;
      if (age > DONE_KEEP_DAYS) continue;
    }
    out[k.stage].push(k);
  }
  for (const s of Object.keys(out) as StageId[])
    out[s].sort((a, b) => b.urgency - a.urgency || a.chat.id.localeCompare(b.chat.id));
  return out;
}

/** "in 3 days", "today", "2 days ago". Plain, relative, from the chat date. */
export function relative(days: number | null) {
  if (days === null) return 'No date';
  const d = Math.round(days);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d === -1) return 'Yesterday';
  return d > 0 ? `In ${d} days` : `${-d} days ago`;
}

/** The card's state in a few words, when nothing needs you. The column already says the stage. */
export function statusLine(k: Card): string {
  const open = k.openSteps.length;
  const steps = open ? `${open} open ${open === 1 ? 'step' : 'steps'}` : '';
  const join = (...xs: string[]) => xs.filter(Boolean).join(' · ');
  const c = k.chat;
  if (c.status === 'debriefed' && c.follow_up_sent) return steps || 'All steps done';
  if (c.status === 'debriefed') {
    const draft = c.follow_up_draft_edit ?? c.debrief_json?.follow_up_draft;
    return join(draft ? 'Draft ready' : 'No draft yet', steps);
  }
  if (k.next?.label === 'Add notes') return 'Best captured within a day';
  return join(k.steps[0].done ? 'Plan ready' : 'No plan yet', k.steps[1].done ? 'Rehearsed' : '');
}

/**
 * The one card to start with, so the board has a single primary action: anything flagged, in loop
 * column order from the right (follow-ups, then prepared chats, then plans), else the most urgent.
 */
export function focusOf(cols: Record<StageId, Card[]>): string | null {
  const open: StageId[] = ['followup', 'ready', 'plan'];
  for (const s of open) {
    const k = cols[s].find((x) => x.attention);
    if (k) return k.chat.id;
  }
  for (const s of open) if (cols[s][0]) return cols[s][0].chat.id;
  return null;
}
