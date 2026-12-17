/*
 * Plan a chat: the inputs that become the Prepare plan. Pure helpers, no AI.
 * Every input maps to a part of the plan, so the page can show what each one is for:
 *   person   -> "Why {name}", "Pick up the thread", promises to keep before you meet
 *   kind     -> goal ideas, a sensible length
 *   goal     -> the questions
 *   time     -> the Open / Ask / Close split
 *   nerves   -> the opener's tone, "On your mind"
 *   date     -> the countdown and reminders
 */
import type { ActionItem, ChatKind, Workspace } from './types';

export const DEFAULT_MINUTES: Record<ChatKind, number> = {
  coffee: 30,
  mentorship: 45,
  networking: 15,
  informational: 30,
  check_in: 20,
  other: 30,
};

export const KIND_HINT: Record<ChatKind, string> = {
  coffee: 'Get to know them and their path',
  mentorship: 'Advice on your work or direction',
  networking: 'A short first hello',
  informational: 'Learn about a role or field',
  check_in: 'Pick up where you left off',
  other: 'Anything else',
};

/** What your records already say about this person. Only your own records; nothing looked up. */
export function personContext(w: Workspace, personId: string) {
  const chats = w.chats
    .filter((c) => c.person_id === personId && c.status === 'debriefed')
    .sort((a, b) => (b.scheduled_at || b.created_at).localeCompare(a.scheduled_at || a.created_at));
  const open = (owner: 'me' | 'them') =>
    w.action_items.filter((a) => a.person_id === personId && a.owner === owner && !a.done);
  const memory = w.person_memory.find((m) => m.person_id === personId);
  const last = chats[0];
  return {
    chats: chats.length,
    last: last
      ? {
          at: last.scheduled_at || last.created_at,
          note:
            last.debrief_json?.relationship_note || last.debrief_json?.summary.split('. ')[0] || '',
        }
      : null,
    owed: open('me') as ActionItem[],
    offers: open('them') as ActionItem[],
    memory: memory?.summary || '',
  };
}

/** Lowercase the first letter, but leave acronyms alone: "UX researcher" stays as is. */
const lowerFirst = (s: string) =>
  /^[A-Z]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1);
