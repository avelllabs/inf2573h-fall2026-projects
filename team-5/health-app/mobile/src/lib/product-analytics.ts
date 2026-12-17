import * as Crypto from 'expo-crypto';
import { supabase, isAccountSessionRetired } from './supabase';
import { clientAnalyticsEvents, validAnalyticsConsent, type AnalyticsConsent, type ClientAnalyticsEvent } from '../../../shared/product-analytics';

async function owner(expectedOwner?: string) {
  const db = supabase;
  if (!db) throw new Error('Analytics preferences are not available.');
  const { data, error } = await db.auth.getSession();
  const session = data.session;
  if (error || !session || session.user.is_anonymous || isAccountSessionRetired(session.user.id) || (expectedOwner && session.user.id !== expectedOwner)) throw new Error('Your account changed. Reopen preferences.');
  return { db, id: session.user.id, authorization: `Bearer ${session.access_token}` };
}
async function stillOwner(id: string) {
  const current = await owner(id);
  return current.id === id;
}
async function consent(context: Awaited<ReturnType<typeof owner>>) {
  const result = await context.db.rpc('get_product_analytics_consent_v2').setHeader('Authorization', context.authorization);
  await stillOwner(context.id);
  if (result.error || !validAnalyticsConsent(result.data)) throw new Error('Analytics preferences could not load. Please retry.');
  return result.data;
}
export async function loadAnalyticsConsent(expectedOwner?: string): Promise<AnalyticsConsent> {
  return consent(await owner(expectedOwner));
}
export async function setAnalyticsConsent(enabled: boolean, expectedOwner?: string): Promise<void> {
  const context = await owner(expectedOwner);
  const result = await context.db.rpc('set_product_analytics_consent_v2', { p_enabled: enabled }).setHeader('Authorization', context.authorization);
  await stillOwner(context.id);
  if (result.error || !validAnalyticsConsent(result.data) || result.data.enabled !== enabled) throw new Error('Your analytics choice could not be saved. Please retry.');
}
const flushing = new Set<string>();
async function deliver(input: { event?: ClientAnalyticsEvent; eventId?: string }, expectedOwner?: string) {
  // No device queue, SDK, default metadata or identity shared across accounts.
  const context = await owner(expectedOwner);
  if (!(await consent(context)).enabled) return;
  if (!input.event && flushing.has(context.id)) return;
  if (!input.event) flushing.add(context.id);
  try {
    await stillOwner(context.id);
    await context.db.functions.invoke('product-analytics', { body: input, headers: { Authorization: context.authorization }, signal: AbortSignal.timeout(10000) });
  } finally { if (!input.event) flushing.delete(context.id); }
}
/** Best effort; business work must never await success or show analytics errors. */
export async function recordAnalyticsEvent(event: ClientAnalyticsEvent, expectedOwner?: string): Promise<void> {
  if (!clientAnalyticsEvents.includes(event)) return;
  try { await deliver({ event, eventId: Crypto.randomUUID() }, expectedOwner); } catch { /* Consent/cloud unavailable: collect nothing. */ }
}
export async function flushAnalytics(expectedOwner?: string): Promise<void> {
  try { await deliver({}, expectedOwner); } catch { /* Server retries are bounded; training remains independent. */ }
}
