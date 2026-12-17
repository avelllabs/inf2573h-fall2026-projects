import 'server-only';
import { provider } from './provider';
import {
  askAnswerSchema,
  composeGrounded,
  detectIntent,
  retrieve,
  type AskAnswer,
  type Scope,
} from './retrieval';
import type { Workspace } from '../types';

const askPrompt = `You are Ask Grid, the assistant inside Grid, a professional relationship and career growth notebook.
You answer questions about the user's own people, conversations, notes, practice sessions and goals.
Rules:
- Use ONLY the facts and records supplied. Never invent a person, conversation, date, session, event or trend.
- If the facts say something does not exist, say so plainly and suggest the smallest useful next step.
- Be specific and brief. Prefer short sections with concrete items over paragraphs.
- Refer to people by first name after the first mention. Never rate or judge the other person; feedback is about the user's own practice.
- Do not claim anything is "trending" or "in demand"; Grid has no market data.
- Opportunities are evergreen starting points, not dated events; say so if asked about workshops or events.
- Keep the tone calm and professional. No marketing language, no exclamation marks.
- "follow_ups" are short questions the user might ask next, answerable from Grid's data.`;

export type AskInput = {
  question: string;
  scope?: Scope;
  /** Earlier turns in this thread, newest last. Used for follow-up questions. */
  history?: { role: 'user' | 'assistant'; text: string }[];
};

export async function askGrid(w: Workspace, input: AskInput, now = Date.now()): Promise<AskAnswer> {
  const question = input.question.trim().slice(0, 600);
  const { intent, people } = detectIntent(question, w, input.scope);
  const r = retrieve(w, question, intent, people, input.scope, now);
  const grounded = composeGrounded(w, question, intent, r, now);
  const p = provider();
  const body = await p.generate(
    'ask',
    askPrompt,
    askAnswerSchema,
    {
      question,
      intent,
      profile: {
        name: w.profile.name,
        stage: w.profile.prefs?.stage,
        goals: w.profile.prefs?.goals,
        interests: w.profile.prefs?.interests,
        stated_goal: w.profile.goal,
      },
      today: new Date(now).toISOString().slice(0, 10),
      facts: r.facts,
      records: r.records.map(({ type, id, title, subtitle, date }) => ({
        type,
        id,
        title,
        subtitle,
        date,
      })),
      history: (input.history || []).slice(-6),
    },
    () => ({
      title: grounded.title,
      summary: grounded.summary,
      sections: grounded.sections,
      follow_ups: grounded.follow_ups,
    }),
  );
  return {
    ...body,
    intent,
    sources: r.records.slice(0, 8),
    actions: r.actions.slice(0, 3),
    mode: p.mode === 'live' ? 'live' : 'grounded',
    empty: grounded.empty,
  };
}
