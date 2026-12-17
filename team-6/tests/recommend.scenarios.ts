/* Eval scenarios for Grid's recommender. Each builds a workspace from the demo data and states, in
   plain words, what a good recommender should do. tests/recommend.test.ts checks them; the
   eval:recs script prints them for review. */
import { demoWorkspace, emptyWorkspace } from '../src/lib/seed';
import { lastTogether } from '../src/lib/circle';
import type { RecHistory } from '../src/lib/recommend';
import type { Workspace } from '../src/lib/types';

const DAY = 86400000;
export const USER = '00000000-0000-4000-8000-0000000000aa';
export const iso = (now: number, days: number) => new Date(now + days * DAY).toISOString();

export type Scenario = {
  name: string;
  expect: string;
  build: () => { w: Workspace; now: number; history: RecHistory };
};

/** Removes anything time-sensitive so a scenario only has what it adds itself. */
export function settled(w: Workspace, now: number) {
  w.chats.forEach((c) => {
    if (c.status === 'prepped') c.scheduled_at = iso(now, 40);
    c.reflection ??= {
      feeling: 'good',
      went_well: [],
      try_next: [],
      note: '',
      made_ask: null,
      created_at: iso(now, -1),
    };
    c.follow_up_sent = true;
  });
  w.action_items.forEach((a) => (a.done = true));
  w.practice_sessions = [];
  w.people.forEach((p) => {
    p.rhythm_days = null;
    // No asks waiting on a reply and no new roles to congratulate.
    p.ask = null;
    p.role_change = null;
  });
  return w;
}

export const SCENARIOS: Scenario[] = [
  {
    name: 'New user with nothing recorded',
    expect: 'Stays quiet. Onboarding owns the first steps; there is no evidence to recommend from.',
    build: () => {
      const now = Date.now();
      return { w: emptyWorkspace(USER), now, history: {} };
    },
  },
  {
    name: 'Typical week (demo data)',
    expect:
      'At most three, one per kind, each with a quoted reason. Time-bound items rank above open-ended ones.',
    build: () => {
      const now = Date.now();
      return { w: demoWorkspace(USER), now, history: {} };
    },
  },
  {
    name: 'Coffee chat tomorrow',
    expect: 'Prep for that chat ranks first; "why now" says tomorrow.',
    build: () => {
      const now = Date.now();
      const w = settled(demoWorkspace(USER), now);
      // Tomorrow by the calendar, at 3pm. "now + 1.2 days" was the day after tomorrow whenever
      // the suite ran after about 7pm, now that dates are calendar days.
      const t = new Date(now);
      t.setDate(t.getDate() + 1);
      t.setHours(15, 0, 0, 0);
      w.chats[w.chats.length - 2].scheduled_at = t.toISOString();
      return { w, now, history: {} };
    },
  },
  {
    name: 'Just debriefed, with a promise made',
    expect:
      'The commitment, in the user’s own words, and a prompt to reflect. Nothing invented about the person.',
    build: () => {
      const now = Date.now();
      const w = settled(demoWorkspace(USER), now);
      const c = w.chats.find((x) => x.status === 'debriefed')!;
      c.debriefed_at = iso(now, -0.3);
      c.reflection = null;
      w.action_items.push({
        id: '00000000-0000-4000-a000-0000000000f1',
        user_id: USER,
        person_id: c.person_id,
        chat_id: c.id,
        text: 'I will send my rewritten case study intro by Friday',
        owner: 'me',
        due_hint: 'Friday',
        due_at: null,
        done: false,
        completed_at: null,
      });
      return { w, now, history: {} };
    },
  },
  {
    name: 'User dismissed the top item for good',
    expect: 'The dismissed item never returns; the next best takes its place.',
    build: () => {
      const now = Date.now();
      const w = demoWorkspace(USER);
      w.profile.dismissed = { [topKey(w, now)]: 'never' };
      return { w, now, history: {} };
    },
  },
  {
    name: 'Top item shown three times and ignored',
    expect: 'Grid stops repeating it.',
    build: () => {
      const now = Date.now();
      const w = demoWorkspace(USER);
      return { w, now, history: { [topKey(w, now)]: { shown: 3, lastShown: iso(now, -1) } } };
    },
  },
  {
    name: 'User acted on the top item yesterday',
    expect: 'Left alone for a week.',
    build: () => {
      const now = Date.now();
      const w = demoWorkspace(USER);
      return { w, now, history: { [topKey(w, now)]: { shown: 1, acted: iso(now, -1) } } };
    },
  },
  {
    name: 'No contact rhythms set',
    expect: 'No "been a while" items: Grid does not judge relationships by recency on its own.',
    build: () => {
      const now = Date.now();
      const w = demoWorkspace(USER);
      w.people.forEach((p) => (p.rhythm_days = null));
      return { w, now, history: {} };
    },
  },
  {
    name: 'Past a rhythm the user set',
    expect:
      'A gentle "been a while" that cites the rhythm the user chose, not a judgment about the relationship.',
    build: () => {
      const now = Date.now();
      const w = settled(demoWorkspace(USER), now);
      // The person the user last saw longest ago, with a rhythm ten days shorter than that gap.
      const gaps = w.people
        .map((p) => ({ p, last: lastTogether(p.id, w, now) }))
        .filter((x) => x.last)
        .map((x) => ({ ...x, days: Math.floor((now - new Date(x.last!).getTime()) / DAY) }))
        .sort((a, b) => b.days - a.days);
      gaps[0].p.rhythm_days = Math.max(7, gaps[0].days - 10);
      return { w, now, history: {} };
    },
  },
  {
    name: 'An ask with no reply for two weeks',
    expect: 'Suggests one nudge, citing the ask itself.',
    build: () => {
      const now = Date.now();
      const w = settled(demoWorkspace(USER), now);
      w.people[3].ask = { at: iso(now, -14), channel: 'invite', status: 'waiting' };
      return { w, now, history: {} };
    },
  },
  {
    name: 'A new role confirmed from LinkedIn',
    expect: 'Suggests a congratulations, with the connections file as the evidence.',
    build: () => {
      const now = Date.now();
      const w = settled(demoWorkspace(USER), now);
      w.people[3].role_change = {
        from_role: 'UX researcher',
        from_company: 'Shopify',
        to_role: 'Research lead',
        to_company: 'Wealthsimple',
        seen_at: iso(now, -2),
        source: 'linkedin-export',
      };
      return { w, now, history: {} };
    },
  },
  {
    name: 'Everything up to date',
    expect: 'Stays quiet rather than fill the space with generic advice.',
    build: () => {
      const now = Date.now();
      return { w: settled(demoWorkspace(USER), now), now, history: {} };
    },
  },
];

import { recommend } from '../src/lib/recommend';
function topKey(w: Workspace, now: number) {
  return recommend(w, { now }).shown[0].key;
}
