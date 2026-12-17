import React, { useEffect, useRef, useState } from 'react';
import { Modal, Platform, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '../lib/session';
import { prepareAccountExport } from '../lib/account-export';
import { clearTemporaryAccountExports, saveAccountExport } from '../lib/account-export-file';
import { useAppTheme } from '../theme';
import { Button, Message } from './ui';

export function ExportAccountData() {
  const { session } = useSession();
  return session?.user.id && !session.user.is_anonymous ? <AccountDataExport key={session.user.id} account={session.user.id}/> : null;
}
export function AccountDataExport({ account }: { account: string }) {
  const { styles } = useAppTheme();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [count, setCount] = useState(0), [message, setMessage] = useState(''), [error, setError] = useState('');
  const operation = useRef<AbortController | null>(null), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; operation.current?.abort(); }; }, []);
  function close() { operation.current?.abort(); setOpen(false); }
  async function exportData() {
    if (operation.current) return;
    const controller = new AbortController(); operation.current = controller;
    setBusy(true); setCount(0); setError(''); setMessage('');
    try {
      clearTemporaryAccountExports();
      const result = await prepareAccountExport(account, controller.signal, rows => { if (mounted.current && !controller.signal.aborted) setCount(rows); });
      if (!mounted.current || controller.signal.aborted) return;
      await saveAccountExport(result, controller.signal);
      if (mounted.current && !controller.signal.aborted) setMessage(Platform.OS === 'web' ? 'Download requested. Check your browser downloads.' : 'The save dialog has closed. Check the destination you selected.');
    } catch (reason) {
      if (mounted.current && !controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Export failed. No complete file was exported. Please retry.');
    } finally { operation.current = null; if (mounted.current) setBusy(false); }
  }
  return <>
    <Button title="Export my data" secondary onPress={() => { setMessage(''); setError(''); setOpen(true); }}/>
    <Modal visible={open} animationType="none" presentationStyle="fullScreen" onRequestClose={close}>
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={{ padding: 24, gap: 20, maxWidth: 560, width: '100%', alignSelf: 'center' }}>
          <Text accessibilityRole="header" style={styles.heroTitle}>Your data, to keep</Text>
          <Text style={styles.body}>Create a JSON copy of your saved profile, health records, training, meals, plans and available conversations.</Text>
          <Text style={styles.body}>The file contains private information and is not password protected. Choose a private destination. Copies you save or share are outside Forme’s control.</Text>
          <Text style={styles.footnote}>This export includes saved application records. It excludes passwords, login tokens, device-only drafts, operational logs and provider backups. Avoid editing records while the export runs: pages are read in sequence and may reflect different moments.</Text>
          {busy && <Text accessibilityLiveRegion="polite" style={styles.body}>Preparing {count} records…</Text>}
          <Message text={error} error/><Message text={message}/>
          <View style={{ gap: 12 }}>
            <Button title={busy ? 'Preparing…' : Platform.OS === 'web' ? 'Download JSON' : 'Choose where to save'} disabled={busy} onPress={() => void exportData()}/>
            <Button title={busy ? 'Cancel export' : 'Done'} secondary onPress={close}/>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  </>;
}
