/*
 * Prepare: the plan for one conversation, as something you use, not a report you read.
 * Pure helpers: the time plan, where a draft line came from, and alternative questions.
 */
import type { Prep, PrepOrigin } from './types';

/** The conversation in three parts, sized to the time you have. */
export function timePlan(duration: number, questions: number) {
  const open = Math.max(2, Math.round(duration * 0.1));
  const close = Math.max(3, Math.round(duration * 0.15));
  const ask = Math.max(1, duration - open - close);
  return {
    open,
    ask,
    close,
    perQuestion: Math.max(1, Math.floor(ask / Math.max(1, questions))),
    /** How many questions fit at about five minutes each. */
    room: Math.max(1, Math.floor(ask / 5)),
    marks: [0, open, open + ask, duration],
  };
}

export const allAI = (p: Prep): PrepOrigin => ({
  opener: 'ai',
  close: 'ai',
  questions: p.questions.map(() => 'ai'),
});
/** The stored origin, padded or trimmed to the plan as it is now. */
export function originOf(p: Prep, o?: PrepOrigin | null): PrepOrigin {
  if (!o) return allAI(p);
  return {
    opener: o.opener,
    close: o.close,
    questions: p.questions.map((_, i) => o.questions[i] || 'ai'),
  };
}

/** "Ask Jordan how PMs pick problems" -> "how PMs pick problems". */
export function topicOf(goal: string, name = '') {
  const first = name.split(' ')[0];
  let t = goal.trim().replace(/[.!?]+$/, '');
  t = t.replace(/^(i want to|i'd like to|i’d like to|to)\s+/i, '');
  t = t.replace(/^(ask|learn from|hear from|talk to)\s+/i, '');
  if (first) t = t.replace(new RegExp(`^${first}\\s+(about\\s+)?`, 'i'), '');
  t = t.replace(/^(understand|learn|find out|explore|hear)\s+/i, '');
  t = t.replace(/^about\s+/i, '');
  return t.charAt(0).toLowerCase() + t.slice(1);
}

/**
 * Other ways into the same goal. The sample AI picks the first one you don't already have;
 * a live model writes its own, grounded in the same goal and role.
 */
export function angles(goal: string, name: string, role = '') {
  const topic = topicOf(goal, name) || 'your work';
  const as = role ? ` as a ${role.toLowerCase()}` : '';
  return [
    {
      text: `Could you walk me through a recent example of ${topic}?`,
      why: 'A real story tells you more than general advice.',
    },
    {
      text: `What do people early in their career usually get wrong about ${topic}?`,
      why: 'Shows you the common traps before you hit them.',
    },
    {
      text: 'If you were in my position today, what would you do first?',
      why: 'Turns their experience into one next step.',
    },
    {
      text: `What changed your mind about ${topic} over the years?`,
      why: 'Invites a story instead of a lecture.',
    },
    {
      text: `What does great work look like to you${as}?`,
      why: 'Learn the bar you’re aiming for, in their words.',
    },
    {
      text: 'Is there someone else you think I should talk to about this?',
      why: 'Opens the door to your next conversation.',
    },
  ];
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
export function nextAngle(
  goal: string,
  name: string,
  role: string,
  have: string[],
  skip: string[] = [],
) {
  const taken = new Set([...have, ...skip].map(norm));
  return angles(goal, name, role).find((a) => !taken.has(norm(a.text))) || null;
}

/** "In 2 days", "Today, 3:00 PM", "5 days ago". */
export function whenLabel(iso: string | null, now = Date.now(), timeZone?: string) {
  if (!iso) return { label: 'No date yet', past: false, soon: false };
  const t = new Date(iso).getTime();
  const dayMs = 86400000;
  const day = (x: number) => Math.floor((x - new Date(x).getTimezoneOffset() * 60000) / dayMs);
  const diff = day(t) - day(now);
  const time = new Intl.DateTimeFormat('en', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
  }).format(new Date(iso));
  if (t < now - 2 * 3600000)
    return {
      label: diff === 0 ? 'Earlier today' : diff === -1 ? 'Yesterday' : `${-diff} days ago`,
      past: true,
      soon: false,
    };
  if (diff <= 0) return { label: `Today, ${time}`, past: false, soon: true };
  if (diff === 1) return { label: `Tomorrow, ${time}`, past: false, soon: true };
  return { label: `In ${diff} days`, past: false, soon: false };
}
