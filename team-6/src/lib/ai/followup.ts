import 'server-only';
import { z } from 'zod';
import { provider } from './provider';
import { channelOf, compose, ingredients, type Composed } from '../followup';
import type { FollowUp, Workspace } from '../types';

export const followUpDraftSchema = z
  .object({ subject: z.string().max(300), body: z.string().min(1).max(5000) })
  .strict();

const followUpPrompt = `You write a short follow-up message after a career conversation, for the user to send themselves.
Rules:
- Address the person directly ("you"). Never describe them in the third person.
- Use ONLY the lines supplied in "include" and the chat facts. Never invent advice, names, dates, attachments or plans.
- Keep every included line's meaning. Rephrase freely so it sounds like one person writing, not a list.
- Match the tone: warm (friendly, specific), professional (polite, concise), brief (two or three sentences).
- Respect the channel: email has a subject line; LinkedIn and text messages have none and are shorter; an invite note must fit the character limit.
- No exclamation marks unless the tone is warm and it fits. No flattery, no "I hope this finds you well".`;

/** A rewrite in the model's words of the message the user chose. Falls back to Grid's own draft. */
export async function writeFollowUp(
  w: Workspace,
  chatId: string,
  settings: FollowUp,
): Promise<Composed & { mode: 'mock' | 'live' }> {
  const chat = w.chats.find((c) => c.id === chatId);
  const person = chat && w.people.find((p) => p.id === chat.person_id);
  if (!chat || !person) throw new Error('This chat could not be found.');
  const list = ingredients(chat, person, w.action_items);
  const include = list.filter((x) => settings.include.includes(x.id));
  const ch = channelOf(settings.channel);
  const base = compose({
    channel: settings.channel,
    tone: settings.tone,
    close: settings.close,
    include,
    person,
    me: w.profile.name,
    chatDate: chat.scheduled_at || chat.created_at,
  });
  const p = provider();
  const out = await p.generate(
    'followup',
    followUpPrompt,
    followUpDraftSchema,
    {
      person: { first_name: person.name.split(' ')[0], role: person.role, company: person.company },
      me: w.profile.name.split(' ')[0],
      channel: { id: ch.id, subject: ch.subject, limit: ch.limit },
      tone: settings.tone,
      close: settings.close,
      include: include.map((x) => ({ kind: x.kind, line: x.line, from_notes: x.source.quote })),
      draft: base,
    },
    () => base,
  );
  const body = ch.limit ? out.body.slice(0, ch.limit) : out.body;
  return { subject: ch.subject ? out.subject : '', body, mode: p.mode };
}
