import React, { useState } from 'react';
import { Modal, ScrollView, Text, View } from 'react-native';
import type { Exercise } from '../../../shared/exercises';
import { useAppleDesign } from '../lib/apple-design';
import { useI18n } from '../lib/i18n';
import { typography, useAppTheme } from '../theme';
import { ExerciseMotionPlayer } from './ExerciseMotionPlayer';
import { Button } from './ui';

/** Read-only help: opening this guide never pauses, saves or changes the active workout. */
export function MovementGuideModal({ exercise, onClose }: { exercise: Exercise | null; onClose: () => void }) {
  const { styles, colors } = useAppTheme();
  const { language, t } = useI18n();
  const { reducedMotion } = useAppleDesign();
  const [figureVisible, setFigureVisible] = useState(true);
  const zh = language === 'zh';
  return <Modal visible={Boolean(exercise)} transparent animationType={reducedMotion ? 'none' : 'fade'} onShow={() => setFigureVisible(true)} onRequestClose={onClose}>
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 16, backgroundColor: colors.scrim }}>
      <View accessibilityViewIsModal onAccessibilityEscape={onClose} style={{ width: '100%', maxWidth: 540, maxHeight: '90%', backgroundColor: colors.card, borderRadius: 28, overflow: 'hidden' }}>
        <View style={{ padding: 20, paddingBottom: 8 }}><Text accessibilityRole="header" style={[styles.title, { fontFamily: typography.display, fontSize: 26, lineHeight: 32 }]}>{exercise ? zh ? exercise.nameZh : exercise.nameEn : ''}</Text></View>
        {exercise && <ScrollView key={exercise.id} showsVerticalScrollIndicator={false} scrollEventThrottle={100} onScroll={event => setFigureVisible(event.nativeEvent.contentOffset.y < 320)} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 20, gap: 16 }}>
          <ExerciseMotionPlayer key={exercise.id} exercise={exercise} zh={zh} autoLoop visible={figureVisible}/>
          {exercise.techniqueCues.map((cue, index) => <View key={index} style={{ flexDirection: 'row', gap: 12 }}><Text style={[styles.label, { color: colors.accent }]}>{index + 1}</Text><Text style={[styles.body, { flex: 1 }]}>{zh ? cue.zh : cue.en}</Text></View>)}
          {exercise.safetyCues[0] && <Text style={styles.footnote}>{zh ? exercise.safetyCues[0].zh : exercise.safetyCues[0].en}</Text>}
        </ScrollView>}
        <View style={{ padding: 20, paddingTop: 8 }}><Button title={t('Back to workout', '返回训练')} onPress={onClose}/></View>
      </View>
    </View>
  </Modal>;
}
