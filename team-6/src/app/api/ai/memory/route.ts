import { NextResponse } from 'next/server';
export async function POST() {
  return NextResponse.json(
    { error: 'Memory updates are part of a saved debrief. Use /api/ai.' },
    { status: 410 },
  );
}
