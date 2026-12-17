import { NextResponse } from 'next/server';
import { promises as fs } from 'node:fs';
import path from 'node:path';

/**
 * Development only: the Edit page panel posts the browser's overrides here and they are written to
 * src/lib/design-overrides.json, which production reads. Never available outside `next dev`.
 */
export async function POST(req: Request) {
  if (process.env.NODE_ENV !== 'development')
    return NextResponse.json({ error: 'Not available' }, { status: 404 });
  const body = (await req.json()) as { pages?: unknown; theme?: unknown };
  if (!body || typeof body !== 'object' || !body.pages || !body.theme)
    return NextResponse.json({ error: 'Bad bundle' }, { status: 400 });
  const file = path.join(process.cwd(), 'src/lib/design-overrides.json');
  await fs.writeFile(file, JSON.stringify(body, null, 2) + '\n', 'utf8');
  const pages = Object.keys(body.pages as object).length;
  return NextResponse.json({ ok: true, pages });
}
