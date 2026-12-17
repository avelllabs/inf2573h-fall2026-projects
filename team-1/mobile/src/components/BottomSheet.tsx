import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '@/theme/colors';
import { themedStyles } from '@/theme/theme';

type DismissSheet = (afterClose?: () => void) => void;

// The native modal owns the entire window. Only the panel moves; the backdrop stays fixed.
export function BottomSheet({ visible, onClose, children, backgroundColor = colors.background, closeLabel = 'Close sheet' }: {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode | ((dismiss: DismissSheet) => React.ReactNode);
  backgroundColor?: string;
  closeLabel?: string;
}) {
  const [presented, setPresented] = useState(visible);
  const afterClose = useRef<(() => void) | undefined>(undefined);
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const progress = useSharedValue(0);
  const drag = useSharedValue(0);
  const panelHeight = useSharedValue(height);

  const completeAction = useCallback(() => {
    const action = afterClose.current;
    afterClose.current = undefined;
    action?.();
  }, []);
  const finishDismissal = useCallback(() => {
    setPresented(false);
    if (Platform.OS !== 'ios') completeAction();
  }, [completeAction]);
  const dismiss: DismissSheet = useCallback((action) => {
    if (!visible) return;
    afterClose.current = action;
    onClose();
  }, [visible, onClose]);

  const open = useCallback(() => {
    drag.set(0);
    progress.set(withTiming(1, { duration: 320, easing: Easing.out(Easing.cubic) }));
  }, [drag, progress]);

  if (visible && !presented) setPresented(true);

  useEffect(() => {
    if (visible) {
      open();
    } else if (presented) {
      // Keep the modal mounted until both the panel and backdrop have finished dismissing.
      progress.set(withTiming(0, { duration: 220, easing: Easing.in(Easing.cubic) }, (finished) => {
        if (finished) runOnJS(finishDismissal)();
      }));
    }
  }, [visible, presented, open, progress, finishDismissal]);

  const pan = Gesture.Pan()
    .enabled(visible)
    .activeOffsetY(10)
    .failOffsetX([-20, 20])
    .onStart((event) => {
      cancelAnimation(drag);
      drag.set(Math.max(0, event.translationY));
    })
    .onUpdate((event) => { drag.set(Math.max(0, event.translationY)); })
    .onEnd((event) => {
      const distance = Math.max(drag.value, event.translationY);
      if (distance > Math.min(100, panelHeight.value * 0.3) || event.velocityY > 800) {
        runOnJS(onClose)();
      } else {
        drag.set(withSpring(0, { damping: 24, stiffness: 300 }));
      }
    })
    .onFinalize((_event, success) => {
      if (!success) drag.set(withSpring(0, { damping: 24, stiffness: 300 }));
    });

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: progress.value * (1 - Math.min(drag.value / panelHeight.value, 1)),
  }));
  const panelStyle = useAnimatedStyle(() => ({
    opacity: reducedMotion ? progress.value : 1,
    transform: [{ translateY: reducedMotion ? 0 : (1 - progress.value) * panelHeight.value + drag.value }],
  }));

  return (
    <Modal visible={presented} transparent animationType="none" presentationStyle="overFullScreen"
      statusBarTranslucent navigationBarTranslucent onShow={visible ? open : undefined} onDismiss={completeAction} onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.root}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={closeLabel} />
        </Animated.View>
        <GestureDetector gesture={pan}>
          <Animated.View accessibilityViewIsModal onAccessibilityEscape={onClose}
            onLayout={(event) => { panelHeight.set(event.nativeEvent.layout.height); }}
            style={[styles.panel, { backgroundColor, maxHeight: height - insets.top - 12 }, panelStyle]}>
            <View style={styles.handleArea}>
              <View style={styles.handle} />
            </View>
            <ScrollView pointerEvents={visible ? 'auto' : 'none'} bounces={false} keyboardShouldPersistTaps="handled" style={styles.content}>
              {/* eslint-disable-next-line react-hooks/refs -- The render prop binds event handlers; dismiss only accesses the ref when pressed. */}
              {typeof children === 'function' ? children(dismiss) : children}
              <View style={{ height: insets.bottom }} />
            </ScrollView>
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = themedStyles(() => ({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: 'rgba(43, 43, 58, 0.4)' },
  panel: { borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: 'hidden' },
  handleArea: { alignItems: 'center', paddingTop: 10, paddingBottom: 8 },
  handle: { width: 36, height: 5, borderRadius: 3, backgroundColor: colors.ink, opacity: 0.25 },
  content: { flexGrow: 0, flexShrink: 1 },
}));
