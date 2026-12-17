import { calendarDays, DAY, firstName } from './utils';
import { TRY_NEXT, introIdeas, lastTogether, reflections } from './circle';
import { latestPractice } from './practice';
import { SKILLS, recommendSkills } from './learning';
import { isDismissed } from './insights';
import { askedPeople, NUDGE_AFTER_DAYS } from './ask';
import type { ActionItem, Workspace } from './types';

/**
 * What Grid recommends, and why. Every recommendation passes through the same five steps:
 *
 *   candidate → eligibility → ranking → explanation → user response
 *
 * Candidates are built only from records the user created. Eligibility is a set of hard gates,
 * groundedness first: a candidate whose evidence cannot be found in the workspace is never shown.
 * Ranking is a weighted sum of named factors minus named penalties, so "why this one" is inspectable.
 * The explanation quotes the evidence; it never adds a claim the records do not support.
 * Nothing here calls a model.
 */

/** Which version of the ranking policy is running. Logged with every recommendation event. */
/**
 * v6: adds two kinds from the LinkedIn work, both resting on the user's own records: an ask for a
 * chat that needs a nudge or a plan, and a new role the user confirmed from their connections file.
 */
export const POLICY_VERSION = 'v7';

export type RecKind =
  | 'prep'
  | 'capture'
  | 'event_capture'
  | 'reflect'
  | 'commitment'
  | 'follow_up'
  | 'practice'
  | 'intro'
  | 'reconnect'
  | 'skill'
  | 'ask'
  | 'new_role';
export const REC_LABEL: Record<RecKind, string> = {
  prep: 'Coming up',
  capture: 'Did it happen?',
  event_capture: 'While it’s fresh',
  reflect: 'How it went',
  commitment: 'You said you’d',
  follow_up: 'Follow up',
  practice: 'Rehearse',
  intro: 'A connection worth making',
  reconnect: 'Due for a check-in',
  skill: 'Worth a look',
  ask: 'Your ask for a chat',
  new_role: 'New role',
};

/** A pointer to the exact record and field a recommendation rests on. */
export type Evidence = {
  source: 'chat' | 'action' | 'person' | 'practice' | 'reflection' | 'profile' | 'moment';
  id: string;
  field: string;
  /** Text copied from that field. Groundedness checks it is still there. */
  quote: string;
};
/** 0–1 each. Higher means more reason to show it. */
export type Factors = {
  goalFit: number;
  evidence: number;
  focus: number;
  commitment: number;
  timeliness: number;
  novelty: number;
};
/** 0–1 each. Higher means more reason to hold back. */
export type Penalties = {
  repetition: number;
  weakEvidence: number;
  effort: number;
  lowConfidence: number;
};

export type Candidate = {
  /** Stable across sessions so dismissals and history attach to it. */
  key: string;
  kind: RecKind;
  title: string;
  body: string;
  /** Why this: built from the evidence quotes only. */
  why: string;
  /** Why now: the timing that makes it worth surfacing today. */
  whyNow: string;
  action: { label: string; href: string };
  people: string[];
  evidence: Evidence[];
  factors: Factors;
  penalties: Penalties;
  /** Set when another, newer record clearly shows this was already done (G5). */
  doneElsewhere?: boolean;
  /** Set for an old promise being asked about once (G6). */
  staleCheck?: boolean;
  /** V4: how urgent this is in time, and the moment that urgency is measured against. */
  urgency?: Urgency;
  deadline?: number;
  /** V4: 1 = needs attention today, 2 = in the next two days, 3 = when you can. */
  tier?: AttentionTier;
  /**
   * V5: the user asked for this themselves (a reconnect rhythm they set, a "try next time" they
   * wrote). Eligibility comes from that intent being due, not from clearing the score line.
   */
  intent?: boolean;
  /** V5: hiding it hides the underlying intent (the rhythm, the intention), not just this instance. */
  dismissKey?: string;
  /** V5: user intent that exists but has no moment to surface yet; kept in the trace, never shown. */
  waiting?: boolean;
  /** V5: other items folded into this one (several intentions for the same chat). */
  group?: GroupedItem[];
};
/** One open promise folded into the primary commitment recommendation (G9). */
export type GroupedItem = {
  key: string;
  text: string;
  person: string;
  due: string | null;
  urgency: Urgency;
  evidence: Evidence[];
};
export type Recommendation = Candidate & {
  score: number;
  /** V4: the other open promises, discoverable without their own cards (G9). */
  more?: GroupedItem[];
};

/** What the user did with a recommendation before. Kept per key. */
export type RecHistory = Record<
  string,
  { shown: number; lastShown?: string; opened?: string; acted?: string; feedback?: string }
>;

export const WEIGHTS: Factors = {
  goalFit: 1,
  evidence: 1.2,
  focus: 0.8,
  commitment: 1,
  timeliness: 1.2,
  novelty: 0.5,
};
export const PENALTY_WEIGHTS: Penalties = {
  repetition: 1.4,
  weakEvidence: 1,
  effort: 0.4,
  lowConfidence: 0.8,
};
/** Below this, Grid stays quiet rather than fill the space. */
export const MIN_SCORE = 1.8;
export const LIMIT = 3;
/** Shown this many times with no action: stop showing it. */
export const MAX_REPEATS = 3;
/** After the user acts on something, leave it alone for this long. */
export const ACTED_QUIET_DAYS = 7;
/*
 * V3 additions. Every number below is a design hypothesis with boundary tests, not a validated value.
 */
/** A planned chat this long after its time, with no notes, gets a "did it happen?" prompt (G3). */
export const CAPTURE_WINDOW_DAYS = { from: 0.5, to: 3 };
/** Promises keep full weight for this long, then fade (G6). */
export const COMMITMENT_FULL_DAYS = 14;
/** Fully faded at this age. */
export const COMMITMENT_FADE_DAYS = 60;
/** From this age, a promise is asked about once ("Still relevant?") instead of nudged (G6). */
export const STALE_DAYS = 30;
/** A new role is worth a congratulations for about a month. */
export const NEW_ROLE_DAYS = 30;
/** A second prep may appear only when both chats are within this many days (G2). */
export const PREP_PAIR_DAYS = 2;
/*
 * V4 additions. Same rule: each number is a hypothesis with boundary tests.
 */
/** A promise due within this many days (end of that day) is "due soon" (G13). */
export const DUE_SOON_DAYS = 2;
/** A chat within this many days counts as needing attention today (G14). */
export const PREP_NOW_DAYS = 1;
/** An event this recent, with people and nothing written, gets one capture prompt (G7). */
export const EVENT_CAPTURE_DAYS = { from: 0, to: 3 };
/** A note at least this long, or any reflection, counts as having captured the event. */
export const EVENT_CAPTURED_CHARS = 40;
/*
 * V5 additions.
 */
/** A practice intention surfaces before a relevant chat this many days ahead (G11). */
export const INTENTION_LOOKAHEAD_DAYS = 7;

/**
 * Temporal urgency of something the user committed to (G13).
 * overdue: its date has passed. today: due by the end of today. soon: within DUE_SOON_DAYS.
 * later: dated, further out. none: no date the records can resolve.
 */
export type Urgency = 'overdue' | 'today' | 'soon' | 'later' | 'none';
export type AttentionTier = 1 | 2 | 3;

export type Gate =
  | 'no-evidence'
  | 'ungrounded'
  | 'dismissed'
  | 'repeated'
  | 'acted'
  | 'below-threshold'
  | 'over-limit'
  | 'same-kind'
  /** A newer record already shows it was done (G5). */
  | 'already-done'
  /** An old promise was asked about once and the user did not keep it (G6). */
  | 'stale-asked'
  /** Gave its slot to a second imminent prep (G2). Kept visible in the trace as a tradeoff. */
  | 'displaced'
  /** Rests on the same promise as an item already shown; one screen mentions it once. */
  | 'same-thread'
  /** V4: an open promise folded into the primary commitment's "N more open" (G9). */
  | 'grouped'
  /** V5: a user intention with no relevant conversation coming up. It persists; it is not shown. */
  | 'waiting-for-moment'
  /** V7: one chat, one ask. Its follow-up comes first; the reflection is reached from that flow. */
  | 'same-chat';
export type Trace = { candidate: Candidate; score: number; gate: Gate | null };

