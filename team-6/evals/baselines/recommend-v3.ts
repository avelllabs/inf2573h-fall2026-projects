/* FROZEN: recommendation policy V3 exactly as committed in d9eb330 / 07ce537, kept so V3 → V4
   comparisons and the V2 → V3 report stay reproducible. Do not edit. */
import { DAY, firstName } from '../../src/lib/utils';
import { introIdeas, lastTogether, latestFocus, reflections } from '../../src/lib/circle';
import { latestPractice } from '../../src/lib/practice';
import { SKILLS, recommendSkills } from '../../src/lib/learning';
import { isDismissed } from '../../src/lib/insights';
import type { Workspace } from '../../src/lib/types';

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
export const POLICY_VERSION = 'v3';

export type RecKind =
  | 'prep'
  | 'capture'
  | 'reflect'
  | 'commitment'
  | 'follow_up'
  | 'practice'
  | 'intro'
  | 'reconnect'
  | 'skill';
export const REC_LABEL: Record<RecKind, string> = {
  prep: 'Coming up',
  capture: 'Did it happen?',
  reflect: 'Reflect',
  commitment: 'You said you would',
  follow_up: 'Follow up',
  practice: 'Practise',
  intro: 'A connection worth making',
  reconnect: 'Been a while',
  skill: 'Worth a look',
};

/** A pointer to the exact record and field a recommendation rests on. */
export type Evidence = {
  source: 'chat' | 'action' | 'person' | 'practice' | 'reflection' | 'profile';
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
};
export type Recommendation = Candidate & { score: number };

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
/** A second prep may appear only when both chats are within this many days (G2). */
export const PREP_PAIR_DAYS = 2;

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
  | 'same-thread';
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
      return !!a && e.field === 'text' && has(a.text);
    }
    case 'person': {
      const p = w.people.find((x) => x.id === e.id);
      if (!p) return false;
      if (e.field === 'rhythm_days')
        return p.rhythm_days != null && String(p.rhythm_days) === e.quote;
      if (e.field === 'last_together') return lastTogether(p.id, w) === e.quote;
      return has((p as Record<string, unknown>)[e.field]);
    }
    case 'practice': {
      const s = (w.practice_sessions || []).find((x) => x.id === e.id);
      return !!s && e.field === 'improve' && !!s.feedback?.improve.some((t) => t.includes(e.quote));
    }
    case 'reflection': {
      const r = reflections(w).find((x) => x.date === e.id);
      return !!r && e.field === 'try_next' && r.r.try_next.some((t) => t.includes(e.quote));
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
    const when = days < 1 ? 'today' : days < 2 ? 'tomorrow' : `on ${fmt(c.scheduled_at!, tz)}`;
    const b = base(key);
    out.push({
      key,
      kind: 'prep',
      title: `Your chat with ${firstName(p.name)} is ${when}`,
      body: `Goal: ${firstSentence(c.goal)}`,
      why: `You planned this chat to “${firstSentence(c.goal)}”.${focusHit ? ` It touches ${focus.skills.map((s) => s.title.toLowerCase()).join(' and ')}, which you chose to work on.` : ''}`,
      whyNow: `It is ${when}.`,
      action: { label: 'Rehearse it', href: `/app/chats/${c.id}?tab=practice` },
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
      action: { label: 'Capture notes', href: `/app/chats/${c.id}?tab=debrief` },
      people: [p.name],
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
              why: `You wrote “${a.text}” after talking with ${who}.`,
              whyNow: nextChat
                ? `You see ${who} again ${nextChat.days < 2 ? 'soon' : 'this week'}.`
                : sinceText,
              action: { label: 'Open notes', href: `/app/chats/${c.id}?tab=debrief` },
            };
    const context = about(a.text, c.goal, personContext(p));
    out.push({
      key,
      kind: 'commitment',
      ...copy,
      people: [p.name],
      evidence: [{ source: 'action', id: a.id, field: 'text', quote: a.text }],
      factors: {
        goalFit: overlap(context, goals),
        evidence: 1,
        focus: overlap(context, focus.terms),
        commitment: stale ? 0.6 : weight,
        timeliness: stale ? 0.5 : nextChat ? 1 : clamp(a.due_hint ? 0.8 : 0.7 - age / 45),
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
        action: { label: 'Reflect', href: `/app/chats/${c.id}?tab=reflect` },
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
        action: { label: 'Review draft', href: `/app/chats/${c.id}?tab=follow-up` },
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
        label: 'Practise again',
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
  } else {
    const f = latestFocus(w);
    if (f?.items[0]) {
      const key = `practice:reflection:${f.date}`;
      const age = (now - new Date(f.date).getTime()) / DAY;
      const b = base(key);
      out.push({
        key,
        kind: 'practice',
        title: `You wanted to ${toYou(f.items[0].charAt(0).toLowerCase() + f.items[0].slice(1))}`,
        body: 'Try it in a short practice round before your next chat.',
        why: `In your last reflection you chose “${f.items[0]}” to try next time.`,
        whyNow: soon
          ? 'You have a chat in the next few days.'
          : `From your reflection ${Math.round(age)} days ago.`,
        action: { label: 'Practise it', href: '/app/learn?practice=thoughtful-questions' },
        people: [],
        evidence: [{ source: 'reflection', id: f.date, field: 'try_next', quote: f.items[0] }],
        factors: {
          goalFit: overlap(f.items[0], goals),
          evidence: 0.8,
          focus: overlap(f.items[0], focus.terms),
          commitment: 0.3,
          timeliness: soon ? 0.9 : clamp(0.4 - age / 30),
          novelty: b.novelty,
        },
        penalties: { repetition: b.repetition, weakEvidence: 0, effort: 0.5, lowConfidence: 0 },
      });
    }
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
    if (over <= 0 || upcoming.some((x) => x.c.person_id === p.id)) continue;
    const loop = w.action_items.find((a) => a.person_id === p.id && !a.done);
    const key = `reconnect:${p.id}`;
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
      whyNow: `${over} days past the rhythm you set.`,
      action: { label: 'Draft a check-in', href: `/app/people/${p.id}?compose=check_in` },
      people: [p.name],
      evidence,
      // The rhythm is the user's own reminder request, so it counts as a commitment they made.
      factors: {
        goalFit: 0.2,
        evidence: loop ? 0.9 : 0.8,
        focus: 0,
        commitment: loop ? 0.8 : 0.5,
        timeliness: clamp(over / 30),
        novelty: b.novelty,
      },
      penalties: { repetition: b.repetition, weakEvidence: 0, effort: 0.5, lowConfidence: 0 },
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
  if (isDismissed(w, c.key, now)) return 'dismissed';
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
    .map((t) => (t.gate || t.score >= MIN_SCORE ? t : { ...t, gate: 'below-threshold' as const }))
    .sort((a, b) => b.score - a.score || a.candidate.key.localeCompare(b.candidate.key));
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
  const shown: Recommendation[] = [];
  const kinds = new Set<RecKind>();
  const preps: number[] = [];
  for (const t of trace) {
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
    shown.push({ ...t.candidate, score: t.score });
  }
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
  shown.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  return { shown, trace };
}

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
