import { z } from 'zod';
import { NextResponse } from 'next/server';
import { identity } from '@/lib/supabase/server';
import { rateLimit, safeRequest } from '@/lib/security';
import { ELEVEN_VOICES } from '@/lib/voices';

/*
 * Speaks one line of the practice partner with ElevenLabs. Returns MP3 audio, or 204 when no key
 * is set so the browser uses its own voice instead. The key never leaves the server.
 */
const schema = z.object({
  text: z.string().trim().min(1).max(800),
  voice: z.enum(['woman', 'man']).default('woman'),
});
export const maxDuration = 30;

export async function POST(req: Request) {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return new NextResponse(null, { status: 204 });
  const user = await identity();
  if (!user) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  try {
    safeRequest(req);
    // A rehearsal is a few dozen short lines; 300 an hour is generous and still bounds cost.
    if (!rateLimit('voice:' + user.id, Date.now(), 300))
      return new NextResponse(null, { status: 204 });
    const { text, voice } = schema.parse(await req.json());
    // The env value may list several voice ids, comma-separated: tried in order, then the built-in.
    const listed = (
      (voice === 'man' ? process.env.ELEVENLABS_VOICE_MAN : process.env.ELEVENLABS_VOICE_WOMAN) ||
      ''
    )
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);
    const order = [...new Set([...listed, ELEVEN_VOICES[voice].id])];
    const speak = (id: string) =>
      fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(id)}?output_format=mp3_44100_128`,
        {
          method: 'POST',
          headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
          body: JSON.stringify({
            text,
            model_id: process.env.ELEVENLABS_MODEL || 'eleven_multilingual_v2',
            // Lower stability reads more like speech than narration; a little style keeps it warm.
            voice_settings: {
              stability: 0.4,
              similarity_boost: 0.8,
              style: 0.2,
              use_speaker_boost: true,
            },
          }),
          signal: AbortSignal.timeout(20000),
        },
      );
    // A Voice Library voice needs a paid ElevenLabs plan (402), or may have been removed (404).
    // Then try the next voice, so practice still sounds human, not robotic.
    let res = await speak(order[0]);
    for (const id of order.slice(1)) {
      if (res.status !== 402 && res.status !== 404) break;
      res = await speak(id);
    }
    // Any provider problem falls back to the browser voice rather than breaking the rehearsal.
    if (!res.ok || !res.body) return new NextResponse(null, { status: 204 });
    return new NextResponse(res.body, {
      headers: { 'content-type': 'audio/mpeg', 'cache-control': 'private, max-age=3600' },
    });
  } catch {
    return new NextResponse(null, { status: 204 });
  }
}
