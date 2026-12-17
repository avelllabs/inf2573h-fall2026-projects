import React, { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useSession } from '../lib/session';
import { flushAnalytics, loadAnalyticsConsent, setAnalyticsConsent } from '../lib/product-analytics';
import { useAppTheme } from '../theme';
import { Button, Message, errorText } from './ui';

export function AnalyticsPreferences() {
  const { session } = useSession();
  return <AccountAnalyticsPreferences key={session?.user.id ?? ''} account={session?.user.id ?? ''}/>;
}
function AccountAnalyticsPreferences({ account }: { account: string }) {
  const { styles } = useAppTheme();
  const [enabled, setEnabled] = useState<boolean | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const mounted = useRef(true), operating = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function load() {
    if (!account || operating.current) return;
    operating.current = true; setBusy(true); setError('');
    try { const saved = await loadAnalyticsConsent(account); if (mounted.current) setEnabled(saved.enabled); }
    catch (reason) { if (mounted.current) setError(errorText(reason)); }
    finally { operating.current = false; if (mounted.current) setBusy(false); }
  }
  useEffect(() => {
    let active = true;
    if (account) void loadAnalyticsConsent(account).then(saved => { if (active) setEnabled(saved.enabled); })
      .catch(reason => { if (active) setError(errorText(reason)); });
    return () => { active = false; };
  }, [account]);
  async function change() {
    if (enabled === null || operating.current) return;
    operating.current = true; setBusy(true); setError('');
    try {
      await setAnalyticsConsent(!enabled, account);
      if (mounted.current) { setEnabled(!enabled); if (!enabled) void flushAnalytics(account); }
    } catch (reason) { if (mounted.current) setError(errorText(reason)); }
    finally { operating.current = false; if (mounted.current) setBusy(false); }
  }
  return <View style={{ gap: 12 }}>
    <Text style={styles.body}>Help improve Forme</Text>
    <Text style={styles.footnote}>Optional. Count app opens, full minutes in the foreground, onboarding completion, accepted AI plans and saved training actions. Only future actions are counted after you allow this. Body details, exercises, weights, feedback choices and conversations stay out of analytics.</Text>
    <Text style={styles.footnote}>Usage records stay in Forme’s Canadian database for up to 90 days plus the scheduled cleanup window. Project administrators can view aggregate reports. This permission is separate from sharing health context with AI.</Text>
    <Text style={styles.footnote}>{enabled === null ? 'Checking your choice…' : enabled ? 'Product analytics is on for this account.' : 'Product analytics is off.'}</Text>
    {enabled !== null && <Button title={busy ? 'Saving…' : enabled ? 'Turn off analytics' : 'Allow product analytics'} secondary disabled={busy} onPress={() => void change()}/>}
    <Message text={error} error/>
    {!!error && enabled === null && <Button title="Retry loading analytics choice" secondary disabled={busy} onPress={() => void load()}/>}
    {enabled && <Text style={styles.footnote}>Turning this off stops collection and deletes your internal usage history and queued events. Account deletion also removes these records. Earlier external copies, if any, follow the provider’s deletion process.</Text>}
  </View>;
}
