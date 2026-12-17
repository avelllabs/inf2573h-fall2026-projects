/*
 * The practice scorer. Rules, not a model: every point can be traced to the learner's own words,
 * and the same conversation always gets the same score.
 *
 * Five criteria, each scored 1–5, then weighted into an overall score out of 100:
 *   professional  Professional language: filler words, slang and hedging per 100 words.
 *   on_topic      Stayed on the conversation: answers that pick up the partner's question, the topic
 *                 the learner opened with, or the scenario, rather than drifting somewhere else.
 *   thorough      Thoroughness: answers long enough to say something, with specifics (numbers,
 *                 examples, reasons, outcomes).
 *   structure     Clear structure: stories that move from situation to action to result.
 *   engaged       Engaged both ways: asks them something, builds on what they said, closes well.
 *
 * Each weak criterion (3 or less) brings one concrete next step the learner can add to their actions.
 */
import type { PracticeTurn } from './types';

export type ScoreId = 'professional' | 'on_topic' | 'thorough' | 'structure' | 'engaged';
export type ScoreCriterion = {
  id: ScoreId;
  label: string;
  /** 1 (not yet) to 5 (strong). */
  score: number;
  /** One sentence on what the words show. */
  why: string;
  /** The learner's own words that best show it, when there is one. */
  quote: string | null;
};
export type PracticeScore = {
  /** 0–100. */
  overall: number;
  band: 'Getting started' | 'Developing' | 'Solid' | 'Strong';
  criteria: ScoreCriterion[];
  /** Concrete next steps for the weakest criteria, weakest first. */
  steps: string[];
  /** Set when the practice was too short for a fair score. */
  note: string | null;
};

export const SCORE_LABEL: Record<ScoreId, string> = {
  professional: 'Professional language',
  on_topic: 'Stayed on the conversation',
  thorough: 'Thoroughness',
  structure: 'Clear structure',
  engaged: 'Engaged both ways',
};
const WEIGHT: Record<ScoreId, number> = {
  professional: 0.2,
  on_topic: 0.25,
  thorough: 0.25,
  structure: 0.15,
  engaged: 0.15,
};
export const SCORE_STEP: Record<ScoreId, string> = {
  professional:
    'Re-record one answer and cut filler words (“um”, “like”, “kind of”). Pause instead of filling the gap.',
  on_topic:
    'Before each answer, repeat their question to yourself and answer it in the first sentence, then add context.',
  thorough:
    'Add one specific to every answer: a number, a named project, or what changed because of your work.',
  structure:
    'Practise one story in three beats: the situation in a sentence, what you did, and the result.',
  engaged: 'Prepare two questions to ask them, and end by thanking them and naming one next step.',
};

