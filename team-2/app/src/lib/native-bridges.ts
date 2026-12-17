"use client";

import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { base64ToFile } from "./native-media";
import type { CalendarEvent } from "./calendar";

// Bloom's own small iPhone plugins (Swift in app/ios/App/App, registered by BloomBridgeViewController).
// They only exist inside the iPhone app; callers check isNativeApp() first.

type CalendarPlugin = {
  isAvailable(): Promise<{ available: boolean }>;
  addEvent(event: { title: string; start: number; minutes: number; notes?: string; url?: string }): Promise<{ added: boolean }>;
};

type RecorderPlugin = {
  start(): Promise<void>;
  stop(): Promise<{ base64: string; mimeType: string; duration: number }>;
  cancel(): Promise<void>;
  addListener(event: "interrupted", listener: () => void): Promise<PluginListenerHandle>;
};

const BloomCalendar = registerPlugin<CalendarPlugin>("BloomCalendar");
const BloomRecorder = registerPlugin<RecorderPlugin>("BloomRecorder");

// iOS 17+ shows Apple's event editor without any calendar permission; older iOS keeps the .ics file
export async function nativeCalendarAvailable(): Promise<boolean> {
  try { return (await BloomCalendar.isAvailable()).available; } catch { return false; }
}

// Resolves true if the person tapped Add, false if they cancelled
export async function addToNativeCalendar(e: CalendarEvent, link?: string): Promise<boolean> {
  const { added } = await BloomCalendar.addEvent({ title: e.title, start: e.start.getTime(), minutes: e.minutes, notes: e.details, url: link });
  return added;
}

export const MIC_OFF = "Microphone access is off for Bloom. To record memos, open the iPhone's Settings → Apps → Bloom and turn on Microphone.";

export class MicDeniedError extends Error {}

export async function startNativeRecording(onInterrupted: () => void): Promise<() => void> {
  try {
    await BloomRecorder.start();
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (code === "denied") throw new MicDeniedError(MIC_OFF);
    throw new Error("Recording couldn't start. Try again in a moment.");
  }
  const handle = await BloomRecorder.addListener("interrupted", onInterrupted);
  return () => void handle.remove();
}

export async function stopNativeRecording(): Promise<{ blob: Blob; seconds: number }> {
  const { base64, mimeType, duration } = await BloomRecorder.stop();
  return { blob: base64ToFile(base64, "memo.m4a", mimeType), seconds: duration };
}

export function cancelNativeRecording(): void {
  void BloomRecorder.cancel().catch(() => {});
}
