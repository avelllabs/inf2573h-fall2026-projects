// Shared email helpers for FridgePal edge functions (Resend over HTTP).
import { createClient, SupabaseClient } from 'npm:@supabase/supabase-js@2';

export const FROM = 'FridgePal <hello@mail.fridge-pal.com>';
// Marketing (waitlist, newsletters) sends from its own subdomain so it can never hurt account email delivery.
export const FROM_NEWS = 'FridgePal <tips@news.fridge-pal.com>';
export type EmailList = 'recap' | 'tips' | 'reminders';
const FUNCTIONS_URL = `${Deno.env.get('SUPABASE_URL')}/functions/v1`;

export function adminClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
}

// Browsers (the web build) check CORS before calling a function; the iPhone app doesn't need it.
export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// Answers the browser's preflight request; returns null for every other request.
export function preflight(req: Request): Response | null {
  return req.method === 'OPTIONS' ? new Response('ok', { headers: CORS }) : null;
}

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

export async function emailSecret(admin: SupabaseClient): Promise<string> {
  const { data, error } = await admin.rpc('get_email_secret');
  if (error || !data) throw new Error('email secret unavailable');
  return data as string;
}

async function hmac(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function unsubscribeUrl(secret: string, userId: string, list: EmailList): Promise<string> {
  const sig = await hmac(secret, `${userId}:${list}`);
  return `${FUNCTIONS_URL}/unsubscribe?u=${userId}&l=${list}&s=${sig}`;
}

export async function checkUnsubscribe(secret: string, userId: string, list: string, sig: string): Promise<boolean> {
  return (await hmac(secret, `${userId}:${list}`)) === sig;
}

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
  unsubscribe?: string;
  from?: string;
}

// Sends up to 100 emails per call through Resend's batch endpoint.
export async function sendEmails(emails: OutgoingEmail[]): Promise<{ ok: boolean; error?: string }> {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  if (!apiKey) return { ok: false, error: 'not_configured' };
  for (let i = 0; i < emails.length; i += 100) {
    const chunk = emails.slice(i, i + 100).map((e) => ({
      from: e.from ?? FROM,
      to: [e.to],
      subject: e.subject,
      html: e.html,
      text: e.text,
      ...(e.unsubscribe
        ? { headers: { 'List-Unsubscribe': `<${e.unsubscribe}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } }
        : {}),
    }));
    const res = await fetch('https://api.resend.com/emails/batch', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(chunk),
    });
    if (!res.ok) {
      console.error('resend error', res.status, await res.text());
      return { ok: false, error: 'send_failed' };
    }
  }
  return { ok: true };
}

export { esc } from './paper.ts';

// Signed one-tap links. The signature covers the user (or address) and the action, so a link can't be
// edited to act on someone else.
export type LinkAction = EmailList | 'checkin' | 'founding';

export async function actionUrl(secret: string, userId: string, action: LinkAction): Promise<string> {
  const sig = await hmac(secret, `${userId}:${action}`);
  return `${FUNCTIONS_URL}/unsubscribe?u=${userId}&l=${action}&s=${sig}`;
}

// The deletion email's survey: one nonce per email, so each person can answer once, anonymously.
export async function exitSurveyUrl(secret: string, nonce: string): Promise<(reason: string) => string> {
  const sig = await hmac(secret, `exit:${nonce}`);
  return (reason) => `${FUNCTIONS_URL}/unsubscribe?x=${nonce}&r=${reason}&s=${sig}`;
}

export async function checkExitSurvey(secret: string, nonce: string, sig: string): Promise<boolean> {
  return (await hmac(secret, `exit:${nonce}`)) === sig;
}

// Records what went out, so the other channel and tomorrow's run can see it.
export async function logComms(
  admin: SupabaseClient,
  rows: { user_id: string; channel: 'email' | 'push'; moment: string; key: string; tier?: string | null; held?: boolean }[]
): Promise<void> {
  if (!rows.length) return;
  const { error } = await admin.from('comms_log').upsert(rows, { onConflict: 'user_id,key', ignoreDuplicates: true });
  if (error) console.error('comms_log insert failed', error.message);
}

// Aggregate counts in PostHog: which moment, which channel, which tier. Never who.
export async function countComms(event: 'comms_sent', props: { channel: string; moment: string; tier?: string | null; count: number }) {
  const key = Deno.env.get('POSTHOG_API_KEY');
  if (!key || !props.count) return;
  const host = (Deno.env.get('POSTHOG_HOST') ?? 'https://us.i.posthog.com').replace(/\/$/, '');
  await fetch(`${host}/i/v0/e/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(5000),
    body: JSON.stringify({
      api_key: key,
      event,
      properties: { distinct_id: 'fridgepal-edge-functions', $process_person_profile: false, ...props },
    }),
  }).catch(() => {});
}

