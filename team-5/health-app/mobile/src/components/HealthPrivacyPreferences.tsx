import React, { useRef, useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { healthPrivacy, HEALTH_PRIVACY_VERSION } from '../../../shared/health-privacy';
import { useProfile } from '../lib/profile';
import { draftFromProfile } from '../lib/onboarding-draft';
import { answersFromProfile, profileDraftFromAnswers } from '../lib/onboarding-profile';
import { useAppTheme } from '../theme';
import { Button, Message } from './ui';
import { PrivacyNotice } from './PrivacyNotice';

export function HealthPrivacyPreferences() {
  const { profile, save, ready, error: loadError } = useProfile();
  const consent = healthPrivacy(profile);
  const { styles, colors } = useAppTheme();
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const pending = useRef(false);
  async function update(storage: boolean, ai: boolean) {
    if (pending.current || !ready || loadError) return;
    pending.current = true; setBusy(true); setError('');
    try {
      const base = draftFromProfile(profile), answers = answersFromProfile(profile);
      answers.health_storage_consent = storage ? 'Yes' : 'No';
      answers.health_ai_consent = storage && ai ? 'Yes' : 'No';
      // This records the version of the notice governing these explicit choices,
      // without claiming that a switch accepted the separate general terms.
      answers.terms_version = HEALTH_PRIVACY_VERSION;
      await save({ considerations: profileDraftFromAnswers(answers, base).considerations });
    } catch { setError('Your privacy choice could not be saved. The previous setting is still active.'); }
    finally { pending.current = false; setBusy(false); }
  }
  const disabled = busy || !ready || Boolean(loadError);
  return <View style={{ gap: 16 }}>
    <View style={styles.row}><Text style={[styles.label, { flex: 1 }]}>Save optional body & health details</Text><Switch accessibilityLabel="Save optional body and health details" value={consent.healthStorage} disabled={disabled} onValueChange={value => void update(value, consent.healthAI)} trackColor={{ true: colors.accent }} /></View>
    <View style={styles.row}><Text style={[styles.label, { flex: 1 }]}>Use saved health context with AI</Text><Switch accessibilityLabel="Use saved health context with AI" value={consent.healthAI} disabled={disabled || !consent.healthStorage} onValueChange={value => void update(consent.healthStorage, value)} trackColor={{ true: colors.accent }} /></View>
    <Text style={styles.footnote}>Both are optional. Training plans remain available. Changes take effect after saving; turning these off does not delete earlier records or messages.</Text>
    <Message text={error} error /><PrivacyNotice />
  </View>;
}

/** Gate only optional body-detail collection; manual training and existing review remain separate. */
export function HealthCollectionGate({ children, onCancel, required = true }: { children: React.ReactNode; onCancel?: () => void; required?: boolean }) {
  const { profile } = useProfile(), { styles } = useAppTheme();
  if (!required || healthPrivacy(profile).healthStorage) return <>{children}</>;
  return <View style={{ gap: 20, padding: 20 }}><Text style={styles.heroTitle}>Your data, your choice.</Text><Text style={styles.body}>Enable optional health storage before entering body measurements or health details. You can keep using training plans with this off.</Text><HealthPrivacyPreferences />{onCancel && <Button title="Back" secondary onPress={onCancel} />}</View>;
}
