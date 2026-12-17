import { NextResponse } from 'next/server';
import { z } from 'zod';
import { writeFollowUp } from '@/lib/ai/followup';
import { followUpSchema } from '@/lib/types';
import { aiContext, failure } from '../_shared';

const schema = z.object({
  chat_id: z.uuid(),
  settings: followUpSchema,
  demoState: z.unknown().optional(),
});
export const maxDuration = 60;
export async function POST(req: Request) {
  try {
    const input = schema.parse(await req.json());
    const ctx = await aiContext(req, input.demoState);
    if ('error' in ctx) return ctx.error;
    return NextResponse.json(await writeFollowUp(ctx.w, input.chat_id, input.settings));
  } catch (e) {
    return failure(e);
  }
}
