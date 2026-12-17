/** Owner-saved privacy preferences. Absence/legacy acknowledgement is never opt-in. */
export const HEALTH_PRIVACY_VERSION = '2026-12-02';
export function healthPrivacy(profile: { considerations?: string | null } | null | undefined) {
  const denied = { healthStorage: false, healthAI: false, termsVersion: null };
  const raw = (profile?.considerations ?? '').replace(/\r\n/g, '\n');
  const startTag = '--- Forme onboarding v1 ---', endTag = '--- End Forme onboarding ---';
  const start = raw.indexOf(startTag), end = raw.indexOf(endTag);
  // Match private.health_profile_section: an extra incomplete marker is also
  // ambiguous. Never recover opt-in from only the well-formed part of a carrier.
  if (start < 0 || end <= start || raw.indexOf(startTag, start + startTag.length) >= 0
    || raw.indexOf(endTag, end + endTag.length) >= 0
    || raw.indexOf('--- Forme onboarding') !== start || raw.indexOf('--- End Forme onboarding') !== end
    || raw.indexOf('--- Forme onboarding', start + startTag.length) >= 0
    || raw.indexOf('--- End Forme onboarding', end + endTag.length) >= 0
    || raw[start + startTag.length] !== '\n' || raw[end - 1] !== '\n') return denied;
  const values = new Map<string, string>();
  for (const line of raw.slice(start + startTag.length + 1, end - 1).split('\n')) {
    if (!line) continue;
    const colon = line.indexOf(': ');
    if (colon <= 0) return denied;
    const key = line.slice(0, colon);
    if (values.has(key)) return denied;
    try {
      const value: unknown = JSON.parse(line.slice(colon + 2));
      if (typeof value !== 'string') return denied;
      values.set(key, value);
    } catch { return denied; }
  }
  const current = values.get('Terms version') === HEALTH_PRIVACY_VERSION;
  const healthStorage = current && values.get('Optional health storage') === 'Yes';
  return { healthStorage, healthAI: healthStorage && values.get('Optional health AI context') === 'Yes', termsVersion: current ? HEALTH_PRIVACY_VERSION : null };
}
