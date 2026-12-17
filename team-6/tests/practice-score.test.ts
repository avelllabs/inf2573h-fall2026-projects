import { describe, expect, it } from 'vitest';
import { scorePractice } from '../src/lib/practice-score';
import { addStep, MAX_PLAN, openSteps, stepItem } from '../src/lib/next-steps';
import type { PracticeTurn } from '../src/lib/types';

const at = '2026-12-07T12:00:00.000Z';
const conv = (...lines: string[]): PracticeTurn[] =>
  lines.map((text, i) => ({ role: i % 2 ? 'you' : 'coach', text, at }) as PracticeTurn);
const topic = { title: 'Interview prep', description: 'Prepare for a UX research interview' };

describe('scorePractice', () => {
  it('scores even a short practice, and says so', () => {
    const short = scorePractice(
      conv('Hi, what did you want to talk about?', 'An interview on Friday.'),
    );
    expect(short?.note).toBeTruthy();
    expect(short?.steps.length).toBeGreaterThan(0);
    expect(scorePractice(conv('Hi, what did you want to talk about?'))).toBeNull();
  });

  it('scores a strong, specific, on-topic conversation highly', () => {
    const s = scorePractice(
      conv(
        'Hey, what did you want to talk about today?',
        'Thanks for making time. I have an interview on Friday for a UX research internship at Shopify, and I wanted to talk through how I am preparing.',
        'Congratulations. Which project would you lead with?',
        'My capstone project. When I joined, the library booking flow had a 40% drop-off, so I interviewed 12 students and redesigned the flow. As a result, completed bookings increased by 25% in the pilot.',
        'That is a strong story. What would you ask them?',
        'I would ask how research findings change the roadmap there. How do you decide what to build next on your team?',
        'Great question. Anything else?',
        'No, that really helps. Thank you, I will send you my updated portfolio this week.',
      ),
      topic,
    )!;
    expect(s.overall).toBeGreaterThanOrEqual(80);
    expect(s.band).toMatch(/Strong|Solid/);
    expect(s.criteria.find((c) => c.id === 'structure')!.score).toBe(5);
    expect(s.criteria.find((c) => c.id === 'engaged')!.score).toBe(5);
  });

  it('marks filler, drift and thin answers, and suggests steps for them', () => {
    const s = scorePractice(
      conv(
        'Hey, what did you want to talk about?',
        'Um, like, I have an interview coming up I guess, yeah, for some kind of job thing.',
        'Nice. Which project would you lead with?',
        'Um I dunno, probably just some stuff, kinda, like whatever I did in school I guess.',
        'Okay. What do you know about the company?',
        'Honestly my weekend football game was wild, we basically totally lost.',
      ),
      topic,
    )!;
    const by = (id: string) => s.criteria.find((c) => c.id === id)!.score;
    expect(by('professional')).toBeLessThanOrEqual(2);
    expect(by('on_topic')).toBeLessThanOrEqual(3);
    expect(by('thorough')).toBeLessThanOrEqual(2);
    expect(s.overall).toBeLessThan(50);
    expect(s.steps.length).toBeGreaterThanOrEqual(3);
  });

  it('is deterministic and quotes only the learner’s words', () => {
    const turns = conv(
      'Hi there, what brings you in?',
      'I wanted to ask about your path into research, because I am switching from operations after three years and I am not sure where to start.',
      'Sure. I started in support.',
      'That is interesting. How did support prepare you for research work?',
    );
    const a = scorePractice(turns, topic);
    expect(a).toEqual(scorePractice(turns, topic));
    const mine = turns
      .filter((t) => t.role === 'you')
      .map((t) => t.text)
      .join(' ');
    for (const c of a!.criteria) if (c.quote) expect(mine).toContain(c.quote.replace(/…$/, ''));
  });
});

describe('next steps', () => {
  it('adds a step once, frees space from finished items, and refuses when full', () => {
    const one = addStep(null, 'Write two stories. Say them out loud.', 'From practice')!;
    expect(one).toHaveLength(1);
    expect(one[0].title).toBe('Write two stories.');
    expect(addStep(one, 'Write two stories. Say them out loud.', 'From practice')).toHaveLength(1);
    const full = Array.from({ length: MAX_PLAN }, (_, i) => stepItem(`Step ${i}.`, 'x'));
    expect(addStep(full, 'New step.', 'x')).toBeNull();
    full[2].done = true;
    const made = addStep(full, 'New step.', 'x')!;
    expect(made).toHaveLength(MAX_PLAN);
    expect(openSteps(made).some((p) => p.title === 'New step.')).toBe(true);
  });
});
