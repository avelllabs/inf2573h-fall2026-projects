import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Tappable } from '@/components/Tappable';
import { Card, PixelButton, ScreenHeader } from '@/components/ui';
import { posthog } from '@/lib/posthog';
import { elapsedMs, ScanFailure, scanErrorCopy, scanGroceries, type ScanTiming } from '@/lib/scan';
import { isOutOfFridge } from '@/lib/scanStorage';
import { useScanStore } from '@/store/scanStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { pixelOr, themedStyles, useTheme } from '@/theme/theme';

export default function ScanScreen() {
  useTheme();
  const router = useRouter();
  const cameraRef = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const setResult = useScanStore((s) => s.setResult);
  const clear = useScanStore((s) => s.clear);
  const active = useRef(false);
  const generation = useRef(0);
  const scanController = useRef<AbortController | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [shutterPressed, setShutterPressed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const granted = permission?.granted ?? false;

  useFocusEffect(useCallback(() => {
    active.current = true;
    clear();
    setBusy(false);
    setMessage(null);
    return () => {
      active.current = false;
      generation.current += 1;
      scanController.current?.abort();
      scanController.current = null;
    };
  }, [clear]));

  async function read(uri: string, request: number, captureStarted?: number) {
    if (!active.current || generation.current !== request) return;
    const controller = new AbortController();
    scanController.current = controller;
    setBusy(true);
    setMessage(null);
    const started = performance.now();
    const timing: ScanTiming = { capture_ms: captureStarted === undefined ? undefined : elapsedMs(captureStarted) };
    try {
      const { source, items, scanId, route, fallback } = await scanGroceries(uri, controller.signal, timing);
      if (!active.current || generation.current !== request || controller.signal.aborted) return;
      posthog?.capture('scan_completed', {
        method: source,
        detected_as: source,
        engine: 'gemini',
        scan_input: route,
        scan_fallback: fallback ?? null,
        ...timing,
        ocr_ms: timing.ocr_ms ?? null,
        items_detected: items.length,
        items_out_of_fridge: items.filter((i) => isOutOfFridge(i.storage)).length,
        ms: elapsedMs(started),
        capture_to_list_ms: captureStarted === undefined ? null : elapsedMs(captureStarted),
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setResult(source, items, scanId, {
        started: captureStarted ?? started,
        navigationStarted: performance.now(),
        route,
        traceId: route === 'receipt_text' ? timing.text_trace_id : timing.image_trace_id,
      });
      router.push('/scan-review');
    } catch (e) {
      if (!active.current || generation.current !== request || controller.signal.aborted) return;
      const code = e instanceof ScanFailure ? e.code : 'failed';
      if (code === 'cancelled') return;
      posthog?.capture('scan_failed', { method: 'groceries', reason: code, ...timing, ms: elapsedMs(started) });
      setMessage(scanErrorCopy(code));
    } finally {
      if (scanController.current === controller) scanController.current = null;
      if (active.current && generation.current === request) setBusy(false);
    }
  }

  async function snap() {
    if (!cameraRef.current || busy) return;
    const captureStarted = performance.now();
    const request = ++generation.current;
    setBusy(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.8 });
      if (photo?.uri) await read(photo.uri, request, captureStarted);
    } catch {
      if (active.current && generation.current === request) setMessage(scanErrorCopy('failed'));
    } finally {
      if (active.current && generation.current === request) setBusy(false);
    }
  }

  async function pickPhoto() {
    if (busy) return;
    const request = ++generation.current;
    setBusy(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', quality: 0.8 });
      if (!result.canceled && result.assets[0]) await read(result.assets[0].uri, request);
    } catch {
      if (active.current && generation.current === request) setMessage(scanErrorCopy('failed'));
    } finally {
      if (active.current && generation.current === request) setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.body}>
        <ScreenHeader back title="Scan Groceries" />

        <View style={styles.viewport}>
          {granted ? (
            <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" onCameraReady={() => setCameraReady(true)} />
          ) : (
            <View style={styles.permission}>
              <Text style={styles.permissionTitle}>CAMERA IS OFF</Text>
              <Text style={styles.permissionBody}>FridgePal needs the camera to scan your receipts and groceries.</Text>
              {Platform.OS !== 'web' && permission && !permission.canAskAgain ? (
                <PixelButton label="Open settings" small onPress={() => Linking.openSettings()} />
              ) : (
                <PixelButton label="Allow camera" small onPress={requestPermission} />
              )}
            </View>
          )}
          {granted ? <View style={styles.frame} pointerEvents="none" /> : null}
          {busy ? (
            <Animated.View entering={FadeIn} style={styles.busy}>
              <ActivityIndicator color={colors.ink} />
              <Text style={styles.busyText}>SCANNING…</Text>
            </Animated.View>
          ) : null}
        </View>

        <Text style={styles.privacy}>We keep photos sent for AI scanning for 90 days.</Text>
        {message ? (
          <Animated.View entering={FadeIn}>
            <Card tone={colors.expiringBg} shadow="none" style={styles.message}>
              <Text style={styles.messageText} accessibilityLiveRegion="polite">
                {message}
              </Text>
            </Card>
          </Animated.View>
        ) : null}

        <View style={styles.actions}>
          <PixelButton label="From photos" tone="plain" small onPress={pickPhoto} disabled={busy} />
          <Tappable
            style={[styles.shutter, (!granted || !cameraReady || busy) && styles.shutterOff]}
            scaleTo={0.92}
            onPressIn={() => setShutterPressed(true)}
            onPressOut={() => setShutterPressed(false)}
            onPress={snap}
            disabled={!granted || !cameraReady || busy}
            accessibilityRole="button"
            accessibilityLabel="Take photo of receipt or groceries"
          >
            <View style={[styles.shutterInner, shutterPressed && styles.shutterInnerPressed]} />
          </Tappable>
          <Tappable style={styles.textLink} onPress={() => router.replace('/add')} accessibilityRole="button">
            <Text style={styles.textLinkText}>Quick add</Text>
          </Tappable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = themedStyles(() => ({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  body: {
    flex: 1,
    padding: 17,
    gap: 12,
  },
  viewport: {
    flex: 1,
    backgroundColor: colors.ink,
    borderWidth: 3,
    borderColor: colors.ink,
    overflow: 'hidden',
  },
  frame: {
    ...StyleSheet.absoluteFill,
    margin: 26,
    marginHorizontal: 44,
    borderWidth: 4,
    borderStyle: 'dashed',
    borderColor: colors.yellow,
  },
  permission: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
    backgroundColor: colors.paper,
  },
  permissionTitle: {
    fontFamily: fonts.pixel,
    fontSize: 10,
    color: colors.ink,
  },
  permissionBody: {
    fontFamily: fonts.hand,
    fontSize: 20,
    lineHeight: 21,
    textAlign: 'center',
    color: colors.ink,
  },
  busy: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: 'rgba(255, 246, 229, 0.9)',
  },
  busyText: {
    fontFamily: fonts.pixel,
    fontSize: 8,
    color: colors.ink,
  },
  hint: {
    fontFamily: fonts.hand,
    fontSize: 20,
    lineHeight: 21,
    textAlign: 'center',
    color: colors.ink,
  },
  privacy: {
    fontFamily: fonts.hand,
    fontSize: 16,
    lineHeight: 17,
    textAlign: 'center',
    color: colors.inkMuted,
  },
  message: {
    paddingVertical: 8,
  },
  messageText: {
    fontFamily: fonts.hand,
    fontSize: 19,
    color: colors.ink,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  shutter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: colors.ink,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterOff: {
    opacity: 0.4,
  },
  shutterInner: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: colors.white,
    borderWidth: 3,
    borderColor: colors.ink,
  },
  shutterInnerPressed: {
    backgroundColor: pixelOr('#E5E5E5', colors.shelf),
  },
  textLink: {
    minHeight: 44,
    minWidth: 96,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textLinkText: {
    fontFamily: fonts.hand,
    fontSize: 20,
    color: colors.ink,
    textDecorationLine: 'underline',
  },
}));
