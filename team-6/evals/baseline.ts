/* The comparison baseline: what a careful generic career tool would suggest knowing only the user's
   career stage and broad goals. It is meant to be reasonable, not a straw man: every item is sound
   early-career advice. It does not read people, conversations, commitments, practice, or past
   responses, and like most generic tools it always has three things to say. */
import type { Workspace } from '../src/lib/types';

export type Shown = { title: string; body: string; reason: string };
type Advice = { title: string; body: string; for: string[] };

const LIBRARY: Advice[] = [
  {
    title: 'Prepare three questions before your next conversation',
    body: 'Specific questions get specific answers. Write them down beforehand.',
    for: ['*'],
  },
  {
    title: 'Send a thank-you note within a day of any chat',
    body: 'Mention one thing you learned and one thing you will try.',
    for: ['*'],
  },
  {
    title: 'Reach out to one alum in the field you are targeting',
    body: 'A short, specific message asking for 20 minutes works best.',
    for: ['Student', 'New grad', 'Land a role', 'Find mentors'],
  },
  {
    title: 'Practise a 30-second introduction',
    body: 'Who you are, what you are exploring, and what you would like to learn.',
    for: ['Student', 'New grad', 'Switching fields', 'Switch careers'],
  },
  {
    title: 'Tighten one portfolio or resume project',
    body: 'Lead with the problem and your decision, then the result.',
    for: ['Land a role', 'Switch careers', 'Switching fields'],
  },
  {
    title: 'Ask a mentor for feedback on one specific thing',
    body: 'Narrow asks are easier to say yes to than “any advice?”.',
    for: ['Find mentors', 'Grow in my field', 'Early career'],
  },
  {
    title: 'Go to one industry event this month',
    body: 'Set a goal to have two real conversations, not to collect cards.',
    for: ['Student', 'New grad', 'Build community', 'Find collaborators'],
  },
  {
    title: 'Review your notes from recent conversations',
    body: 'Look for advice you heard more than once.',
    for: ['Grow in my field', 'Early career', 'Switching fields'],
  },
  {
    title: 'Follow up with someone you met recently',
    body: 'A short update on what you did with their advice keeps the thread going.',
    for: ['*'],
  },
  {
    title: 'Book an informational interview',
    body: 'Ask about the work, not for a job.',
    for: ['Land a role', 'Switch careers', 'Student', 'New grad'],
  },
  {
    title: 'Learn one skill that shows up in job posts you like',
    body: 'Pick the one that appears most often across three postings.',
    for: ['Land a role', 'Grow in my field', 'Switch careers'],
  },
  {
    title: 'Write down what you want from the next 3 months',
    body: 'One sentence is enough. It makes every conversation easier to steer.',
    for: ['*'],
  },
];

export function baseline(w: Workspace, limit = 3): Shown[] {
  const stage = w.profile.prefs?.stage || '';
  const goals = w.profile.prefs?.goals || [];
  const tags = new Set([stage, ...goals]);
  const match = (a: Advice) => a.for.filter((t) => tags.has(t)).length;
  const reason = (a: Advice) => {
    const hit = a.for.filter((t) => tags.has(t));
    return hit.length
      ? `Often useful for people who chose “${hit.join('” and “')}”.`
      : 'Good practice for anyone building professional relationships.';
  };
  return LIBRARY.map((a, i) => ({ a, i, m: match(a) }))
    .sort((x, y) => y.m - x.m || x.i - y.i)
    .slice(0, limit)
    .map(({ a }) => ({ title: a.title, body: a.body, reason: reason(a) }));
}
