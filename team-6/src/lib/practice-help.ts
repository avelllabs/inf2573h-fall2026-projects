import { completedSessions, scenarioById, type Scenario } from './practice';
import type { PracticeTurn, Workspace } from './types';

/*
 * Hints for someone who is stuck, revealed one at a time and only when asked:
 *   1. cue     what the moment is asking, in one short line
 *   2. prompt  ONE question drawn from the learner's own records, with what it was based on.
 *              Records are distilled into a prompt, never shown as a raw list.
 *   3. shape   one simple way to put it together, in a single line
 *   4. frame   a fill-in-the-blanks outline, only on explicit request. Never a finished answer.
 * If nothing grounded exists, `prompt` is null rather than inventing a background.
 */

export type Hint = {
  cue: string;
  prompt: { text: string; basis: string } | null;
  shape: string;
  frame: string;
};

const firstYou = (turns: PracticeTurn[]) => turns.find((t) => t.role === 'you')?.text || '';
const clipWords = (t: string, n: number) => {
  const w = t.trim().split(/\s+/);
  return w.length <= n ? t.trim() : `${w.slice(0, n).join(' ')}…`;
};
const lowerFirst = (t: string) =>
  `${t.charAt(0).toLowerCase()}${t.slice(1)}`.replace(/[.?!]+$/, '');
const date = (iso: string) =>
  new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(
    new Date(iso),
  );

const SHAPE: Record<Scenario['stage'], string> = {
  before: 'Who you are → why them → one small ask',
  opening: 'Where you are now → one real detail → a question back',
  during: 'Echo what they said → ask how or why',
  after: 'One specific thanks → what you’ll do with it',
};
const FRAME: Record<Scenario['stage'], string> = {
  before: '“Hi ___, I’m ___. I’m reaching out because ___. Would you be open to ___?”',
  opening: '“I’ve been ___, and now I’m ___. I’d love to hear ___?”',
  during: '“You mentioned ___. How did you ___?”',
  after: '“Thank you for ___. It’s helped me ___.”',
};

export function hintFor(
  w: Workspace,
  scenario: Scenario,
  turns: PracticeTurn[],
  focus: string | null,
  chatId?: string | null,
): Hint {
  const partner = scenario.partner;
  const lastTheirs = [...turns].reverse().find((t) => t.role === 'coach')?.text || '';
  const cue = {
    before: `${partner} doesn’t know you yet. A line about who you are is enough to begin.`,
    opening: `${partner} wants to know where you’re coming from. A short, true answer is enough.`,
    during: `You don’t need a new topic. Something ${partner} just said is a good place to go.`,
    after: `Start with the moment you’re actually grateful for.`,
  }[scenario.stage];

  let prompt: Hint['prompt'] = null;
  const chat = chatId ? w.chats.find((c) => c.id === chatId) : null;
  const done = completedSessions(w);
  const earlier =
    done.find((s) => s.scenario_id === scenario.id) ||
    done.find(
      (s) => scenarioById(s.scenario_id)?.stage === 'opening' || s.scenario_id.startsWith('chat:'),
    );
  const said = earlier ? firstYou(earlier.turns) : '';
  const move = said.match(
    /\bfrom ([a-z][a-z\s]{2,30}?) (?:into|to) ([a-z][a-z\s]{2,30}?)(?:[,.]| and| so|$)/i,
  );
  const role = (w.profile.professional || []).find(
    (p) => p.field === 'position' || p.field === 'headline',
  );

  if (scenario.stage === 'during' && lastTheirs) {
    // Mid-conversation, the best material is what they just said.
    const first = lastTheirs.split(/(?<=[.!?])\s+/).find((s) => !/\?$/.test(s)) || lastTheirs;
    prompt = {
      text: `${partner} said “${clipWords(first.replace(/[.!]$/, ''), 10)}”. What would you genuinely like to know about that?`,
      basis: `From what ${partner} just said`,
    };
  } else if (chat?.goal) {
    prompt = {
      text: `You planned to ${lowerFirst(chat.goal)}. Could that be your way in?`,
      basis: 'From your plan for this chat',
    };
  } else if (move) {
    prompt = {
      text: `Your move from ${move[1].trim()} into ${move[2].trim()} is a natural place to start. What’s one detail about it only you would know?`,
      basis: `From what you said in practice, ${date(earlier!.completed_at || earlier!.created_at)}`,
    };
  } else if (role) {
    prompt = {
      text: `What’s one thing from your time as ${lowerFirst(role.value)} that connects to this?`,
      basis: role.source.startsWith('linkedin')
        ? 'From the LinkedIn details you imported'
        : 'From your background',
    };
  } else if (w.profile.background) {
    const [first, rest] = w.profile.background.split('·').map((s) => s.trim());
    const toward = (rest || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 2)
      .join(' and ');
    prompt = {
      text: `You’re ${lowerFirst(first)}${toward ? ` toward ${toward}` : ''}. What made you want to?`,
      basis: 'From your profile',
    };
  } else if (focus) {
    prompt = { text: `What would “${focus}” sound like here?`, basis: 'What you’re trying' };
  }

  return { cue, prompt, shape: SHAPE[scenario.stage], frame: FRAME[scenario.stage] };
}