const clean = (s: string) => s.trim().replace(/[.!?]+$/, '');
/** "I will share my portfolio draft" -> "share my portfolio draft". */
const promiseBody = (t: string) =>
  lowerFirst(
    clean(t)
      .replace(/^(i will|i[’']ll|i need to|i should)\s+/i, '')
      .replace(/\s+(next week|this week|tomorrow|today|soon|by \w+day|on \w+day)$/i, ''),
  );
/** Profile goals can be a list ("Switch careers, Find mentors"); use the first, as a verb phrase. */
const careerOf = (g?: string) => {
  const first = clean((g || '').split(/[,;\n]/)[0] || '');
  return first.split(/\s+/).length >= 2 ? lowerFirst(first) : '';
};
/** "an engineer", "a UX researcher", "an MBA student": acronyms go by how the letter sounds. */
const article = (w: string) =>
  /^[A-Z]{2}/.test(w) ? (/^[AEFHILMNORSX]/.test(w) ? 'an' : 'a') : /^[aeiou]/i.test(w) ? 'an' : 'a';

/**
 * Starting points for the goal. Specific to the kind of conversation, the person, and what
 * you're working towards. Phrased so they read right with or without a name.
 */
export function goalIdeas(
  kind: ChatKind,
  ctx: { name?: string; role?: string; careerGoal?: string; owed?: string; offer?: string },
) {
  const first = (ctx.name || '').split(' ')[0];
  const their = first ? `${first}’s` : 'their';
  const role = ctx.role ? lowerFirst(ctx.role) : '';
  const career = careerOf(ctx.careerGoal);
  const out: string[] = [];
  if (ctx.owed) {
    const body = promiseBody(ctx.owed);
    out.push(
      /^(share|send|show|bring)\b/i.test(body)
        ? `${body.charAt(0).toUpperCase()}${body.slice(1)} and get ${their} take`
        : `Follow through on my promise to ${body}`,
    );
  }
  if (ctx.offer && first)
    out.push(
      `Take ${first} up on ${their} offer: ${lowerFirst(clean(ctx.offer).replace(new RegExp(`^${first}\\s+(offered to|will)\\s+`, 'i'), ''))}`,
    );
  const byKind: Record<ChatKind, string[]> = {
    coffee: [
      role
        ? `Learn how ${first || 'they'} became ${article(role)} ${role}`
        : first
          ? `Ask ${first}: “How did you get to where you are now?”`
          : 'Learn how they got where they are',
      career
        ? `Get one piece of advice on how to ${career}`
        : 'Get one piece of advice on my next step',
      first
        ? `Ask ${first}: “What do you wish you’d known when you started?”`
        : 'Find out what they wish they’d known when starting out',
    ],
    mentorship: [
      `Get honest feedback on my portfolio or recent work`,
      career
        ? `Decide what to focus on in the next three months to ${career}`
        : 'Decide what to focus on over the next three months',
      `Hear how ${first || 'they'} handled a challenge I’m facing now`,
    ],
    networking: [
      first
        ? `Explain what I’m looking for clearly enough that ${first} remembers it`
        : 'Explain what I’m looking for clearly enough that they remember it',
      `Find out who ${first || 'they'} think${first ? 's' : ''} I should meet next`,
      'Leave with one way to stay in touch',
    ],
    informational: [
      role
        ? `Understand what a typical week looks like as ${article(role)} ${role}`
        : first
          ? `Understand what a typical week looks like in ${their} role`
          : 'Understand what a typical week looks like in their role',
      'Learn what hiring managers look for in someone making this switch',
      'Find out which skills matter most and which I can skip for now',
    ],
    check_in: [
      `Share what happened since we last spoke and hear what’s new for ${first || 'them'}`,
      'Offer one concrete thing I can help with',
      'Share a recent win and ask what to do next',
    ],
    other: [
      'Agree on one clear next step before we finish',
      'Share where I am and ask one specific question',
      'Leave with one idea I can act on this week',
    ],
  };
  for (const g of byKind[kind]) if (!out.includes(g)) out.push(g);
  return out.slice(0, 5);
}

/** A goal Grid can plan around names one thing to leave with. Vague goals get one gentle tip. */
export function goalCheck(goal: string) {
  const g = goal.trim();
  const words = g ? g.split(/\s+/).length : 0;
  if (!g) return { state: 'empty' as const, tip: '' };
  if (words < 4 || /^(network(ing)?|chat|catch up|coffee|meet|connect|talk)\.?$/i.test(g))
    return {
      state: 'vague' as const,
      tip: 'Add what you want to leave with, like advice on X or how they did Y.',
    };
  return { state: 'ok' as const, tip: '' };
}

/** Someone with this name is already in your people. Checked while you type, not after. */
export function sameName(w: Workspace, name: string) {
  const n = name.trim().toLowerCase();
  if (n.length < 3) return null;
  return w.people.find((p) => p.name.trim().toLowerCase() === n) || null;
}

export const NERVES = [
  'First time talking to someone senior',
  'Not sure what to ask',
  'Worried about making an ask',
  'Explaining my career switch',
];

/** Quick dates, as values for a datetime-local input (local time, no zone). */
export function datePresets(now = new Date()) {
  const at = (days: number, hour: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + days);
    d.setHours(hour, 0, 0, 0);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:00`;
  };
  const later = now.getHours() < 16;
  return [
    ...(later
      ? [{ id: 'today', label: 'Today', value: at(0, Math.max(now.getHours() + 2, 12)) }]
      : []),
    { id: 'tomorrow', label: 'Tomorrow', value: at(1, 10) },
    { id: 'week', label: 'Next week', value: at(7, 10) },
  ];
}
