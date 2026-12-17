import { NextResponse } from 'next/server';
import { z } from 'zod';
import { provider } from '@/lib/ai/provider';
import { analyseResume, resumeProfileSchema } from '@/lib/resume';
import { aiContext, failure } from '../_shared';

const schema = z.object({ text: z.string().min(40).max(40000), demoState: z.unknown().optional() });
const prompt = `You read a resume and fill a short profile for Grid, a professional relationship notebook.
Use only what the resume says. Never invent employers, dates or skills.
"stage" must be one of: Student, New grad, Early career, Switching fields, Building something, Freelancing.
"interests" from: Design, Product, Engineering, Data & AI, Marketing, Finance, Startups, Climate, Health, Research, Content, Music, Policy, Gaming.
"offers" from: Portfolio feedback, Resume review, Mock interviews, Intros, Coding help, Brainstorming, Mentoring, Co-working, Sharing my story.
"goals" from: Find mentors, Grow in my field, Switch careers, Find collaborators, Land a role, Build community, Give back.
"orgs" are companies and schools, newest first. "summary" is two plain sentences about where this person is and what they are moving toward.`;
export const maxDuration = 60;
export async function POST(req: Request) {
  try {
    const input = schema.parse(await req.json());
    const ctx = await aiContext(req, input.demoState);
    if ('error' in ctx) return ctx.error;
    const p = provider();
    const profile = await p.generate(
      'resume',
      prompt,
      resumeProfileSchema,
      { resume: input.text.slice(0, 20000) },
      () => analyseResume(input.text),
    );
    return NextResponse.json({ profile, mode: p.mode });
  } catch (e) {
    return failure(e);
  }
}
