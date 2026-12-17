import React, { useState } from 'react';
import { Modal, ScrollView, Text, View } from 'react-native';
import { useAppTheme } from '../theme';
import { Button } from './ui';
import { MotionPressable } from './MotionPressable';
import { HEALTH_PRIVACY_VERSION } from '../../../shared/health-privacy';

export function PrivacyNotice() {
  const { colors, styles } = useAppTheme();
  const [page, setPage] = useState<'terms' | 'privacy' | null>(null);
  return <>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
      {(['terms', 'privacy'] as const).map(value => <MotionPressable key={value} accessibilityRole="button" onPress={() => setPage(value)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={[styles.label, { textDecorationLine: 'underline' }]}>{value === 'terms' ? 'Terms of use' : 'Privacy & data'}</Text></MotionPressable>)}
    </View>
    <Modal visible={page !== null} transparent animationType="none" onRequestClose={() => setPage(null)}>
      <View style={{ flex: 1, backgroundColor: colors.scrim, padding: 20, justifyContent: 'center', alignItems: 'center' }}>
        <View accessibilityViewIsModal style={[styles.card, { width: '100%', maxWidth: 560, maxHeight: '85%' }]}>
          <Text accessibilityRole="header" style={styles.heroTitle}>{page === 'terms' ? 'Terms of use' : 'Privacy & data'}</Text>
          <ScrollView contentContainerStyle={{ gap: 16 }}>
            <Text style={styles.footnote}>Forme · {HEALTH_PRIVACY_VERSION}</Text>
            {page === 'terms' ? <>
              <Text style={styles.body}>Forme is an adult fitness planning and tracking project. It is not a medical service. AI suggestions can be incorrect; review the exercises, equipment and loads before confirming a plan.</Text>
              <Text style={styles.body}>You control what you record. A plan, a preview or a badge does not certify fitness or exercise safety. Do not use another person’s account or upload their private information without permission.</Text>
              <Text style={styles.body}>Features may change or be unavailable. You can stop using Forme and delete your account from Me → App & account. Accepting these terms does not opt you into optional health sharing or product analytics.</Text>
            </> : <>
              <Text style={styles.body}>Your account stores the training preferences, plans and records you explicitly save. The initial questionnaire asks for training context only. Optional body measurements and health details require a separate choice.</Text>
              <Text style={styles.body}>Forme sends messages you choose to send, relevant conversation history and plan drafts to the AI service. Sharing saved health context is a separate, default-off choice. Avoid entering health information in chat if you do not want to send it.</Text>
              <Text style={styles.body}>Turning off health sharing stops automatic inclusion of saved health context in future coach requests. It does not erase past messages or data already sent. Turning off optional health storage stops new body-detail, sleep and energy check-in entry in this app. Training plans and saved working sets remain available. Existing health records remain until you remove them or delete the account.</Text>
              <Text style={styles.body}>On iOS and Android, saved sign-in credentials, questionnaire drafts, workout drafts and pending workout feedback use encrypted device storage. Android backup and device-transfer rules exclude app files, preferences and databases. Unsynced data may be lost if you uninstall the app or lose the device.</Text>
              <Text style={styles.body}>On the web, your sign-in session and these drafts stay in page memory. Refreshing or closing the page requires signing in again and can discard unsynced drafts and feedback. Records already saved to your account remain available after you sign in.</Text>
              <Text style={styles.body}>Forme is not end-to-end encrypted. Its servers and the service providers processing your requests can access submitted content. AI providers may retain content for security or other processing under their policies; disabling AI health sharing or deleting your Forme account does not guarantee immediate deletion of those copies.</Text>
              <Text style={styles.body}>Favorites stay on this device and are separated by account. Device permissions and optional product analytics have their own controls. Account deletion removes owned application records and clears this device’s account drafts. Provider logs and backups have separate retention and deletion policies.</Text>
            </>}
          </ScrollView>
          <Button title="Done" onPress={() => setPage(null)} />
        </View>
      </View>
    </Modal>
  </>;
}