/* ---------- helpers ---------- */
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const firstSentence = (t = '') => t.split(/(?<=[.!?])\s/)[0].trim();
/** The user's own first-person note, read back to them in the second person. */
const toYou = (t: string) =>
  t
    .replace(/\bI'm\b|\bI’m\b/g, 'you’re')
    .replace(/\bI\b/g, 'you')
    .replace(/\bmyself\b/gi, 'yourself')
    .replace(/\bmy\b/gi, 'your')
    .replace(/\bmine\b/gi, 'yours')
    .replace(/\bme\b/gi, 'you');
/** A quote that already ends a sentence should not get a second full stop after the closing mark. */
const tidy = (t: string) => t.replace(/([.!?])”[.!?]/g, '$1”');
const words = (t: string) =>
  new Set((t.toLowerCase().match(/[a-z]{4,}/g) || []).filter((w) => !STOP.has(w)));
const STOP = new Set([
  'with',
  'that',
  'what',
  'this',
  'from',
  'your',
  'about',
  'have',
  'they',
  'their',
  'would',
  'want',
  'understand',
  'learn',
  'more',
  'into',
  'like',
]);
/** Light stemming so "researcher", "research" and "researching" meet, and "internship" meets "interns". */
const stem = (w: string) => {
  const s = w.replace(/(ships|ship|ings|ing|ers|er|ies|es|ed|s)$/, '');
  return s.length >= 4 ? s : w;
};
const stems = (t: string) => new Set([...words(t)].map(stem));
/** Share of the user's own terms that appear in a piece of text (V2: exact words; V3: stemmed). */
function overlap(text: string, terms: string[]) {
  const t = stems(text);
  const want = new Set(terms.flatMap((x) => [...stems(x)]));
  if (!want.size) return 0;
  let hit = 0;
  want.forEach((w) => t.has(w) && hit++);
  return clamp(hit / Math.min(3, want.size));
}
/** Everything the records say a candidate is about: its topic, the person and their context (G1, G12). */
const about = (...parts: (string | undefined | null)[]) => parts.filter(Boolean).join(' ');
const personContext = (p: {
  role: string;
  company: string;
  looking_for?: string;
  can_help_with?: string;
}) => about(p.role, p.company, p.looking_for, p.can_help_with);
const fmt = (iso: string, tz?: string) =>
  new Intl.DateTimeFormat('en', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: tz || undefined,
  }).format(new Date(iso));

/* ---------- V4: dates the user gave, read deterministically ---------- */
/** Minutes the zone is ahead of UTC at a moment (negative west of UTC). */
const zoneOffset = (ms: number, tz?: string) => {
  if (!tz) return 0;
  const d = new Date(ms);
  const local = Date.parse(d.toLocaleString('en-US', { timeZone: tz }));
  const utc = Date.parse(d.toLocaleString('en-US', { timeZone: 'UTC' }));
  return Math.round((local - utc) / 60000);
};
/** The last millisecond of the local calendar day `ms` falls on, `plus` days later. */
const endOfDay = (ms: number, tz: string | undefined, plus = 0) => {
  const off = zoneOffset(ms, tz) * 60000;
  const local = new Date(ms + off);
  const end = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + plus + 1);
  return end - off - 1;
};
/** 0 = Sunday … 6 = Saturday, in the user's zone. */
const weekday = (ms: number, tz?: string) => new Date(ms + zoneOffset(ms, tz) * 60000).getUTCDay();
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/**
 * When a promise is due, from the date the user set (`due_at`) or the words they used (`due_hint`),
 * counted from the day they said it. Only plain phrases resolve; anything else stays undated rather
 * than guessed. "This week" and "next week" mean by the end of that week (Sunday), the lenient reading.
 */
export function dueOf(a: Pick<ActionItem, 'due_at' | 'due_hint'>, saidAt: number, tz?: string) {
  if (a.due_at) return { at: endOfDay(Date.parse(a.due_at), tz), source: 'due_at' as const };
  const h = (a.due_hint || '').toLowerCase().trim();
  if (!h) return null;
  const at = (plus: number) => ({ at: endOfDay(saidAt, tz, plus), source: 'due_hint' as const });
  if (/^(by )?(today|tonight|end of (the )?day)$/.test(h)) return at(0);
  if (/^(by )?tomorrow$/.test(h)) return at(1);
  if (/^(by )?(the )?(end of )?(this|the) week$|^this weekend$/.test(h))
    // Said on a Sunday, "this week" means the week ahead.
    return at((7 - weekday(saidAt, tz)) % 7 || 7);
  if (/^(by )?(the )?(end of )?next week$/.test(h))
    return at(((7 - weekday(saidAt, tz)) % 7 || 7) + 7);
  const day = h.match(
    /^(?:by |on |this |next )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)$/,
  );
  if (day) {
    const gap = (DAYS.indexOf(day[1]) - weekday(saidAt, tz) + 7) % 7 || 7;
    return at(gap);
  }
  return null;
}
export function urgencyOf(due: { at: number } | null, now: number, tz?: string): Urgency {
  if (!due) return 'none';
  if (now > due.at) return 'overdue';
  if (due.at <= endOfDay(now, tz)) return 'today';
  if (due.at <= endOfDay(now, tz, DUE_SOON_DAYS)) return 'soon';
  return 'later';
}
const dueText = (u: Urgency, at: number, now: number, tz?: string) =>
  u === 'overdue'
    ? `It was due ${fmt(new Date(at).toISOString(), tz)}.`
    : u === 'today'
      ? 'It is due today.'
      : at <= endOfDay(now, tz, 1)
        ? 'It is due tomorrow.'
        : `It is due ${fmt(new Date(at).toISOString(), tz)}.`;
/** Short form for the "N more open" list. */
const dueShort = (u: Urgency, at: number | null, now: number, tz?: string) =>
  at === null
    ? null
    : u === 'overdue'
      ? `was due ${fmt(new Date(at).toISOString(), tz)}`
      : u === 'today'
        ? 'due today'
        : at <= endOfDay(now, tz, 1)
          ? 'due tomorrow'
          : `due ${fmt(new Date(at).toISOString(), tz)}`;

/** What the user is working toward, in their own words: goals, the free-text goal and chosen interests. */
const goalTerms = (w: Workspace) =>
  [
    ...(w.profile.prefs?.goals || []),
    w.profile.goal || '',
    ...(w.profile.prefs?.interests || []),
  ].filter(Boolean);
/** Skills the user chose to work on: title words and the practice scenarios that exercise them. */
function focusOf(w: Workspace) {
  const ids = new Set(w.profile.learning?.goals || []);
  const skills = SKILLS.filter((s) => ids.has(s.id));
  return {
    skills,
    // Titles plus the topic tags of chosen skills ("Research", "Design"), not stage or goal tags.
    terms: [
      ...skills.map((s) => s.title),
      ...skills.flatMap((s) =>
        s.tags.filter((t) => /^[A-Z][a-z&\s]+$/.test(t) && t.split(' ').length === 1),
      ),
    ],
    scenarios: new Set(skills.flatMap((s) => s.practice || [])),
  };
}

/* ---------- groundedness ---------- */
/** True when the record still exists and the quoted text is still in the named field. */
export function verifyEvidence(w: Workspace, e: Evidence): boolean {
  const has = (v: unknown) => typeof v === 'string' && v.includes(e.quote);
  switch (e.source) {
    case 'chat': {
      const c = w.chats.find((x) => x.id === e.id);
      if (!c) return false;
      if (e.field === 'goal') return has(c.goal);
      if (e.field === 'scheduled_at') return c.scheduled_at === e.quote;
      if (e.field === 'debriefed_at') return c.debriefed_at === e.quote;
      if (e.field === 'summary') return has(c.debrief_json?.summary);
      if (e.field === 'follow_up_draft')
        return has(c.follow_up_draft_edit ?? c.debrief_json?.follow_up_draft);
      return false;
    }
    case 'action': {
      const a = w.action_items.find((x) => x.id === e.id);
      if (!a) return false;
      if (e.field === 'text') return has(a.text);
      if (e.field === 'due_hint') return has(a.due_hint);
      if (e.field === 'due_at') return a.due_at === e.quote;
      return false;
    }
    case 'person': {
      const p = w.people.find((x) => x.id === e.id);
      if (!p) return false;
      if (e.field === 'rhythm_days')
        return p.rhythm_days != null && String(p.rhythm_days) === e.quote;
      if (e.field === 'last_together') return lastTogether(p.id, w) === e.quote;
      if (e.field === 'ask') return p.ask?.at === e.quote && p.ask.status !== 'declined';
      if (e.field === 'role_change') return p.role_change?.seen_at === e.quote;
      return has((p as Record<string, unknown>)[e.field]);
    }
    case 'practice': {
      const s = (w.practice_sessions || []).find((x) => x.id === e.id);
      if (!s) return false;
      if (e.field === 'improve') return !!s.feedback?.improve.some((t) => t.includes(e.quote));
      // Something the learner chose to keep after practice (their own words or a pointer they picked).
      if (e.field === 'kept') return !!s.feedback?.self?.keep.includes(e.quote);
      return false;
    }
    case 'reflection': {
      const r = reflections(w).find((x) => x.date === e.id);
      return !!r && e.field === 'try_next' && r.r.try_next.some((t) => t.includes(e.quote));
    }
    case 'moment': {
      const m = (w.moments || []).find((x) => x.id === e.id);
      if (!m) return false;
      if (e.field === 'title') return has(m.title);
      if (e.field === 'happened_at') return m.happened_at === e.quote;
      if (e.field === 'person_ids') return m.person_ids.includes(e.quote);
      return false;
    }
    case 'profile': {
      const p = w.profile;
      if (e.field === 'interests') return !!p.prefs?.interests.includes(e.quote);
      if (e.field === 'goals') return !!p.prefs?.goals.includes(e.quote);
      if (e.field === 'learning') return !!p.learning?.goals.includes(e.quote);
      return false;
    }
  }
}

