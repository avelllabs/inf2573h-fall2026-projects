import { NextResponse } from 'next/server';
import { z } from 'zod';
import { askGrid } from '@/lib/ai/ask';
import { aiContext, failure } from '../_shared';

const schema = z.object({
  question: z.string().trim().min(1).max(600),
  scope: z
    .object({
      type: z.enum(['home', 'grow', 'engage', 'connect', 'person', 'chat', 'practice']),
      id: z.string().max(80).optional(),
    })
    .optional(),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(2000) }))
    .max(12)
    .optional(),
  demoState: z.unknown().optional(),
});
export const maxDuration = 60;
export async function POST(req: Request) {
  try {
    const input = schema.parse(await req.json());
    const ctx = await aiContext(req, input.demoState);
    if ('error' in ctx) return ctx.error;
    const answer = await askGrid(ctx.w, {
      question: input.question,
      scope: input.scope,
      history: input.history,
    });
    return NextResponse.json(answer);
  } catch (e) {
    return failure(e);
  }
}
