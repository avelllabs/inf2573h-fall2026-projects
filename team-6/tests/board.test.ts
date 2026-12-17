/* The Conversations board moves a chat only when the work behind it is done. */
import { describe, expect, it } from 'vitest';
import { demoWorkspace } from '../src/lib/seed';
import {
  card,
  columns,
  focusOf,
  relative,
  stageOf,
  statusLine,
  suggestedStage,
} from '../src/lib/board';
import type { Chat } from '../src/lib/types';

const ID = '00000000-0000-4000-7000-000000000001';
const now = Date.now();
const DAY = 86400000;
const w = demoWorkspace(ID, 'Alex');
const base = w.chats[0];
const PREP = w.chats.find((c) => c.prep_json)!.prep_json;
const make = (over: Partial<Chat>): Chat => ({
  ...base,
  prep_json: PREP,
  board_stage: null,
  ...over,
});

describe('Conversations board', () => {
  it('Grid suggests the V2 columns from the facts', () => {
    const ahead = make({ status: 'prepped', scheduled_at: new Date(now + 3 * DAY).toISOString() });
    const noDate = make({ status: 'prepped', scheduled_at: null });
    const noPlan = make({ status: 'prepped', prep_json: null, scheduled_at: ahead.scheduled_at });
    const noted = make({ status: 'debriefed', follow_up_sent: false });
    const sent = make({ status: 'debriefed', follow_up_sent: true });
    expect(stageOf(ahead)).toBe('ready');
    expect(stageOf(noDate)).toBe('plan');
    expect(stageOf(noPlan)).toBe('plan');
    expect(stageOf(noted)).toBe('followup');
    expect(stageOf(sent)).toBe('closed');
  });
  it('a status you set by dragging wins, and the card still knows what it needs', () => {
    const noted = make({ status: 'debriefed', follow_up_sent: false, board_stage: 'closed' });
    expect(suggestedStage(noted)).toBe('followup');
    expect(stageOf(noted)).toBe('closed');
    const k = card(w, noted, now);
    expect(k.moved).toBe(true);
    expect(k.next?.label).toMatch(/follow-up/);
    expect(stageOf(make({ board_stage: null, status: 'debriefed', follow_up_sent: true }))).toBe(
      'closed',
    );
  });
  it('flags only what is true: no prep close to the chat, stale notes, a late thank-you', () => {
    const soonNoPrep = make({
      status: 'prepped',
      prep_json: null,
      scheduled_at: new Date(now + DAY).toISOString(),
    });
    const laterNoPrep = make({
      status: 'prepped',
      prep_json: null,
      scheduled_at: new Date(now + 6 * DAY).toISOString(),
    });
    expect(card(w, soonNoPrep, now).attention).toMatch(/no plan/);
    expect(card(w, laterNoPrep, now).attention).toBeNull();
    const fresh = make({
      status: 'prepped',
      scheduled_at: new Date(now - 5 * 3600000).toISOString(),
    });
    const stale = make({ status: 'prepped', scheduled_at: new Date(now - 3 * DAY).toISOString() });
    expect(card(w, fresh, now).attention).toBeNull();
    expect(card(w, stale, now).attention).toMatch(/fade/);
    const late = make({
      status: 'debriefed',
      follow_up_sent: false,
      debriefed_at: new Date(now - 4 * DAY).toISOString(),
    });
    expect(card(w, late, now).attention).toMatch(/not sent/);
  });
  it('every open card has exactly one next action that leads to its step', () => {
    for (const [stage, list] of Object.entries(columns(w, now)))
      for (const k of list) {
        expect(k.next).not.toBeNull();
        if (stage === 'notes') expect(k.next!.href).toMatch(/tab=reflect/);
        if (stage === 'followup') expect(k.next!.href).toMatch(/tab=follow-up/);
      }
  });
  it('most urgent first: soonest chat, oldest uncaptured notes', () => {
    const cols = columns(
      {
        ...w,
        chats: [
          make({ id: 'a', status: 'prepped', scheduled_at: new Date(now + 5 * DAY).toISOString() }),
          make({ id: 'b', status: 'prepped', scheduled_at: new Date(now + 1 * DAY).toISOString() }),
          make({ id: 'c', status: 'prepped', scheduled_at: new Date(now - 1 * DAY).toISOString() }),
          make({ id: 'd', status: 'prepped', scheduled_at: new Date(now - 4 * DAY).toISOString() }),
        ],
      },
      now,
    );
    // Chats awaiting notes rise above upcoming ones in Prepared.
    expect(cols.ready.map((k) => k.chat.id)).toEqual(['d', 'c', 'b', 'a']);
  });
  it('relative dates read plainly', () => {
    expect(relative(0.2)).toBe('Today');
    expect(relative(1)).toBe('Tomorrow');
    expect(relative(-3)).toBe('3 days ago');
    expect(relative(null)).toBe('No date');
  });
  it('one focus card per board: flagged first, from the right-hand columns', () => {
    const cols = columns(
      {
        ...w,
        chats: [
          make({
            id: 'soon',
            status: 'prepped',
            prep_json: null,
            scheduled_at: new Date(now + 0.5 * DAY).toISOString(),
          }),
          make({
            id: 'stale',
            status: 'prepped',
            scheduled_at: new Date(now - 3 * DAY).toISOString(),
          }),
        ],
      },
      now,
    );
    expect(focusOf(cols)).toBe('stale');
    expect(focusOf({ plan: [], ready: [], followup: [], closed: [] })).toBeNull();
  });
  it('status says what the column does not: readiness, draft, open steps', () => {
    const k = card(
      w,
      make({ status: 'prepped', scheduled_at: new Date(now + 4 * DAY).toISOString() }),
      now,
    );
    expect(statusLine(k)).toMatch(/Plan ready|No plan yet/);
  });
});
