/** These are product actions, never fitness outcomes or measurements. */
export const productAnalyticsEvents = ['form_workout_feedback_saved', 'form_workout_load_adjustment_confirmed', 'form_workout_saved'] as const;
export type ProductAnalyticsEvent = typeof productAnalyticsEvents[number];
export const clientAnalyticsEvents = ['form_workout_load_adjustment_confirmed', 'form_app_opened', 'form_foreground_minute'] as const;
export type ClientAnalyticsEvent = typeof clientAnalyticsEvents[number];
export const analyticsConsentVersion = 2;
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export const analyticsUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export function validAnalyticsRequest(v: unknown): v is { event?: ClientAnalyticsEvent; eventId?: string } {
  if (!record(v)) return false;
  return Object.keys(v).length === 0 || (Object.keys(v).length === 2 && clientAnalyticsEvents.includes(v.event as ClientAnalyticsEvent) && analyticsUuid(v.eventId));
}
export type AnalyticsConsent = { enabled: boolean; version: 2 };
export function validAnalyticsConsent(v: unknown): v is AnalyticsConsent {
  return record(v) && Object.keys(v).length === 2 && typeof v.enabled === 'boolean' && v.version === analyticsConsentVersion;
}
