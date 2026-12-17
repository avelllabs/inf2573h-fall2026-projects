import { NextResponse } from 'next/server';
import { z } from 'zod';
import { readContact } from '@/lib/ai/person';
import { aiContext, failure } from '../_shared';

const schema = z.object({
  text: z.string().trim().min(3).max(4000),
  demoState: z.unknown().optional(),
});
export const maxDuration = 60;
export async function POST(req: Request) {
  try {
    const input = schema.parse(await req.json());
    const ctx = await aiContext(req, input.demoState);
    if ('error' in ctx) return ctx.error;
    return NextResponse.json(await readContact(input.text));
  } catch (e) {
    return failure(e);
  }
}
