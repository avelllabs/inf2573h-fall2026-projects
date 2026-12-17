import * as Crypto from 'expo-crypto';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { parseBodyAdviceInput, parseBodyAdviceResult, type BodyAdviceInput, type BodyAdviceResult } from '../../../shared/body-advice';
import { validateBodyRecordDraft, type BodyRecordDraft } from '../../../shared/body';
import { supabase } from './supabase';
export async function requestBodyAdvice(input: BodyAdviceInput, signal?: AbortSignal): Promise<BodyAdviceResult> {
  const body = parseBodyAdviceInput(input);
  if (!supabase) throw new Error('The service is not configured.');
  const { data: session, error: sessionError } = await supabase.auth.getSession();
  const userId = session.session?.user.id, token = session.session?.access_token;
  if (sessionError || !userId || !token) throw new Error('Sign in to prepare a body update.');
  const { data, error } = await supabase.functions.invoke('body-advice', { body, signal, timeout: 65000, headers: { Authorization: `Bearer ${token}` } });
  const current = await supabase.auth.getSession();
  if (current.data.session?.user.id !== userId) throw new Error('Your account changed. Reopen this page.');
  if (error) {
    if (error instanceof FunctionsHttpError) {
      let message; try { const detail = await error.context.json(); message = typeof detail.error === 'string' ? detail.error : detail.error?.message; } catch { /* safe fallback */ }
      if (typeof message === 'string' && message.length < 500) throw new Error(message);
    }
    throw new Error('The body draft could not be confirmed. Your records have not changed.');
  }
  if (!data || data.request_id !== body.request_id) throw new Error('The body draft could not be verified.');
  return parseBodyAdviceResult(data.result);
}
type Review = { id: string; userId: string; draft: BodyRecordDraft; expires: number };
let pending: Review | null = null;
const retiredAccounts = new Set<string>();
/** A short-lived device-memory review, never a health record or URL payload. */
export function putBodyReview(userId: string, draft: BodyRecordDraft): string {
  if (retiredAccounts.has(userId)) throw new Error('ACCOUNT_DELETED');
  if (!userId || !validateBodyRecordDraft(draft)) throw new Error('Check the body draft.');
  const id = Crypto.randomUUID(); pending = { id, userId, draft: JSON.parse(JSON.stringify(draft)), expires: Date.now() + 30 * 60 * 1000 }; return id;
}
export function getBodyReview(userId: string, id: string): BodyRecordDraft | null {
  if (retiredAccounts.has(userId)) return null;
  if (pending && pending.expires < Date.now()) pending = null;
  return pending && pending.id === id && pending.userId === userId ? JSON.parse(JSON.stringify(pending.draft)) as BodyRecordDraft : null;
}
export function clearBodyReview(userId: string, id: string): void { if (pending?.id === id && pending.userId === userId) pending = null; }
export function clearBodyReviewForAccount(userId: string): void { retiredAccounts.add(userId); if (pending?.userId === userId) pending = null; }
