import { NextResponse } from 'next/server';
import { z } from 'zod';
import { anotherQuestion } from '@/lib/ai/prep-question';
import { aiContext, failure } from '../_shared';

const schema = z.object({
  chat_id: z.uuid(),
  have: z.array(z.string().max(1000)).max(8),
  skipped: z.array(z.string().max(1000)).max(40).default([]),
  demoState: z.unknown().optional(),
});
export const maxDuration = 60;
export async function POST(req: Request) {
  try {
    const input = schema.parse(await req.json());
    const ctx = await aiContext(req, input.demoState);
    if ('error' in ctx) return ctx.error;
    return NextResponse.json(
      await anotherQuestion(ctx.w, input.chat_id, input.have, input.skipped),
    );
  } catch (e) {
    return failure(e);
  }
}
