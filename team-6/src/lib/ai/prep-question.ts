import 'server-only';
import { z } from 'zod';
import { provider } from './provider';
import { nextAngle } from '../prep';
import type { Workspace } from '../types';

export const prepQuestionSchema = z
  .object({ text: z.string().min(1).max(400), why: z.string().max(300) })
  .strict();

const prepQuestionPrompt = `You suggest ONE new open question for a short career conversation.
Rules:
- Serve the user's goal and fit the other person's role. Never invent facts about them.
- It must differ in angle from every question in "have" and "skipped".
- One sentence, under 25 words, open-ended, curious, not a job ask.
- "why" says in under 15 words what the question helps the user learn.`;

/** Another way to ask about the same goal. The sample AI uses Grid's own question bank. */
export async function anotherQuestion(
  w: Workspace,
  chatId: string,
  have: string[],
  skipped: string[],
) {
  const chat = w.chats.find((c) => c.id === chatId);
  const person = chat && w.people.find((p) => p.id === chat.person_id);
  if (!chat || !person) throw new Error('This chat could not be found.');
  const p = provider();
  const q = await p.generate(
    'prep_question',
    prepQuestionPrompt,
    prepQuestionSchema,
    { goal: chat.goal, role: person.role, company: person.company, have, skipped },
    () => {
      const a = nextAngle(chat.goal, person.name, person.role, have, skipped);
      if (!a) throw new Error('Grid is out of new angles for this goal. Try writing your own.');
      return a;
    },
  );
  return { ...q, mode: p.mode };
}
