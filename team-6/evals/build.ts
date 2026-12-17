/* Builds small, readable workspaces for evals. Every scenario is a compact state, not a persona:
   just enough records to stress one part of the recommender. Dates are relative to a fixed `now`
   so a review packet means the same thing whenever it is opened. */
import { emptyWorkspace } from '../src/lib/seed';
import type { RecHistory } from '../src/lib/recommend';
import type { ActionItem, Chat, Person, Workspace } from '../src/lib/types';

const DAY = 86400000;
export const USER = '00000000-0000-4000-8000-0000000000aa';

export type Spec = {
  profile: {
    name: string;
    stage: string;
    goals: string[];
    /** The user's own words for what they are working toward. */
    goal: string;
    interests?: string[];
    /** Skill ids from the learning catalogue the user chose to work on. */
    focus?: string[];
  };
  people?: {
    key: string;
    name: string;
    role: string;
    company: string;
    met?: string;
    looking_for?: string;
    can_help_with?: string;
    interests?: string[];
    rhythm_days?: number | null;
    addedDaysAgo?: number;
  }[];
  chats?: {
    key: string;
    person: string;
    goal: string;
    kind?: Chat['kind'];
    /** Planned and not yet happened: days from now. */
    inDays?: number;
    /** Happened: days ago. */
    daysAgo?: number;
    summary?: string;
    followUpDraft?: string;
    followUpSent?: boolean;
    reflection?: { try_next: string[]; daysAgo: number; went_well?: string[] } | null;
  }[];
  actions?: {
    key: string;
    chat: string;
    text: string;
    owner?: 'me' | 'them';
    due_hint?: string;
    /** A date the user set: days from now (negative = in the past). */
    dueInDays?: number;
    done?: boolean;
    doneDaysAgo?: number;
  }[];
  practice?: { key: string; scenario: string; daysAgo: number; improve: string[] }[];
  moments?: {
    key: string;
    kind: 'event' | 'check_in' | 'intro';
    people: string[];
    title: string;
    daysAgo: number;
    note?: string;
  }[];
  /** Recommendation keys hidden or snoozed by the user. `days` > 0 means snoozed until then. */
  dismissed?: (id: Ids) => Record<string, 'never' | number>;
  history?: (id: Ids, ago: (days: number) => string) => RecHistory;
};
export type Ids = (key: string) => string;

/** Deterministic UUID-shaped ids from scenario keys. */
function idMaker() {
  const map = new Map<string, string>();
  return (key: string) => {
    if (!map.has(key))
      map.set(key, `00000000-0000-4000-9000-${String(map.size + 1).padStart(12, '0')}`);
    return map.get(key)!;
  };
}

export function build(spec: Spec, now: number) {
  const id = idMaker();
  const at = (days: number) => new Date(now + days * DAY).toISOString();
  const w: Workspace = emptyWorkspace(USER);
  w.profile = {
    ...w.profile,
    name: spec.profile.name,
    goal: spec.profile.goal,
    background: spec.profile.stage,
    timezone: 'America/Toronto',
    onboarded: true,
    prefs: {
      stage: spec.profile.stage,
      goals: spec.profile.goals,
      interests: spec.profile.interests || [],
      offers: [],
      styles: [],
      rhythm: 2,
      open_to_new: true,
    },
    learning: { goals: spec.profile.focus || [], saved: [] },
  };
  w.people = (spec.people || []).map((p): Person => ({
    id: id(p.key),
    user_id: USER,
    name: p.name,
    role: p.role,
    company: p.company,
    met: p.met || '',
    notes: '',
    created_at: at(-(p.addedDaysAgo ?? 30)),
    interests: p.interests || [],
    looking_for: p.looking_for || '',
    can_help_with: p.can_help_with || '',
    rhythm_days: p.rhythm_days ?? null,
  }));
  w.chats = (spec.chats || []).map((c): Chat => {
    const done = c.daysAgo !== undefined;
    const when = done ? at(-c.daysAgo!) : at(c.inDays ?? 3);
    return {
      id: id(c.key),
      user_id: USER,
      person_id: id(c.person),
      kind: c.kind ?? 'coffee',
      goal: c.goal,
      duration: 30,
      nerves: '',
      scheduled_at: when,
      status: done ? 'debriefed' : 'prepped',
      prep_json: null,
      debrief_json: done
        ? {
            summary: c.summary || c.goal,
            takeaways: [],
            action_items: [],
            follow_up_draft: c.followUpDraft ?? '',
            relationship_note: '',
          }
        : null,
      notes_raw: c.summary || '',
      created_at: at(done ? -c.daysAgo! - 1 : -1),
      debriefed_at: done ? when : null,
      checked_questions: [],
      follow_up_sent: c.followUpSent ?? !c.followUpDraft,
      reflection: c.reflection
        ? {
            feeling: 'good',
            went_well: c.reflection.went_well || [],
            try_next: c.reflection.try_next,
            note: '',
            made_ask: null,
            created_at: at(-c.reflection.daysAgo),
          }
        : c.reflection === null || !done
          ? null
          : {
              feeling: 'good',
              went_well: [],
              try_next: [],
              note: '',
              made_ask: null,
              created_at: when,
            },
    };
  });
  w.action_items = (spec.actions || []).map((a): ActionItem => {
    const chat = w.chats.find((c) => c.id === id(a.chat))!;
    return {
      id: id(a.key),
      user_id: USER,
      person_id: chat.person_id,
      chat_id: chat.id,
      text: a.text,
      owner: a.owner || 'me',
      due_hint: a.due_hint || null,
      due_at: a.dueInDays === undefined ? null : at(a.dueInDays),
      done: !!a.done,
      completed_at: a.done ? at(-(a.doneDaysAgo ?? 1)) : null,
    };
  });
  w.practice_sessions = (spec.practice || []).map((p) => ({
    id: id(p.key),
    user_id: USER,
    scenario_id: p.scenario,
    turns: [],
    feedback: { summary: '', strengths: [], improve: p.improve, next: [] },
    status: 'completed',
    created_at: at(-p.daysAgo),
    completed_at: at(-p.daysAgo),
  }));
  w.moments = (spec.moments || []).map((m) => ({
    id: id(m.key),
    user_id: USER,
    kind: m.kind,
    person_ids: m.people.map(id),
    title: m.title,
    note: m.note || '',
    happened_at: at(-m.daysAgo),
    created_at: at(-m.daysAgo),
    intro_status: null,
    reflection: null,
  }));
  if (spec.dismissed)
    w.profile.dismissed = Object.fromEntries(
      Object.entries(spec.dismissed(id)).map(([k, v]) => [k, v === 'never' ? 'never' : at(v)]),
    );
  return { w, history: spec.history ? spec.history(id, (d) => at(-d)) : {}, id };
}
