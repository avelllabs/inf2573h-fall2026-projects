import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppTheme } from '../theme';
import { useAppleDesign } from '../lib/apple-design';
import { useSession } from '../lib/session';
import { accountDeletionOperation } from '../lib/account-deletion';
import { Button, Message } from './ui';
import { MotionPressable } from './MotionPressable';

export function DeleteAccount() {
  const { session } = useSession();
  return session?.user.id ? <AccountDeletion key={session.user.id} account={session.user.id} email={session.user.email ?? ''}/> : null;
}

export function AccountDeletion({ account, email }: { account: string; email: string }) {
  const { colors, styles } = useAppTheme();
  const { reducedMotion } = useAppleDesign();
  const [open, setOpen] = useState(false), [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [deleted, setDeleted] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const pending = useRef(false), mounted = useRef(true);
  const operation = useRef<ReturnType<typeof accountDeletionOperation> | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  function close() { if (!pending.current && !deleted) { setOpen(false); setConfirmation(''); setError(''); } }
  async function remove() {
    if (pending.current || (!deleted && confirmation !== 'DELETE')) return;
    pending.current = true; setBusy(true); setAttempted(true); setError('');
    operation.current ??= accountDeletionOperation(account);
    try { await operation.current.run('DELETE'); if (mounted.current) setOpen(false); }
    catch (reason) { if (mounted.current) { setDeleted(operation.current.deleted); setError(reason instanceof Error ? reason.message : 'Deletion could not be confirmed. Reconnect and retry.'); } }
    finally { pending.current = false; if (mounted.current) setBusy(false); }
  }
  return <>
    <MotionPressable accessibilityRole="button" accessibilityLabel="Delete account" onPress={() => setOpen(true)} style={{ minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start' }}>
      <Text style={[styles.label, { color: colors.error }]}>Delete account</Text>
    </MotionPressable>
    <Modal visible={open} animationType={reducedMotion ? 'none' : 'slide'} presentationStyle="fullScreen" onRequestClose={close}>
      <SafeAreaView style={styles.safe}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 24, gap: 24, width: '100%', maxWidth: 560, alignSelf: 'center', flexGrow: 1 }}>
            <Text accessibilityRole="header" style={[styles.heroTitle, { paddingTop: 24 }]}>{deleted ? 'Account deleted.' : 'Delete your account?'}</Text>
            <View style={{ gap: 12 }}>
              {Boolean(email) && <Text selectable style={styles.body}>{email}</Text>}
              <Text style={styles.body}>{deleted ? 'Finish removing your saved drafts and reminders from this device.' : 'This permanently deletes your profile, plans, conversations and health records, including workouts, meals, body measurements and check-ins.'}</Text>
              {!deleted && <Text style={styles.body}>This cannot be undone. You can create a new account later and start fresh.</Text>}
            </View>
            {!deleted && <View style={{ gap: 10 }}>
              <Text style={styles.label}>Type DELETE to confirm</Text>
              <TextInput accessibilityLabel="Type DELETE to confirm account deletion" accessibilityState={{ disabled: busy }} value={confirmation} onChangeText={setConfirmation} editable={!busy} autoCapitalize="characters" autoCorrect={false} maxLength={6} selectionColor={colors.accent} style={styles.input}/>
            </View>}
            <Message text={error} error/>
            {busy && <Text accessibilityLiveRegion="polite" style={styles.footnote}>{deleted ? 'Removing device data…' : 'Deleting your account…'}</Text>}
            <View style={{ gap: 12, marginTop: 'auto', paddingTop: 8 }}>
              <MotionPressable accessibilityRole="button" accessibilityState={{ disabled: busy || (!deleted && confirmation !== 'DELETE'), busy }} disabled={busy || (!deleted && confirmation !== 'DELETE')} onPress={() => void remove()} style={[styles.button, { backgroundColor: colors.errorSoft }]}>
                <Text style={[styles.buttonText, { color: colors.error, opacity: busy || (!deleted && confirmation !== 'DELETE') ? 0.65 : 1 }]}>{deleted ? 'Retry device cleanup' : 'Permanently delete account'}</Text>
              </MotionPressable>
              {!deleted && <Button title={attempted ? 'Close' : 'Keep my account'} secondary disabled={busy} onPress={close}/>}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  </>;
}
