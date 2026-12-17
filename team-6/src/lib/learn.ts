import { isDismissed } from './insights';
import { scenariosForSkill, skillById } from './learning';
import { completedSessions, scenarioById, SCENARIOS, type Scenario } from './practice';
import { intentionKey, intentions, type Intention } from './recommend';
import type { PracticeSession, Workspace } from './types';

/*
 * The Learn landing page as a model, so what it shows can be tested without a browser.
 *
 *   now       what is worth working on now, and why. Every item comes from something the learner
 *             did or chose: an unfinished session, a conversation they planned, a note they kept,
 *             a skill they picked. Nothing is inferred, and an empty list is a valid answer.
 *   carry     what continues: the last kept session, and a revisit only when the learner said a
 *             session felt rough.
 *   explore   the whole library, by mode, with what the learner has already done.
 *   history   what has been practised and kept over time. Counts, never scores.
 */

export type NowItem =
  | {
      kind: 'resume';
      key: string;
      scenario: Scenario | null;
      session: PracticeSession;
      turns: number;
      href: string;
    }
  | {
      kind: 'upcoming';
      key: string;
      chatId: string;
      personId: string;
      when: string;
      goal: string;
      /** The learner's own notes about this person, kept or written earlier. */
      notes: Intention[];
      href: string;
    }
  | {
      kind: 'note';
      key: string;
      note: Intention;
      /** Where to practise it, only when the note came from a practice session. */
      scenario: Scenario | null;
      href: string | null;
    }
  | {
      kind: 'goal';
      key: string;
      skillId: string;
      title: string;
      scenario: Scenario;
      done: number;
      href: string;
    };

export type Revisit = { session: PracticeSession; scenario: Scenario | null; href: string };

export type LearnModel = {
  /** Has never started a practice session. Shown a different page, not an empty one. */
  newcomer: boolean;
  now: NowItem[];
  last: PracticeSession | null;
  revisit: Revisit | null;
  /** Kept notes and "try next time" still open, newest first. */
  notes: Intention[];
  /** Per scenario: completed count and whether one is unfinished. */
  done: Record<string, { n: number; active: boolean; last: string | null }>;
  history: { month: string; sessions: PracticeSession[] }[];
  areas: { skill: string; n: number }[];
};

const DAY = 86400000;
const youTurns = (s: PracticeSession) => s.turns.filter((t) => t.role === 'you').length;
export const practiceHref = (
  scenarioId: string,
  chatId?: string | null,
  /** An intention key, never the note's words, so notes don't end up in URLs or history. */
  focus?: string | null,
) =>
  `/app/learn?practice=${encodeURIComponent(scenarioId)}${chatId ? `&chat=${chatId}` : ''}${
    focus ? `&focus=${encodeURIComponent(focus)}` : ''
  }`;
export const sessionScenario = (s: PracticeSession) => scenarioById(s.scenario_id) || null;

export function learnModel(w: Workspace, now = Date.now()): LearnModel {
  const sessions = w.practice_sessions || [];
  const completed = completedSessions(w);
  // Unfinished: a session with at least one turn of yours. An opened-and-left room is not "work".
  const active = sessions
    .filter((s) => s.status === 'active' && youTurns(s) > 0)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  const notes = intentions(w)
    .filter((i) => !i.done && !isDismissed(w, intentionKey(i.text), now))
    .sort((a, b) => b.date.localeCompare(a.date));

  const upcoming = w.chats
    .filter(
      (c) =>
        c.status === 'prepped' &&
        c.scheduled_at &&
        new Date(c.scheduled_at).getTime() > now &&
        new Date(c.scheduled_at).getTime() - now < 14 * DAY &&
        w.people.some((p) => p.id === c.person_id),
    )
    .sort((a, b) => a.scheduled_at!.localeCompare(b.scheduled_at!));

  const items: NowItem[] = [];
  for (const s of active)
    items.push({
      kind: 'resume',
      key: `resume:${s.id}`,
      scenario: sessionScenario(s),
      session: s,
      turns: youTurns(s),
      href: practiceHref(s.scenario_id, s.chat_id),
    });
  const attached = new Set<string>();
  for (const c of upcoming) {
    // Only notes tied to this person by the record itself (the chat or practice they came from).
    const mine = notes.filter((n) => n.personIds.includes(c.person_id));
    mine.forEach((n) => attached.add(n.text));
    items.push({
      kind: 'upcoming',
      key: `upcoming:${c.id}`,
      chatId: c.id,
      personId: c.person_id,
      when: c.scheduled_at!,
      goal: c.goal,
      notes: mine,
      href: practiceHref(`chat:${c.person_id}`, c.id),
    });
  }
  for (const n of notes.filter((x) => !attached.has(x.text)).slice(0, 3)) {
    const from =
      n.sourceKind === 'practice' ? sessions.find((s) => s.id === n.sourceId) : undefined;
    const sc = from ? sessionScenario(from) : null;
    items.push({
      kind: 'note',
      key: `note:${intentionKey(n.text)}`,
      note: n,
      scenario: sc,
      href: sc ? practiceHref(sc.id, null, intentionKey(n.text)) : null,
    });
  }
  for (const id of w.profile.learning?.goals || []) {
    const skill = skillById(id);
    const sc = skill && scenariosForSkill(id)[0];
    if (!skill || !sc) continue;
    items.push({
      kind: 'goal',
      key: `goal:${id}`,
      skillId: id,
      title: skill.title,
      scenario: sc,
      done: completed.filter((s) => s.scenario_id === sc.id).length,
      href: practiceHref(sc.id),
    });
  }

  const last = completed[0] || null;
  // A revisit is offered only on the learner's own word: a session they said felt rough.
  const rough = completed.find((s) => s !== last && s.feedback?.self?.feeling === 'rough');
  const revisit = rough
    ? {
        session: rough,
        scenario: sessionScenario(rough),
        href: practiceHref(rough.scenario_id, rough.chat_id),
      }
    : null;

  const done: LearnModel['done'] = {};
  for (const sc of SCENARIOS) {
    const mine = completed.filter((s) => s.scenario_id === sc.id);
    done[sc.id] = {
      n: mine.length,
      active: active.some((s) => s.scenario_id === sc.id && !s.chat_id),
      last: mine[0]?.completed_at || mine[0]?.created_at || null,
    };
  }

  const byMonth = new Map<string, PracticeSession[]>();
  for (const s of completed) {
    const d = new Date(s.completed_at || s.created_at);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    byMonth.set(key, [...(byMonth.get(key) || []), s]);
  }
  const areas = new Map<string, number>();
  for (const s of completed) {
    const skill =
      sessionScenario(s)?.skill ||
      (s.scenario_id.startsWith('chat:') ? 'Rehearsing a real chat' : null);
    if (skill) areas.set(skill, (areas.get(skill) || 0) + 1);
  }

  return {
    newcomer: sessions.length === 0,
    now: items,
    last,
    revisit,
    notes,
    done,
    history: [...byMonth].map(([month, list]) => ({ month, sessions: list })),
    areas: [...areas].map(([skill, n]) => ({ skill, n })).sort((a, b) => b.n - a.n),
  };
}