/** Promises with no object: important to the user, but GRID cannot say what the next step is (G4). */
const VAGUE =
  /^(follow up|reach out|keep in touch|stay in touch|check in|circle back|touch base|get back to (them|him|her)|look into it|do it|think about it)( with [a-z’']+)?\.?$/i;
/** A promise that is clearly the thank-you or follow-up note itself (G5). */
const THANK_YOU =
  /\bthank(s|[- ]you)?\b.*\b(note|email|message|card|text)\b|\bthank[- ]you (note|email|message|card)\b/i;
const FOLLOW_UP = /\b(follow[- ]?up|get back to|write back)\b/i;

/* ---------- V5: the user's own "try next time" intentions (G11) ---------- */
export type Intention = {
  text: string;
  /** Reflection date: the evidence id for reflections. */
  date: string;
  sourceId: string;
  sourceKind: string;
  personIds: string[];
  /** One of the preset conversation skills: about how any conversation goes. */
  skill: boolean;
  /** A later reflection recorded the matching "went well" (the app's own follow-through rule). */
  done: boolean;
};
const slug = (t: string) =>
  t
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
/**
 * Every "try next time" the user wrote, newest wording wins. An intention stays until a later
 * reflection records it as done, the user hides it, or they edit it out of the reflection. Time
 * alone never retires it.
 */
/** Where an intention came from: a reflection, or a practice session the learner kept. */
const intentionEvidence = (i: Intention): Evidence =>
  i.sourceKind === 'practice'
    ? { source: 'practice', id: i.sourceId, field: 'kept', quote: i.text }
    : { source: 'reflection', id: i.date, field: 'try_next', quote: i.text };
/** The key a "try next time" is hidden under, whichever chat it surfaced for. */
export const intentionKey = (text: string) => `intention:${slug(text)}`;
export function intentions(w: Workspace): Intention[] {
  const list = reflections(w);
  const out = new Map<string, Intention>();
  list.forEach((x, i) =>
    x.r.try_next.forEach((text) => {
      const proof = TRY_NEXT.find((t) => t.label === text)?.proof;
      const chat = x.kind === 'chat' ? w.chats.find((c) => c.id === x.id) : null;
      const moment = x.kind !== 'chat' ? (w.moments || []).find((m) => m.id === x.id) : null;
      out.set(slug(text), {
        text,
        date: x.date,
        sourceId: x.id,
        sourceKind: x.kind,
        personIds: chat ? [chat.person_id] : moment?.person_ids || [],
        skill: !!proof,
        done: !!proof && list.slice(i + 1).some((y) => y.r.went_well.includes(proof)),
      });
    }),
  );
  // Practice: only what the learner chose to keep after a session. Nothing they said during practice
  // becomes an intention by itself.
  (w.practice_sessions || [])
    .filter((p) => p.status === 'completed' && p.feedback?.self?.keep.length)
    .sort((a, b) => (a.completed_at || '').localeCompare(b.completed_at || ''))
    .forEach((p) =>
      p.feedback!.self!.keep.forEach((text) => {
        const key = slug(text);
        // A reflection written later than the practice keeps its own (newer) record.
        if (out.has(key) && out.get(key)!.date > (p.completed_at || '')) return;
        out.set(key, {
          text,
          date: p.completed_at || p.created_at,
          sourceId: p.id,
          sourceKind: 'practice',
          personIds: p.person_id ? [p.person_id] : [],
          skill: !!TRY_NEXT.find((t) => t.label === text),
          done: false,
        });
      }),
    );
  return [...out.values()];
}

/* ---------- 1. candidates ---------- */
export function candidates(w: Workspace, now = Date.now(), history: RecHistory = {}): Candidate[] {
  const out: Candidate[] = [];
  const person = (id: string) => w.people.find((p) => p.id === id);
  const goals = goalTerms(w);
  const focus = focusOf(w);
  const tz = w.profile.timezone;
  const novelty = (key: string) => clamp(1 / (1 + (history[key]?.shown || 0)));
  const repetition = (key: string) => {
    const h = history[key];
    return h && !h.acted && !h.opened ? clamp((h.shown - 1) / MAX_REPEATS) : 0;
  };
  const base = (key: string) => ({ novelty: novelty(key), repetition: repetition(key) });
  const upcoming = w.chats
    .filter((c) => c.status === 'prepped' && c.scheduled_at)
    .map((c) => ({ c, days: (new Date(c.scheduled_at!).getTime() - now) / DAY }))
    .filter((x) => x.days >= -0.5 && x.days <= 7)
    .sort((a, b) => a.days - b.days);

  // Prep: a conversation the user planned for this week.
  for (const { c, days } of upcoming) {
    const p = person(c.person_id);
    if (!p) continue;
    const key = `prep:${c.id}`;
    const context = about(c.goal, personContext(p));
    const focusHit = overlap(context, focus.terms);
    const cd = calendarDays(c.scheduled_at!, now, tz);
    const when = cd <= 0 ? 'today' : cd === 1 ? 'tomorrow' : `on ${fmt(c.scheduled_at!, tz)}`;
    const b = base(key);
    out.push({
      key,
      kind: 'prep',
      title: `Your chat with ${firstName(p.name)} is ${when}`,
      body: `Goal: ${firstSentence(c.goal)}`,
      why: `You planned this chat to “${firstSentence(c.goal)}”.${focusHit ? ` It touches ${focus.skills.map((s) => s.title.toLowerCase()).join(' and ')}, which you chose to work on.` : ''}`,
      whyNow: `It is ${when}.`,
      // The next step for this chat, as the board words it: plan, then rehearse, then review.
      action: !c.prep_json
        ? { label: 'Make a plan', href: `/app/chats/${c.id}?tab=prep` }
        : !(w.practice_sessions || []).some((x) => x.chat_id === c.id && x.status === 'completed')
          ? { label: 'Rehearse it', href: `/app/chats/${c.id}?tab=practice` }
          : { label: 'Open your plan', href: `/app/chats/${c.id}?tab=prep` },
      people: [p.name],
      evidence: [
        { source: 'chat', id: c.id, field: 'goal', quote: firstSentence(c.goal) },
        { source: 'chat', id: c.id, field: 'scheduled_at', quote: c.scheduled_at! },
      ],
      factors: {
        // V2 floored this at 0.6, which made every planned chat equally "on goal" (G1). Now it is the
        // overlap between the user's goals and what the chat is about. A chat still clears the quiet
        // line on timing alone; goal fit only orders chats against each other.
        goalFit: overlap(context, goals),
        evidence: 1,
        focus: focusHit,
        commitment: 0.5,
        timeliness: clamp(1 - days / 7),
        novelty: b.novelty,
      },
      penalties: { repetition: b.repetition, weakEvidence: 0, effort: 0.3, lowConfidence: 0 },
      // A chat happens whether or not it fits the goal, so its time decides how soon it needs you.
      deadline: new Date(c.scheduled_at!).getTime(),
      tier: days <= PREP_NOW_DAYS ? 1 : days <= PREP_PAIR_DAYS ? 2 : 3,
    });
  }

  // Capture: a chat the user planned has just passed and nothing was written down (G3).
  for (const c of w.chats.filter((x) => x.status === 'prepped' && x.scheduled_at)) {
    const ago = (now - new Date(c.scheduled_at!).getTime()) / DAY;
    if (ago < CAPTURE_WINDOW_DAYS.from || ago > CAPTURE_WINDOW_DAYS.to) continue;
    const p = person(c.person_id);
    if (!p) continue;
    const key = `capture:${c.id}`;
    const b = base(key);
    const context = about(c.goal, personContext(p));
    out.push({
      key,
      kind: 'capture',
      title: `Did your chat with ${firstName(p.name)} happen?`,
      body: 'Capture it while it’s fresh. A few words is enough.',
      why: `You planned this chat to “${firstSentence(c.goal)}” and there are no notes yet.`,
      whyNow:
        ago < 1.5
          ? 'It was scheduled yesterday or earlier today.'
          : `It was scheduled ${Math.round(ago)} days ago; memory fades fast.`,
      action: { label: 'Add notes', href: `/app/chats/${c.id}?tab=debrief` },
      people: [p.name],
      deadline: new Date(c.scheduled_at!).getTime() + CAPTURE_WINDOW_DAYS.to * DAY,
      // Memory fades within days: worth doing soon, but not a hard deadline.
      tier: 2,
      evidence: [
        { source: 'chat', id: c.id, field: 'goal', quote: firstSentence(c.goal) },
        { source: 'chat', id: c.id, field: 'scheduled_at', quote: c.scheduled_at! },
      ],
      factors: {
        goalFit: overlap(context, goals),
        evidence: 1,
        focus: overlap(context, focus.terms),
        // The user planned it, so capturing it is close to a promise they made.
        commitment: 0.6,
        timeliness: clamp(
          1 -
            ((ago - CAPTURE_WINDOW_DAYS.from) /
              (CAPTURE_WINDOW_DAYS.to - CAPTURE_WINDOW_DAYS.from)) *
              0.6,
        ),
        novelty: b.novelty,
      },
      penalties: { repetition: b.repetition, weakEvidence: 0, effort: 0.3, lowConfidence: 0 },
    });
  }

  // Commitments: things the user wrote down that they would do.
  for (const a of w.action_items.filter((x) => !x.done && x.owner === 'me')) {
    const c = w.chats.find((x) => x.id === a.chat_id);
    const p = person(a.person_id);
    if (!c || !p || c.status !== 'debriefed' || !c.debriefed_at) continue;
    const key = `commitment:${a.id}`;
    const h = history[key];
    // A user who opened or acted on an old promise has reaffirmed it; age counts from then.
    const since = h?.acted || h?.opened || c.debriefed_at;
    const age = (now - new Date(since).getTime()) / DAY;
    const b = base(key);
    const nextChat = upcoming.find((x) => x.c.person_id === p.id);
    const rest = a.text.replace(/^(i will|i'll|i’ll)\s+/i, '').trim();
    // G4: importance and actionability are separate. A vague promise still matters; GRID just
    // cannot suggest a concrete step, so it says so and asks for the missing detail.
    const vague = VAGUE.test(rest);
    // G5: the follow-up for this conversation is marked sent and the promise is clearly that note.
    // Only a real follow-up record counts as a completion signal.
    const followUpSent =
      c.follow_up_sent && !!(c.follow_up_draft_edit ?? c.debrief_json?.follow_up_draft);
    const doneElsewhere = followUpSent && THANK_YOU.test(rest);
    // ...or it might be: ask, don't assume.
    const maybeDone = followUpSent && !doneElsewhere && FOLLOW_UP.test(rest);
    // G6: no cliff. Full weight for two weeks, then it fades; from a month it is asked about once.
    const weight =
      age <= COMMITMENT_FULL_DAYS
        ? 1
        : clamp(1 - (age - COMMITMENT_FULL_DAYS) / (COMMITMENT_FADE_DAYS - COMMITMENT_FULL_DAYS));
    const stale = age >= STALE_DAYS;
    // G13: a date the user gave makes the promise time-bound. Counted from when they said it.
    const due = dueOf(a, new Date(c.debriefed_at).getTime(), tz);
    const urgency = urgencyOf(due, now, tz);
    const dated = !stale && !maybeDone && due ? dueText(urgency, due.at, now, tz) : null;
    const sinceText =
      age < 1
        ? 'You said it today.'
        : `${Math.round(age)} ${Math.round(age) === 1 ? 'day' : 'days'} since you said it.`;
    const who = firstName(p.name);
    const copy = stale
      ? {
          title: 'Still relevant?',
          body: `“${a.text}”. Keep it, or let it go.`,
          why: `You wrote “${a.text}” after talking with ${who}, ${Math.round(age)} days ago, and it is still open.`,
          whyNow: 'It is a month old. Grid asks once, then leaves it with you.',
          action: { label: 'Keep or close', href: `/app/chats/${c.id}?tab=debrief` },
        }
      : maybeDone
        ? {
            title: 'Already done?',
            body: `“${a.text}”`,
            why: `Your follow-up to ${who} is marked sent, and “${a.text}” is still open.`,
            whyNow: 'The two records disagree, so Grid asks rather than nudges.',
            action: { label: 'Mark done or keep', href: `/app/chats/${c.id}?tab=debrief` },
          }
        : vague
          ? {
              title: 'You left yourself a follow-up',
              body: `“${a.text}”. Add what you meant so Grid can help you remember it.`,
              why: `You wrote “${a.text}” after talking with ${who}, without saying what or when.`,
              whyNow: nextChat
                ? `You see ${who} again ${nextChat.days < 2 ? 'soon' : 'this week'}.`
                : sinceText,
              action: { label: 'Add detail', href: `/app/chats/${c.id}?tab=debrief` },
            }
          : {
              title: rest.replace(/^./, (m) => m.toUpperCase()),
              body: `From your chat with ${who}${a.due_hint ? ` · ${a.due_hint}` : ''}`,
              why: `You wrote “${a.text}” after talking with ${who}${a.due_hint ? ` and said “${a.due_hint}”` : ''}.`,
              whyNow:
                dated ??
                (nextChat
                  ? `You see ${who} again ${nextChat.days < 2 ? 'soon' : 'this week'}.`
                  : sinceText),
              // Unsent follow-up: keeping the promise happens in that message, so go there.
              action: c.follow_up_sent
                ? { label: 'Open notes', href: `/app/chats/${c.id}?tab=debrief` }
                : { label: 'Write your follow-up', href: `/app/chats/${c.id}?tab=follow-up` },
            };
    const context = about(a.text, c.goal, personContext(p));
    out.push({
      key,
      kind: 'commitment',
      ...copy,
      people: [p.name],
      evidence: [
        { source: 'action', id: a.id, field: 'text', quote: a.text },
        // The date is part of the claim, so it is evidence too (caught by the quoting check).
        ...(a.due_hint
          ? [{ source: 'action' as const, id: a.id, field: 'due_hint', quote: a.due_hint }]
          : []),
        ...(a.due_at
          ? [{ source: 'action' as const, id: a.id, field: 'due_at', quote: a.due_at }]
          : []),
      ],
      factors: {
        goalFit: overlap(context, goals),
        evidence: 1,
        focus: overlap(context, focus.terms),
        commitment: stale ? 0.6 : weight,
        // V3 gave any due hint 0.8. V4 reads the date: due now or past is fully timely.
        timeliness: stale
          ? 0.5
          : urgency === 'overdue' || urgency === 'today' || nextChat
            ? 1
            : urgency === 'soon'
              ? 0.9
              : urgency === 'later'
                ? 0.8
                : clamp(0.7 - age / 45),
        novelty: b.novelty,
      },
      penalties: {
        repetition: b.repetition,
        weakEvidence: 0,
        effort: stale || maybeDone ? 0.2 : 0.4,
        // Confidence that GRID can suggest a useful next step, not how much the promise matters.
        lowConfidence: vague ? 0.5 : 0,
      },
      doneElsewhere,
      staleCheck: stale,
      urgency: stale || maybeDone ? 'none' : urgency,
      deadline: due && !stale && !maybeDone ? due.at : undefined,
      // An explicit date due now or past needs attention today; within two days, soon. Asking
      // "Still relevant?" or "Already done?" is never urgent.
      tier:
        stale || maybeDone
          ? 3
          : urgency === 'overdue' || urgency === 'today'
            ? 1
            : urgency === 'soon'
              ? 2
              : 3,
    });
  }

  // Event capture: the user logged an event with people they met and wrote nothing about it (G7).
  // One prompt per event, never one per person. Grid asks; it never says what they learned.
  for (const m of (w.moments || []).filter((x) => x.kind === 'event')) {
    const ago = (now - new Date(m.happened_at).getTime()) / DAY;
    if (ago < EVENT_CAPTURE_DAYS.from || ago > EVENT_CAPTURE_DAYS.to) continue;
    if (m.reflection || m.note.trim().length >= EVENT_CAPTURED_CHARS) continue;
    const met = m.person_ids.map((id) => person(id)).filter((p): p is NonNullable<typeof p> => !!p);
    if (!met.length) continue;
    const key = `event_capture:${m.id}`;
    const b = base(key);
    const names = met.map((p) => firstName(p.name));
    const list =
      names.length <= 2
        ? names.join(' and ')
        : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
    const context = about(m.title, ...met.map(personContext));
    out.push({
      key,
      kind: 'event_capture',
      title: `What stood out at ${m.title}?`,
      body: 'A few words about who you met and what you want to remember.',
      why: `You logged “${m.title}” with ${met.length} ${met.length === 1 ? 'person' : 'people'}: ${list}. Nothing is written about it yet.`,
      whyNow:
        ago < 1
          ? 'It was today.'
          : ago < 2
            ? 'It was yesterday.'
            : `It was ${Math.round(ago)} days ago; details fade fast.`,
      action: { label: 'Capture it', href: `/app?capture=${m.id}` },
      people: met.map((p) => p.name),
      evidence: [
        { source: 'moment', id: m.id, field: 'title', quote: m.title },
        { source: 'moment', id: m.id, field: 'happened_at', quote: m.happened_at },
        ...met.map((p) => ({
          source: 'moment' as const,
          id: m.id,
          field: 'person_ids',
          quote: p.id,
        })),
      ],
      factors: {
        goalFit: overlap(context, goals),
        evidence: 1,
        focus: overlap(context, focus.terms),
        // Unlike a planned chat, nothing was promised: lower than capture's 0.6.
        commitment: 0.4,
        timeliness: clamp(
          1 -
            ((ago - EVENT_CAPTURE_DAYS.from) / (EVENT_CAPTURE_DAYS.to - EVENT_CAPTURE_DAYS.from)) *
              0.6,
        ),
        novelty: b.novelty,
      },
      penalties: { repetition: b.repetition, weakEvidence: 0, effort: 0.3, lowConfidence: 0 },
      deadline: new Date(m.happened_at).getTime() + EVENT_CAPTURE_DAYS.to * DAY,
      tier: 2,
    });
  }

  // Reflect and follow up: recent conversations not yet closed out.
  for (const c of w.chats.filter((x) => x.status === 'debriefed' && x.debriefed_at)) {
    const p = person(c.person_id);
    if (!p) continue;
    const age = (now - new Date(c.debriefed_at!).getTime()) / DAY;
    const summary = firstSentence(c.debrief_json?.summary);
    if (!c.reflection && age <= 21 && summary) {
      const key = `reflect:${c.id}`;
      const b = base(key);
      out.push({
        key,
        kind: 'reflect',
        title: `How did it go with ${firstName(p.name)}?`,
        body: 'One thing that worked, one to try next time.',
        why: `You captured notes (“${summary}”) but no reflection yet.`,
        whyNow:
          age < 2
            ? 'It is still fresh.'
            : `${Math.round(age)} days ago, still recent enough to remember.`,
        action: { label: 'Note how it went', href: `/app/chats/${c.id}?tab=reflect` },
        people: [p.name],
        evidence: [
          { source: 'chat', id: c.id, field: 'summary', quote: summary },
          { source: 'chat', id: c.id, field: 'debriefed_at', quote: c.debriefed_at! },
        ],
        factors: {
          goalFit: overlap(about(c.goal, c.debrief_json?.summary, personContext(p)), goals),
          evidence: 1,
          focus: overlap(about(c.goal, c.debrief_json?.summary, personContext(p)), focus.terms),
          commitment: 0,
          timeliness: clamp(1 - age / 21),
          novelty: b.novelty,
        },
        penalties: { repetition: b.repetition, weakEvidence: 0, effort: 0.15, lowConfidence: 0 },
      });
    }
    const draft = c.follow_up_draft_edit ?? c.debrief_json?.follow_up_draft;
    if (!c.follow_up_sent && draft && age >= 0.5 && age <= 14) {
      const key = `follow_up:${c.id}`;
      const b = base(key);
      // The draft's first real sentence, past the greeting.
      const quote = firstSentence(draft.replace(/^\s*(hi|hello|hey|dear)\b[^\n]*\n+/i, '')).slice(
        0,
        80,
      );
      out.push({
        key,
        kind: 'follow_up',
        title: `Send your follow-up to ${firstName(p.name)}`,
        body: 'Your draft is ready to edit. Grid never sends it for you.',
        why: `Your follow-up draft to ${firstName(p.name)} is not marked as sent.`,
        whyNow:
          age <= 3
            ? 'A note in the first few days lands best.'
            : `${Math.round(age)} days since you spoke.`,
        action: { label: 'Write your follow-up', href: `/app/chats/${c.id}?tab=follow-up` },
        people: [p.name],
        evidence: [
          { source: 'chat', id: c.id, field: 'follow_up_draft', quote },
          { source: 'chat', id: c.id, field: 'debriefed_at', quote: c.debriefed_at! },
        ],
        factors: {
          goalFit: overlap(about(c.goal, personContext(p)), goals),
          evidence: 1,
          focus: 0,
          commitment: 0.6,
          timeliness: age <= 3 ? 1 : clamp(1 - age / 14),
          novelty: b.novelty,
        },
        penalties: { repetition: b.repetition, weakEvidence: 0, effort: 0.25, lowConfidence: 0 },
      });
    }
  }

  // Practice: build on the coach's last point, or on the user's own "try next time".
  const session = latestPractice(w);
  const soon = upcoming.find((x) => x.days <= 3);
  if (session?.feedback?.improve[0]) {
    const point = session.feedback.improve[0];
    const key = `practice:${session.id}`;
    const b = base(key);
    const age = (now - new Date(session.completed_at || session.created_at).getTime()) / DAY;
    const p = soon && person(soon.c.person_id);
    out.push({
      key,
      kind: 'practice',
      title: 'Practise the point from your last session',
      body: point,
      why: `Your coach feedback said: “${point}”.${focus.scenarios.has(session.scenario_id) ? ' It is part of a skill you chose to work on.' : ''}`,
      whyNow: p
        ? `Your chat with ${firstName(p.name)} is coming up.`
        : `${Math.round(age)} days since that session.`,
      action: {
        label: 'Try it again',
        href: `/app/learn?practice=${session.scenario_id.startsWith('chat:') ? 'start-coffee-chat' : session.scenario_id}`,
      },
      people: p ? [p.name] : [],
      evidence: [{ source: 'practice', id: session.id, field: 'improve', quote: point }],
      factors: {
        goalFit: overlap(about(point, session.scenario_id.replace(/-/g, ' ')), goals),
        evidence: 0.9,
        focus: focus.scenarios.has(session.scenario_id) ? 1 : overlap(point, focus.terms),
        commitment: 0,
        timeliness: p ? 0.9 : clamp(0.7 - age / 30),
        novelty: b.novelty,
      },
      penalties: { repetition: b.repetition, weakEvidence: 0, effort: 0.5, lowConfidence: 0 },
    });
  }

  // Practice intentions (G11): the user's own "try next time". Persistent user intent, so no decay
  // and no novelty penalty. It surfaces on Home only at a moment it is relevant to: a conversation
  // in the next week that is with the same person, about overlapping words, or, for a preset
  // conversation skill, the next conversation at all ("next time" is the user's own word).
  // Otherwise it waits (trace only) and stays on the chat page and in Learn.
  const active = intentions(w).filter((x) => !x.done);
  const byChat = new Map<string, { i: Intention; why: 'person' | 'topic' | 'skill' }[]>();
  const soonChats = upcoming.filter((x) => x.days <= INTENTION_LOOKAHEAD_DAYS);
  for (const i of active) {
    let hit: { c: (typeof soonChats)[number]; why: 'person' | 'topic' | 'skill' } | null = null;
    for (const x of soonChats) {
      const p = person(x.c.person_id);
      if (!p) continue;
      if (i.personIds.includes(p.id)) hit = { c: x, why: 'person' };
      else if (overlap(about(x.c.goal, personContext(p)), [i.text]) > 0)
        hit = { c: x, why: 'topic' };
      else if (i.skill) hit = hit ?? { c: x, why: 'skill' };
      if (hit && hit.why !== 'skill') break;
    }
    const evidence: Evidence[] = [intentionEvidence(i)];
    if (!hit) {
      out.push({
        key: `intention:${slug(i.text)}`,
        kind: 'practice',
        title: i.text,
        body: '',
        why: `You chose “${i.text}” to try next time.`,
        whyNow: 'Waiting for a conversation it fits.',
        action: { label: 'Practise it', href: '/app/learn?tab=practice' },
        people: [],
        evidence,
        factors: {
          goalFit: 0,
          evidence: 0.8,
          focus: 0,
          commitment: 0.5,
          timeliness: 0,
          novelty: 1,
        },
        penalties: { repetition: 0, weakEvidence: 0, effort: 0.5, lowConfidence: 0 },
        intent: true,
        dismissKey: `intention:${slug(i.text)}`,
        waiting: true,
      });
      continue;
    }
    const list = byChat.get(hit.c.c.id) || [];
    list.push({ i, why: hit.why });
    byChat.set(hit.c.c.id, list);
  }
  for (const [chatId, list] of byChat) {
    const x = soonChats.find((y) => y.c.id === chatId)!;
    const p = person(x.c.person_id)!;
    // The most specific reason leads: same person, then topic, then a general skill; newest first.
    const rank = { person: 0, topic: 1, skill: 2 };
    list.sort((a, b) => rank[a.why] - rank[b.why] || b.i.date.localeCompare(a.i.date));
    const [{ i, why: reason }, ...others] = list;
    const who = firstName(p.name);
    const cd = calendarDays(x.c.scheduled_at!, now, tz);
    const when = cd <= 0 ? 'today' : cd === 1 ? 'tomorrow' : `on ${fmt(x.c.scheduled_at!, tz)}`;
    const key = `intention:${slug(i.text)}:${chatId}`;
    const b = base(key);
    out.push({
      key,
      kind: 'practice',
      // Read back in the second person (the s04 copy defect fixed before packet v1; reintroduced and
      // caught again in V5).
      title: `In your chat with ${who}: ${toYou(i.text.charAt(0).toLowerCase() + i.text.slice(1))}`,
      body: 'Something you chose to try next time.',
      why: `In a past reflection you chose “${i.text}” to try next time.`,
      whyNow:
        reason === 'person'
          ? `You see ${who} again ${when}.`
          : reason === 'topic'
            ? `Your chat ${when} is about “${firstSentence(x.c.goal)}”.`
            : `Your next conversation is ${when}, with ${who}.`,
      action: { label: 'Open your plan', href: `/app/chats/${chatId}` },
      people: [p.name],
      evidence: [
        intentionEvidence(i),
        { source: 'chat', id: chatId, field: 'scheduled_at', quote: x.c.scheduled_at! },
        ...(reason === 'topic'
          ? [{ source: 'chat' as const, id: chatId, field: 'goal', quote: firstSentence(x.c.goal) }]
          : []),
      ],
      factors: {
        goalFit: overlap(i.text, goals),
        evidence: reason === 'skill' ? 0.7 : 0.9,
        focus: overlap(i.text, focus.terms),
        commitment: 0.5,
        timeliness: clamp(1 - x.days / INTENTION_LOOKAHEAD_DAYS),
        // Persistent intent: being seen before does not make it less worth doing.
        novelty: 1,
      },
      penalties: { repetition: b.repetition, weakEvidence: 0, effort: 0.4, lowConfidence: 0 },
      intent: true,
      dismissKey: `intention:${slug(i.text)}`,
      group: others.map((o) => ({
        key: `intention:${slug(o.i.text)}`,
        text: o.i.text,
        person: '',
        due: null,
        urgency: 'none' as const,
        evidence: [intentionEvidence(o.i)],
      })),
    });
  }

  // Intro: only from what the user wrote about each person.
  const idea = introIdeas(w, 1)[0];
  if (idea && (idea.a.looking_for || idea.b.looking_for)) {
    const asker = idea.a.looking_for ? idea.a : idea.b;
    const helper = asker === idea.a ? idea.b : idea.a;
    const key = `intro:${idea.a.id}:${idea.b.id}`;
    const b = base(key);
    const evidence: Evidence[] = [
      { source: 'person', id: asker.id, field: 'looking_for', quote: asker.looking_for! },
    ];
    if (helper.can_help_with)
      evidence.push({
        source: 'person',
        id: helper.id,
        field: 'can_help_with',
        quote: helper.can_help_with,
      });
    out.push({
      key,
      kind: 'intro',
      title: `Introduce ${firstName(idea.a.name)} and ${firstName(idea.b.name)}?`,
      body: idea.reason,
      why: `You noted ${firstName(asker.name)} is looking for “${asker.looking_for}”${helper.can_help_with ? ` and ${firstName(helper.name)} can help with “${helper.can_help_with}”` : ''}.`,
      whyNow: 'Not urgent. Ask both first.',
      action: {
        label: 'Draft the intro',
        href: `/app?compose=intro&people=${idea.a.id},${idea.b.id}`,
      },
      people: [idea.a.name, idea.b.name],
      evidence,
      factors: {
        goalFit: 0.2,
        evidence: helper.can_help_with ? 0.8 : 0.5,
        focus: 0,
        commitment: 0,
        timeliness: 0.2,
        novelty: b.novelty,
      },
      penalties: {
        repetition: b.repetition,
        weakEvidence: helper.can_help_with ? 0 : 0.5,
        effort: 0.7,
        lowConfidence: clamp(1 - idea.strength / 6),
      },
    });
  }

  // Reconnect: only against a rhythm the user set themselves. Never a judgment about the relationship.
  for (const p of w.people) {
    if (p.rhythm_days == null) continue;
    const last = lastTogether(p.id, w, now);
    if (!last) continue;
    const days = Math.floor((now - new Date(last).getTime()) / DAY);
    const over = days - p.rhythm_days;
    // G10: the rhythm is due on the day it is reached (V3/V4: only from the day after, because a
    // score happened to cross the line then). A chat already planned with them covers it.
    if (over < 0 || upcoming.some((x) => x.c.person_id === p.id)) continue;
    const loop = w.action_items.find((a) => a.person_id === p.id && !a.done);
    // One cycle per last contact: a new interaction starts a fresh cycle, so being ignored in one
    // cycle does not silence the user's own rhythm forever.
    const key = `reconnect:${p.id}:${last.slice(0, 10)}`;
    const b = base(key);
    const evidence: Evidence[] = [
      { source: 'person', id: p.id, field: 'rhythm_days', quote: String(p.rhythm_days) },
      { source: 'person', id: p.id, field: 'last_together', quote: last },
    ];
    if (loop) evidence.push({ source: 'action', id: loop.id, field: 'text', quote: loop.text });
    out.push({
      key,
      kind: 'reconnect',
      title: `It has been ${days} days since you talked with ${firstName(p.name)}`,
      body: loop ? `Open from last time: ${loop.text}` : 'A short check-in keeps the thread.',
      why: `You asked to be in touch about every ${p.rhythm_days} days.${loop ? ` “${loop.text}” is still open.` : ''}`,
      whyNow:
        over === 0
          ? `Today is ${p.rhythm_days} days, the rhythm you set.`
          : `${over} ${over === 1 ? 'day' : 'days'} past the rhythm you set.`,
      action: { label: 'Draft a check-in', href: `/app/people/${p.id}?compose=check_in` },
      people: [p.name],
      evidence,
      // The rhythm is the user's own reminder request, so it counts as a commitment they made.
      factors: {
        goalFit: 0.2,
        evidence: loop ? 0.9 : 0.8,
        focus: 0,
        commitment: loop ? 0.8 : 0.5,
        // Measured against the user's own cadence: due today is 0.4, a full cycle overdue is 1.
        timeliness: clamp(0.4 + (0.6 * over) / p.rhythm_days),
        novelty: b.novelty,
      },
      penalties: { repetition: b.repetition, weakEvidence: 0, effort: 0.5, lowConfidence: 0 },
      // Eligible because the user asked for it and it is due, not because a weight crossed a line.
      // Never urgent (tier 3) and never an interruption (engagement policy: prep only).
      intent: true,
      dismissKey: `reconnect:${p.id}`,
      tier: 3,
    });
  }

  // Asks for a chat: the user's own outreach. A yes not yet planned, or no reply after 10 days.
  for (const a of askedPeople(w, now)) {
    if (a.stage === 'waiting') continue;
    const p = a.person;
    const f = firstName(p.name);
    const evidence: Evidence[] = [{ source: 'person', id: p.id, field: 'ask', quote: a.ask.at }];
    const asked = new Intl.DateTimeFormat('en', {
      month: 'short',
      day: 'numeric',
      timeZone: tz,
    }).format(new Date(a.ask.at));
    if (a.stage === 'yes') {
      const key = `ask:yes:${p.id}:${a.ask.at.slice(0, 10)}`;
      const b = base(key);
      out.push({
        key,
        kind: 'ask',
        title: `Plan your chat with ${f}`,
        body: `${f} said yes to your ask.`,
        why: `You asked ${f} for a chat on ${asked}, and marked that they said yes.`,
        whyNow: 'A yes is easiest to act on while it’s fresh.',
        action: { label: 'Plan the chat', href: `/app/chats/new?person=${p.id}` },
        people: [p.name],
        evidence,
        factors: {
          goalFit: 0.4,
          evidence: 0.9,
          focus: 0,
          commitment: 0.8,
          timeliness: 0.7,
          novelty: b.novelty,
        },
        penalties: { repetition: b.repetition, weakEvidence: 0, effort: 0.3, lowConfidence: 0 },
        intent: true,
        dismissKey: `ask:${p.id}`,
        tier: 2,
      });
    } else {
      const key = `ask:nudge:${p.id}:${a.ask.at.slice(0, 10)}`;
      const b = base(key);
      out.push({
        key,
        kind: 'ask',
        title: `Nudge ${f} about a chat`,
        body: 'One short follow-up is normal and polite.',
        why: `You asked ${f} for a chat on ${asked} and haven’t heard back.`,
        whyNow: `${a.days} days with no reply. One nudge is fine; after that, let it go.`,
        action: { label: 'Draft a nudge', href: `/app/people/${p.id}?ask=nudge` },
        people: [p.name],
        evidence,
        factors: {
          goalFit: 0.3,
          evidence: 0.9,
          focus: 0,
          commitment: 0.6,
          timeliness: clamp(0.4 + (a.days - NUDGE_AFTER_DAYS) / 20),
          novelty: b.novelty,
        },
        penalties: { repetition: b.repetition, weakEvidence: 0, effort: 0.3, lowConfidence: 0 },
        intent: true,
        dismissKey: `ask:${p.id}`,
        tier: 3,
      });
    }
  }

  // New role: only one the user confirmed from their own connections file, for 30 days, and only
  // until they've been in touch since.
  for (const p of w.people) {
    const rc = p.role_change;
    if (!rc) continue;
    const seen = new Date(rc.seen_at).getTime();
    const age = (now - seen) / DAY;
    const since = lastTogether(p.id, w, now);
    if (age > NEW_ROLE_DAYS || (since && new Date(since).getTime() > seen)) continue;
    const f = firstName(p.name);
    const key = `new_role:${p.id}:${rc.seen_at.slice(0, 10)}`;
    const b = base(key);
    const was = [rc.from_role, rc.from_company].filter(Boolean).join(' at ');
    const now_ = [rc.to_role, rc.to_company].filter(Boolean).join(' at ');
    out.push({
      key,
      kind: 'new_role',
      title: `${f} started a new role${rc.to_company ? ` at ${rc.to_company}` : ''}`,
      body: 'A short congratulations is the easiest reason to get back in touch.',
      why: `Your LinkedIn connections file lists ${f} as ${now_}${was ? ` (was ${was})` : ''}, and you updated them.`,
      whyNow:
        age < 1
          ? 'You noticed it today. Congratulations land best early.'
          : `You noticed it ${Math.round(age)} ${Math.round(age) === 1 ? 'day' : 'days'} ago. Congratulations land best early.`,
      action: { label: 'Say congratulations', href: `/app/people/${p.id}?compose=check_in` },
      people: [p.name],
      evidence: [{ source: 'person', id: p.id, field: 'role_change', quote: rc.seen_at }],
      factors: {
        goalFit: 0.3,
        evidence: 0.9,
        focus: 0,
        commitment: 0,
        timeliness: clamp(1 - age / NEW_ROLE_DAYS),
        novelty: b.novelty,
      },
      penalties: { repetition: b.repetition, weakEvidence: 0, effort: 0.3, lowConfidence: 0 },
      dismissKey: `new_role:${p.id}`,
      tier: 3,
    });
  }

  // Skill: only when it matches interests or goals the user selected. Generic by nature, so weighted down.
  const rec = recommendSkills(w.profile, 3).find(
    (r) => r.matched.length && !(w.profile.learning?.goals || []).includes(r.skill.id),
  );
  if (rec) {
    const key = `skill:${rec.skill.id}`;
    const b = base(key);
    const matched = rec.matched.filter(
      (m) => w.profile.prefs?.interests.includes(m) || w.profile.prefs?.goals.includes(m),
    );
    out.push({
      key,
      kind: 'skill',
      title: `Worth a look: ${rec.skill.title}`,
      body: rec.skill.blurb,
      why: matched.length ? `You selected ${matched.map((m) => `“${m}”`).join(' and ')}.` : rec.why,
      whyNow: 'Not tied to a date.',
      action: { label: 'Explore this skill', href: `/app/learn?skill=${rec.skill.id}` },
      people: [],
      evidence: matched.map((m) => ({
        source: 'profile' as const,
        id: w.profile.id,
        field: w.profile.prefs?.interests.includes(m) ? 'interests' : 'goals',
        quote: m,
      })),
      factors: {
        goalFit: clamp(matched.length / 2),
        evidence: 0.4,
        focus: 0,
        commitment: 0,
        timeliness: 0.1,
        novelty: b.novelty,
      },
      penalties: { repetition: b.repetition, weakEvidence: 0.6, effort: 0.6, lowConfidence: 0.3 },
    });
  }
  return out.map((c) => ({ ...c, why: tidy(c.why), whyNow: tidy(c.whyNow), body: tidy(c.body) }));
}

/* ---------- 2–3. eligibility and ranking ---------- */
export function score(c: Candidate) {
  const plus = (Object.keys(WEIGHTS) as (keyof Factors)[]).reduce(
    (n, k) => n + WEIGHTS[k] * c.factors[k],
    0,
  );
  const minus = (Object.keys(PENALTY_WEIGHTS) as (keyof Penalties)[]).reduce(
    (n, k) => n + PENALTY_WEIGHTS[k] * c.penalties[k],
    0,
  );
  return Math.round((plus - minus) * 100) / 100;
}
function gate(w: Workspace, c: Candidate, history: RecHistory, now: number): Gate | null {
  if (!c.evidence.length) return 'no-evidence';
  if (!c.evidence.every((e) => verifyEvidence(w, e))) return 'ungrounded';
  if (c.doneElsewhere) return 'already-done';
  if (isDismissed(w, c.key, now) || (c.dismissKey && isDismissed(w, c.dismissKey, now)))
    return 'dismissed';
  if (c.waiting) return 'waiting-for-moment';
  const h = history[c.key];
  // "Still relevant?" is asked once. Silence is an answer; only opening or acting brings it back.
  if (c.staleCheck && h && h.shown >= 1 && !h.opened && !h.acted) return 'stale-asked';
  if (h?.acted && (now - new Date(h.acted).getTime()) / DAY < ACTED_QUIET_DAYS) return 'acted';
  if (h && !h.acted && !h.opened && h.shown >= MAX_REPEATS) return 'repeated';
  return null;
}

/** Days until the chat a prep item is about, read from its own evidence. */
const chatDays = (c: Candidate, now: number) => {
  const at = c.evidence.find((e) => e.field === 'scheduled_at')?.quote;
  return at ? (new Date(at).getTime() - now) / DAY : null;
};

/**
 * The full pipeline. `shown` is what the user sees (at most `limit`, one per kind, possibly none).
 * `trace` keeps every candidate with its score and the gate that stopped it, for evals and "why".
 */
export function recommend(
  w: Workspace,
  opts: { now?: number; history?: RecHistory; limit?: number } = {},
) {
  const now = opts.now ?? Date.now();
  const history = opts.history ?? {};
  const limit = opts.limit ?? LIMIT;
  const trace: Trace[] = candidates(w, now, history)
    .map((c) => ({ candidate: c, score: score(c), gate: gate(w, c, history, now) }))
    // V5: user intent that is due (a rhythm reached, an intention with its moment) is eligible on that
    // basis; the score only orders it.
    .map((t) =>
      t.gate || t.score >= MIN_SCORE || t.candidate.intent
        ? t
        : { ...t, gate: 'below-threshold' as const },
    )
    .sort((a, b) => b.score - a.score || a.candidate.key.localeCompare(b.candidate.key));
  // V7: one chat gets one ask at a time. A chat with an unsent follow-up shows that, not
  // "how did it go?" as well; the reflection is offered inside the chat once the message is sent.
  const chatOf = (c: Candidate) => c.key.split(':')[1];
  const followUps = new Set(
    trace
      .filter((t) => !t.gate && t.candidate.kind === 'follow_up')
      .map((t) => chatOf(t.candidate)),
  );
  for (const t of trace)
    if (!t.gate && t.candidate.kind === 'reflect' && followUps.has(chatOf(t.candidate)))
      t.gate = 'same-chat';
  // A promise from a chat whose follow-up isn't sent already leads to that follow-up; one item.
  const promiseChats = new Set(
    trace
      .filter((t) => !t.gate && t.candidate.kind === 'commitment')
      .flatMap((t) => t.candidate.evidence.filter((e) => e.source === 'action'))
      .map((e) => w.action_items.find((a) => a.id === e.id)?.chat_id)
      .filter((id): id is string => !!id && !w.chats.find((c) => c.id === id)?.follow_up_sent),
  );
  for (const t of trace)
    if (!t.gate && t.candidate.kind === 'follow_up' && promiseChats.has(chatOf(t.candidate)))
      t.gate = 'same-chat';
  // One screen mentions a promise once. When two eligible items rest on the same promise (a
  // reconnect citing it, and the promise itself), keep the one with more evidence behind it.
  const actionsOf = (c: Candidate) =>
    c.evidence.filter((e) => e.source === 'action').map((e) => e.id);
  for (const t of trace) {
    if (t.gate) continue;
    const mine = actionsOf(t.candidate);
    const richer = trace.find(
      (o) =>
        o !== t &&
        !o.gate &&
        actionsOf(o.candidate).some((a) => mine.includes(a)) &&
        (o.candidate.evidence.length > t.candidate.evidence.length ||
          (o.candidate.evidence.length === t.candidate.evidence.length && o.score > t.score)),
    );
    if (richer) t.gate = 'same-thread';
  }
  // V4 (G9, G13): one recommendation for promises. The primary is the one that most needs doing
  // now: overdue, then due today, then due soon. Past that, score decides, so goal fit still orders
  // undated or later promises. "Still relevant?" and "Already done?" come last. The rest stay
  // discoverable as "N more open", each with its own evidence. Exact duplicates count once.
  const RANK: Record<Urgency, number> = { overdue: 0, today: 1, soon: 2, later: 3, none: 3 };
  const promiseRank = (c: Candidate) =>
    c.staleCheck || c.title === 'Already done?' ? 4 : RANK[c.urgency ?? 'none'];
  const open = trace
    .filter((t) => !t.gate && t.candidate.kind === 'commitment')
    .sort(
      (a, b) =>
        promiseRank(a.candidate) - promiseRank(b.candidate) ||
        (promiseRank(a.candidate) < 3
          ? (a.candidate.deadline ?? Infinity) - (b.candidate.deadline ?? Infinity)
          : 0) ||
        b.score - a.score ||
        a.candidate.key.localeCompare(b.candidate.key),
    );
  const same = (a: Candidate, b: Candidate) =>
    a.evidence[0]?.quote.trim().toLowerCase() === b.evidence[0]?.quote.trim().toLowerCase() &&
    a.people.join() === b.people.join();
  const primary = open[0];
  const more: GroupedItem[] = [];
  for (const t of open.slice(1)) {
    if (
      open.some(
        (o) => o !== t && open.indexOf(o) < open.indexOf(t) && same(o.candidate, t.candidate),
      )
    ) {
      t.gate = 'same-thread';
      continue;
    }
    t.gate = 'grouped';
    more.push({
      key: t.candidate.key,
      text: t.candidate.evidence[0]?.quote ?? t.candidate.title,
      person: t.candidate.people[0] ?? '',
      due: dueShort(
        t.candidate.urgency ?? 'none',
        t.candidate.deadline ?? null,
        now,
        w.profile.timezone,
      ),
      urgency: t.candidate.urgency ?? 'none',
      evidence: t.candidate.evidence,
    });
  }
  // V4 (G14): what deserves attention first. Tier 1 (due today or past, a chat within a day), then
  // tier 2 (due within two days, a chat within two days, a capture still fresh), each by nearest
  // deadline; then everything else by score. Goal fit orders items of the same urgency; it never
  // pushes a near-term obligation behind something that can wait.
  const tierOf = (c: Candidate) => c.tier ?? 3;
  const attention = (a: Trace, b: Trace) =>
    tierOf(a.candidate) - tierOf(b.candidate) ||
    (tierOf(a.candidate) < 3
      ? (a.candidate.deadline ?? Infinity) - (b.candidate.deadline ?? Infinity)
      : 0) ||
    b.score - a.score ||
    a.candidate.key.localeCompare(b.candidate.key);
  const ordered = [...trace].sort(attention);
  const shown: Recommendation[] = [];
  const kinds = new Set<RecKind>();
  const preps: number[] = [];
  for (const t of ordered) {
    if (t.gate) continue;
    // G2: one per kind, except a second prep when two different chats are both imminent.
    const days = t.candidate.kind === 'prep' ? chatDays(t.candidate, now) : null;
    const secondPrep =
      t.candidate.kind === 'prep' &&
      preps.length === 1 &&
      days !== null &&
      days <= PREP_PAIR_DAYS &&
      preps[0] <= PREP_PAIR_DAYS;
    if (kinds.has(t.candidate.kind) && !secondPrep) {
      t.gate = 'same-kind';
      continue;
    }

    if (shown.length >= limit) {
      t.gate = 'over-limit';
      continue;
    }
    kinds.add(t.candidate.kind);
    if (days !== null) preps.push(days);
    shown.push({
      ...t.candidate,
      score: t.score,
      ...(t === primary && more.length ? { more } : {}),
      ...(t.candidate.group?.length ? { more: t.candidate.group } : {}),
    });
  }
  // A grouped promise is only "grouped" if its primary is on screen; otherwise it was simply
  // not reached, like any other item past the cap.
  if (primary && !shown.some((r) => r.key === primary.candidate.key))
    trace.forEach((t) => t.gate === 'grouped' && (t.gate = 'over-limit'));
  // G2: two different chats in the next 48 hours are both near-term tasks. If the second one lost
  // its place to something that is not time-bound, it takes the lowest such slot. The cap stays 3.
  const imminent = (c: Candidate) => {
    const d = c.kind === 'prep' ? chatDays(c, now) : null;
    return d !== null && d <= PREP_PAIR_DAYS;
  };
  const shownPreps = shown.filter((r) => imminent(r));
  const waiting = trace.find(
    (t) =>
      t.gate === 'over-limit' &&
      imminent(t.candidate) &&
      !shown.some((r) => r.key === t.candidate.key),
  );
  if (shownPreps.length === 1 && waiting) {
    const timeBound = (r: Recommendation) => r.kind === 'prep' || r.kind === 'capture';
    const out = [...shown].reverse().find((r) => !timeBound(r));
    if (out) {
      shown.splice(shown.indexOf(out), 1, { ...waiting.candidate, score: waiting.score });
      waiting.gate = null;
      const t = trace.find((x) => x.candidate.key === out.key)!;
      t.gate = 'displaced';
    }
  }
  const order = (r: Recommendation) => ordered.findIndex((t) => t.candidate.key === r.key);
  shown.sort((a, b) => order(a) - order(b));
  // V7: the one queue. Everything real and open, in the same attention order Home uses. Home
  // shows its top items (the cap and one-per-kind are presentation); People, a person's page and
  // the map read the rest from here, so every surface agrees on what's next and in what order.
  const home = new Set(shown.map((r) => r.key));
  const queue: QueueItem[] = ordered
    .filter((t) => t.gate === null || PRESENTATION_GATES.includes(t.gate))
    .map((t) => ({
      ...t.candidate,
      score: t.score,
      personIds: personIdsOf(w, t.candidate),
      onHome: home.has(t.candidate.key),
    }));
  return { shown, trace, queue };
}

/**
 * Gates that only decide what fits on Home (the cap, one per kind, the score line, items ignored
 * three times there). An item held by one of these is still real and open, so it stays in the
 * queue. Every other gate (dismissed, done, already acted on, ungrounded, a duplicate of another
 * item) removes it everywhere.
 */
const PRESENTATION_GATES: Gate[] = [
  'below-threshold',
  'over-limit',
  'same-kind',
  'displaced',
  'grouped',
  'repeated',
];
export type QueueItem = Recommendation & {
  /** Who it's about, by id, from its evidence. */
  personIds: string[];
  /** Shown on Home right now. */
  onHome: boolean;
};
/** The people a candidate is about, from the records it rests on. */
function personIdsOf(w: Workspace, c: Candidate): string[] {
  const ids = new Set<string>();
  for (const e of c.evidence) {
    if (e.source === 'person') ids.add(e.id);
    if (e.source === 'chat') {
      const pid = w.chats.find((x) => x.id === e.id)?.person_id;
      if (pid) ids.add(pid);
    }
    if (e.source === 'action') {
      const pid = w.action_items.find((x) => x.id === e.id)?.person_id;
      if (pid) ids.add(pid);
    }
    if (e.source === 'moment')
      (w.moments || []).find((x) => x.id === e.id)?.person_ids.forEach((p) => ids.add(p));
  }
  if (!ids.size)
    for (const n of c.people) {
      const p = w.people.find((x) => x.name === n);
      if (p) ids.add(p.id);
    }
  return [...ids];
}
/** The queue on its own, for surfaces other than Home. */
export const nextActions = (w: Workspace, opts: { now?: number; history?: RecHistory } = {}) =>
  recommend(w, opts).queue;

/* ---------- 5. user response ---------- */
export type RecEvent = 'shown' | 'opened' | 'acted' | 'dismissed' | 'snoozed' | 'feedback';
/** Folds one event into the history the ranker reads next time. */
export function recordEvent(
  h: RecHistory,
  key: string,
  event: RecEvent,
  at = new Date().toISOString(),
  feedback?: string,
): RecHistory {
  const cur = h[key] || { shown: 0 };
  const next = { ...cur };
  if (event === 'shown') {
    next.shown = cur.shown + 1;
    next.lastShown = at;
  }
  if (event === 'opened') next.opened = at;
  if (event === 'acted') next.acted = at;
  if (event === 'feedback' && feedback) next.feedback = feedback;
  return { ...h, [key]: next };
}