const words = (t: string) => t.trim().split(/\s+/).filter(Boolean);
const clip = (t: string, n = 16) => {
  const w = words(t);
  return w.length <= n ? t.trim() : `${w.slice(0, n).join(' ')}…`;
};
const STOP = new Set(
  'about after again also because been being could does doing done from have just know like more much really should some than that their them then there they this those very want what when where which while with would your yours were will into only over such thing things think make sure good great yeah okay well right maybe kind sort going feel lot'.split(
    ' ',
  ),
);
const content = (t: string) =>
  new Set((t.toLowerCase().match(/[a-z’']{4,}/g) || []).filter((w) => !STOP.has(w)));
/** A light stem so "prepare", "preparing" and "preparation" meet. */
const stem = (w: string) => w.replace(/(ations?|ings?|ed|es|s|ly)$/, '').slice(0, 6);
const stems = (t: string) => new Set([...content(t)].map(stem));
const overlaps = (a: Set<string>, b: Set<string>) => [...a].some((x) => b.has(x));

/* Professional language: verbal tics, slang and heavy hedging. Counted per 100 words. */
const FILLER =
  /\b(um+|uh+|erm|hmm+|like(?=,)|you know|i mean|kinda|sorta|kind of like|gonna|wanna|gotta|yeah|yep|nah|stuff|lol|dude|whatever|basically|literally|totally|super)\b/gi;
const HEDGE = /\b(i guess|i don'?t know|i dunno|not sure|i think maybe|probably just)\b/gi;
const PROFANE = /\b(damn|hell|crap|shit|fuck\w*|wtf)\b/i;

/* Thoroughness: specifics that make an answer concrete. */
const SPECIFIC =
  /\b(\d[\d,.%]*|for example|for instance|such as|because|so that|which meant|which led|resulted|led to|increased|reduced|improved|changed|saved|grew|cut|launched|shipped)\b/i;

/* Structure: situation → action → result cues. */
const SITUATION =
  /\b(when i|while i|at my|during (my|the|a)|in my (last|previous|current|capstone|co-?op|internship|role|job|class|course)|last (year|semester|term|summer|month)|we had|there was|the problem was|our team)\b/i;
const ACTION =
  /\b(i (led|built|designed|ran|created|decided|interviewed|wrote|made|organi[sz]ed|analy[sz]ed|tested|proposed|suggested|set up|reached out|planned|presented|redesigned|researched|coded|managed|talked to|worked with))\b/i;
const RESULT =
  /\b(as a result|result(ed)?|which (meant|led)|led to|ended up|so (we|the|they)|changed|improved|increased|reduced|learned|the outcome|in the end|because of that)\b/i;

const QUESTION =
  /\?|\b(i('|’)?d love to (hear|know)|i('|’)?m curious|i was wondering|could you (tell|share)|what (do|did|would) you|how (do|did|would) you)\b/i;
const CLOSE = /\b(thank(s| you)|appreciate|that helps|helpful|i('|’)?ll (send|follow|try|do))\b/i;

const band = (overall: number): PracticeScore['band'] =>
  overall >= 85
    ? 'Strong'
    : overall >= 70
      ? 'Solid'
      : overall >= 50
        ? 'Developing'
        : 'Getting started';

/**
 * Scores the learner's side of a practice conversation. Returns null only when nothing was said;
 * a short practice is scored and flagged with a note.
 */
export function scorePractice(
  turns: PracticeTurn[],
  topic: { title: string; description?: string } = { title: '' },
): PracticeScore | null {
  const mine = turns.map((t, i) => ({ t, i })).filter((x) => x.t.role === 'you');
  const total = mine.reduce((n, x) => n + words(x.t.text).length, 0);
  // Every practice gets a score and next steps, even a short one. A short one says so, because
  // two or three words per answer can't show structure or depth.
  if (!mine.length || total < 3) return null;
  const short = mine.length < 2 || total < 30;
  const prev = (i: number) =>
    [...turns.slice(0, i)].reverse().find((t) => t.role !== 'you')?.text || '';
  const criteria: ScoreCriterion[] = [];

  /* 1. Professional language */
  {
    const all = mine.map((x) => x.t.text).join(' ');
    const fillers = (all.match(FILLER) || []).length;
    const hedges = (all.match(HEDGE) || []).length;
    const rate = ((fillers + hedges * 1.5) / total) * 100;
    const profane = mine.find((x) => PROFANE.test(x.t.text));
    let score = rate <= 1 ? 5 : rate <= 2.5 ? 4 : rate <= 4 ? 3 : rate <= 6 ? 2 : 1;
    if (profane) score = Math.min(score, 2);
    const one = (re: RegExp) => new RegExp(re.source, 'i');
    const worst = mine.find((x) => one(FILLER).test(x.t.text) || one(HEDGE).test(x.t.text));
    criteria.push({
      id: 'professional',
      label: SCORE_LABEL.professional,
      score,
      why: profane
        ? 'One answer used language that would land badly in an interview.'
        : fillers + hedges === 0
          ? 'No filler words or hedging in your answers.'
          : `About ${Math.round(rate * 10) / 10} filler or hedging words per 100 words (${fillers + hedges} in total).`,
      quote: profane ? clip(profane.t.text) : worst ? clip(worst.t.text) : null,
    });
  }

  /* 2. Stayed on the conversation */
  {
    const opening = stems(mine[0].t.text);
    const scenario = stems(`${topic.title} ${topic.description || ''}`);
    const judged = mine.slice(1).filter((x) => words(x.t.text).length >= 6);
    const off = judged.filter((x) => {
      const mineStems = stems(x.t.text);
      return (
        !overlaps(mineStems, stems(prev(x.i))) &&
        !overlaps(mineStems, opening) &&
        !overlaps(mineStems, scenario)
      );
    });
    const share = judged.length ? off.length / judged.length : 0;
    const score = share === 0 ? 5 : share <= 0.15 ? 4 : share <= 0.3 ? 3 : share <= 0.5 ? 2 : 1;
    criteria.push({
      id: 'on_topic',
      label: SCORE_LABEL.on_topic,
      score,
      why: off.length
        ? `${off.length} of ${judged.length} answers didn’t pick up their question or the topic you opened with.`
        : 'Every answer picked up their question or the topic you opened with.',
      quote: off[0] ? clip(off[0].t.text) : null,
    });
  }

  /* 3. Thoroughness */
  {
    const answers = mine.filter((x) => words(x.t.text).length >= 4);
    const avg = answers.length
      ? answers.reduce((n, x) => n + words(x.t.text).length, 0) / answers.length
      : 0;
    const specific = answers.filter((x) => SPECIFIC.test(x.t.text));
    const ratio = answers.length ? specific.length / answers.length : 0;
    const length = avg >= 25 && avg <= 110 ? 2 : avg >= 15 && avg <= 150 ? 1 : 0;
    const detail = ratio >= 0.6 ? 3 : ratio >= 0.35 ? 2 : ratio > 0 ? 1 : 0;
    const score = Math.max(1, Math.min(5, length + detail));
    const best = specific.sort((a, b) => words(b.t.text).length - words(a.t.text).length)[0];
    criteria.push({
      id: 'thorough',
      label: SCORE_LABEL.thorough,
      score,
      why: `Your answers averaged ${Math.round(avg)} words, and ${specific.length} of ${answers.length} included a specific (a number, example, reason or outcome).`,
      quote: best ? clip(best.t.text) : null,
    });
  }

  /* 4. Clear structure */
  {
    const stories = mine.filter((x) => words(x.t.text).length >= 20);
    const beats = stories.map((x) => ({
      x,
      n: [SITUATION, ACTION, RESULT].filter((re) => re.test(x.t.text)).length,
    }));
    const best = beats.sort((a, b) => b.n - a.n)[0];
    const score = !best ? 2 : best.n === 3 ? 5 : best.n === 2 ? 4 : best.n === 1 ? 3 : 2;
    criteria.push({
      id: 'structure',
      label: SCORE_LABEL.structure,
      score,
      why: !best
        ? 'No answer was long enough to tell a story yet.'
        : best.n === 3
          ? 'At least one answer moved from the situation, to what you did, to the result.'
          : `Your clearest answer covered ${best.n} of 3 beats (situation, what you did, result).`,
      quote: best && best.n ? clip(best.x.t.text) : null,
    });
  }

  /* 5. Engaged both ways */
  {
    const asked = mine.find((x) => QUESTION.test(x.t.text));
    const built = mine.slice(1).find((x) => overlaps(content(x.t.text), content(prev(x.i))));
    const closed = CLOSE.test(mine[mine.length - 1].t.text);
    const n = [asked, built, closed].filter(Boolean).length;
    const score = n === 3 ? 5 : n === 2 ? 4 : n === 1 ? 3 : 1;
    const parts = [
      asked ? 'asked them a question' : 'didn’t ask them a question',
      built ? 'built on what they said' : 'didn’t pick up their words',
      closed ? 'closed with thanks or a next step' : 'didn’t close with thanks or a next step',
    ];
    criteria.push({
      id: 'engaged',
      label: SCORE_LABEL.engaged,
      score,
      why: `You ${parts[0]}, ${parts[1]}, and ${parts[2]}.`,
      quote: asked ? clip(asked.t.text) : built ? clip(built.t.text) : null,
    });
  }

  const overall = Math.round(
    criteria.reduce((n, c) => n + ((c.score - 1) / 4) * WEIGHT[c.id], 0) * 100,
  );
  const ranked = [...criteria].sort((a, b) => a.score - b.score || WEIGHT[b.id] - WEIGHT[a.id]);
  // Always at least one next step: the weakest criteria, or the lowest one when all scored well.
  const low = ranked.filter((c) => c.score <= 3);
  const steps = (low.length ? low : ranked.slice(0, 1)).map((c) => SCORE_STEP[c.id]);
  return {
    overall,
    band: band(overall),
    criteria,
    steps,
    note: short
      ? 'This was a short practice, so the score is rough. Two or more fuller answers give a fairer one.'
      : null,
  };
}
