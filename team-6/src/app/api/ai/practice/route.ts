import { NextResponse } from 'next/server';
import { z } from 'zod';
import { provider } from '@/lib/ai/provider';
import { practiceFeedbackSchema, practiceReplySchema, practiceTurn } from '@/lib/types';
import {
  completedSessions,
  interviewAgenda,
  isQuoteFrom,
  mockReply,
  observe,
  scenarioById,
  scenarioForChat,
  type Scenario,
} from '@/lib/practice';
import { scorePractice } from '@/lib/practice-score';
import { applyFix, hearingVocab, suggestFix, validChanges } from '@/lib/hearing-fix';
import type { Workspace } from '@/lib/types';
import { aiContext, failure } from '../_shared';

const schema = z.object({
  scenario_id: z.string().max(80),
  chat_id: z.uuid().nullable().optional(),
  turns: z.array(practiceTurn).max(60),
  finish: z.boolean().default(false),
  focus: z.string().max(200).nullable().optional(),
  /** Voice only: words the browser heard, to check for likely mishearings before they're sent. */
  check: z.string().max(1000).optional(),
  demoState: z.unknown().optional(),
});
const hearingSchema = z.object({
  changes: z.array(z.object({ from: z.string().max(80), to: z.string().max(80) })).max(3),
});
const hearingPrompt = `You check what a speech recogniser heard a learner say during a spoken practice conversation, before it is sent.
Recognisers mishear career words and names, for example "park designer" for "product designer" or "you ex research" for "UX research".
"vocab" is what Grid knows this learner talks about (their goal, skills, organisations, the people they meet, common career terms). "said_before" is what they said earlier.
Return "changes": only phrases in "heard" that are very likely mishearings of something in vocab, said_before or a common career term, given the sentence's meaning. "from" must be copied exactly from "heard"; "to" is what they most likely said.
Do not fix grammar, filler words, style or word choice. Do not change anything that makes sense as heard. When unsure, return no changes. Most of the time, return an empty list.`;
const coachPrompt = `You are the other person in a practice conversation inside Grid. Your name is given as "partner".
Stay in character, reply in one to three spoken sentences, and respond to what the learner actually said in their last turn first.
Be realistic and warm, not sycophantic. If the learner monologues, respond the way a real person would (shorter, slightly less engaged).
"context" is what Grid knows about the learner from their own workspace: their goal, resume summary, the person they're meeting, upcoming conversations and what they chose to work on. Use it the way a person who knows them would: refer to it naturally when it helps ("you mentioned your capstone"), never recite it, and never invent facts that aren't in it or in the conversation.
If "interview_plan" is present, the learner is preparing for an interview. Treat it as your script: cover the topics not yet covered, roughly in order, one at a time. But the conversation leads: follow up on what they just said before moving on; if an answer is thin or vague, ask one probing follow-up (for an example, a number, or what changed); if they ask to practise an answer, ask them a real interview question and react to their answer as an interviewer would; if they drift off topic, acknowledge it in a few words and steer back to the interview.
Otherwise, if the learner brings up something they are preparing for, answer it the way this person would from their own experience: one concrete piece of advice, then one follow-up question about what the learner just said.
Never coach, grade or break character during the conversation. Always set "hint" to null.
If the learner's words look garbled (speech recognition errors), respond naturally, as a person would, by asking them to say it again.`;
/** What Grid knows from the learner's own workspace, trimmed to what a conversation partner could use. */
function practiceContext(w: Workspace, scenario: Scenario, chatId?: string | null) {
  const clip = (t: string | null | undefined, n: number) => (t || '').slice(0, n);
  const now = Date.now();
  const personId = scenario.id.startsWith('chat:') ? scenario.id.slice(5) : null;
  const person = personId ? w.people.find((p) => p.id === personId) : null;
  const chat = chatId ? w.chats.find((c) => c.id === chatId) : null;
  const name = (id: string) => w.people.find((p) => p.id === id)?.name || 'someone';
  return {
    learner: {
      name: w.profile.name,
      goal: clip(w.profile.goal, 300),
      background: clip(w.profile.background, 300),
      resume: w.profile.resume
        ? {
            headline: w.profile.resume.headline,
            summary: clip(w.profile.resume.summary, 400),
            skills: w.profile.resume.skills.slice(0, 8),
          }
        : null,
    },
    meeting: person
      ? {
          name: person.name,
          role: person.role,
          company: person.company,
          notes: clip(person.notes, 300),
          memory: clip(w.person_memory.find((m) => m.person_id === person.id)?.summary, 400),
          goal: chat?.goal || null,
        }
      : null,
    upcoming: w.chats
      .filter((c) => c.scheduled_at && Date.parse(c.scheduled_at) > now)
      .sort((a, b) => a.scheduled_at!.localeCompare(b.scheduled_at!))
      .slice(0, 3)
      .map((c) => ({
        with: name(c.person_id),
        goal: clip(c.goal, 160),
        date: c.scheduled_at!.slice(0, 10),
      })),
    working_on: (completedSessions(w)[0]?.feedback?.self?.keep || []).slice(0, 3),
  };
}
const feedbackPrompt = `You are writing a short debrief of a practice conversation inside Grid. You observe; you do not grade.
"moments": up to four observations, each tied to one LEARNER turn by its index in "turns". "quote" must be copied exactly from that turn (at most 20 words). "note" says what can be observed about it, in one sentence, in the second person, without praise words, scores or judgements about personality or whether the conversation "worked". Use kind "harder" for at most one moment where the conversation got harder, based only on what is visible in the words.
"next": at most two things the learner might try next time, phrased as options. If "focus" is given, address it first.
"summary": one plain sentence about what happened. "strengths" and "improve": empty arrays.
"prep": if the learner talked about preparing for an interview or similar event, { "for": a short label such as "your interview", "steps": up to five concrete next steps, topics they raised first }. Otherwise null.
Never claim anything that is not in the learner's turns.`;
export const maxDuration = 60;
export async function POST(req: Request) {
  try {
    const input = schema.parse(await req.json());
    // A practice conversation is many short turns, so it gets a larger budget than other AI calls.
    const ctx = await aiContext(req, input.demoState, input.finish ? 20 : 150);
    if ('error' in ctx) return ctx.error;
    const { w } = ctx;
    let scenario = scenarioById(input.scenario_id);
    if (!scenario && input.scenario_id.startsWith('chat:')) {
      const chat =
        w.chats.find((c) => c.id === input.chat_id) ||
        w.chats.find((c) => c.person_id === input.scenario_id.slice(5));
      const person = w.people.find((p) => p.id === input.scenario_id.slice(5));
      if (person) scenario = scenarioForChat(person, chat?.goal || 'Get to know each other');
    }
    if (!scenario) throw new Error('That practice scenario could not be found.');
    const p = provider();
    if (input.check) {
      const heard = input.check;
      const vocab = hearingVocab([
        w.profile.goal,
        ...(w.profile.prefs?.interests || []),
        w.profile.resume?.headline,
        ...(w.profile.resume?.skills || []),
        ...(w.profile.resume?.orgs || []),
        scenario.partner,
        scenario.title,
        ...w.people.slice(0, 60).flatMap((x) => [x.name, x.role, x.company]),
      ]);
      // Rules first: instant, and enough for the common slips. The model only covers the rest.
      const local = suggestFix(heard, vocab);
      if (local) return NextResponse.json({ fix: local, by: 'rules' });
      const out = await p.generate(
        'practice-reply',
        hearingPrompt,
        hearingSchema,
        {
          heard,
          vocab: vocab.slice(0, 120),
          said_before: input.turns
            .filter((t) => t.role === 'you')
            .slice(-4)
            .map((t) => t.text),
        },
        () => ({ changes: [] }),
      );
      const changes = validChanges(heard, out.changes);
      if (!changes.length) return NextResponse.json({ fix: null });
      return NextResponse.json({ fix: { text: applyFix(heard, changes), changes }, by: 'ai' });
    }
    if (input.finish) {
      const feedback = await p.generate(
        'practice-feedback',
        feedbackPrompt,
        practiceFeedbackSchema,
        {
          scenario: { title: scenario.title, skill: scenario.skill, rubric: scenario.rubric },
          turns: input.turns,
          focus: input.focus ?? null,
          learner: { name: w.profile.name, goal: w.profile.goal },
        },
        () => observe(scenario!, input.turns, input.focus ?? null),
      );
      // Grounding guard: a moment survives only if its quote is really in that learner turn.
      const grounded = {
        ...feedback,
        focus: input.focus ?? null,
        moments: (feedback.moments || []).filter(
          (m) =>
            input.turns[m.turn]?.role === 'you' && isQuoteFrom(input.turns[m.turn].text, m.quote),
        ),
      };
      // The score is rules-based, never the model's opinion: same words, same score.
      const score = scorePractice(input.turns, scenario);
      return NextResponse.json({ feedback: { ...grounded, score }, mode: p.mode });
    }
    const reply = await p.generate(
      'practice-reply',
      coachPrompt,
      practiceReplySchema,
      {
        scenario: {
          title: scenario.title,
          partner: scenario.partner,
          persona: scenario.persona,
          description: scenario.description,
          rubric: scenario.rubric,
          max_turns: scenario.turns,
        },
        context: practiceContext(w, scenario, input.chat_id),
        interview_plan: interviewAgenda(scenario, input.turns),
        turns: input.turns,
      },
      () => mockReply(scenario!, input.turns),
    );
    return NextResponse.json({ ...reply, hint: null, mode: p.mode });
  } catch (e) {
    return failure(e);
  }
}
