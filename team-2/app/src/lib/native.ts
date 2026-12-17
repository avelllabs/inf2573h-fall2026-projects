"use client";

import { useSyncExternalStore } from "react";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { LocalNotifications } from "@capacitor/local-notifications";
import type { SupabaseClient } from "@supabase/supabase-js";
import { diffPending, planNotifications } from "./reminder-schedule";
import type { BloomData } from "./types";

// Bridges to the iPhone app (Capacitor shell around the live site). On the web, isNativeApp() is false
// and none of this runs. See docs/ios-xcode-install.md.

// Supabase sends Google sign-in back here; it must be listed in Supabase Auth → URL Configuration.
export const NATIVE_AUTH_REDIRECT = "bloom://auth-callback";

export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

// For rendering: false on the server and the first render, then whether this is the iPhone app,
// so server HTML and the first client render always match.
const noSubscribe = () => () => {};
export function useNativeApp(): boolean {
  return useSyncExternalStore(noSubscribe, isNativeApp, () => false);
}

// Sent when the person allows notifications, so waiting reminders get scheduled straight away
export const NOTIFICATIONS_ALLOWED = "bloom:notifications-allowed";

let bridged = false;

// Google refuses to sign in inside an app's web view, so the iPhone app opens Google in a Safari sheet.
// The PKCE verifier stays in this web view's storage, so the code is exchanged back here.
export async function signInWithGoogleNative(client: SupabaseClient): Promise<void> {
  const { data, error } = await client.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: NATIVE_AUTH_REDIRECT, skipBrowserRedirect: true },
  });
  if (error || !data?.url) throw new Error("Google sign-in could not be started. Please try again.");
  await Browser.open({ url: data.url, presentationStyle: "popover" });
}

// Hand the bloom://auth-callback?code=… back to the page as /?code=…, where Supabase's existing
// detectSessionInUrl handling finishes the sign-in, exactly as on the web.
export function authReturnPath(link: string): string | null {
  let url: URL;
  try { url = new URL(link); } catch { return null; }
  if (url.protocol !== "bloom:") return null;
  const params = new URLSearchParams(url.search);
  // Some providers return errors in the fragment
  new URLSearchParams(url.hash.replace(/^#/, "")).forEach((v, k) => { if (!params.has(k)) params.set(k, v); });
  if (!params.has("code") && !params.has("error") && !params.has("error_description")) return null;
  return `/?${params.toString()}`;
}

// Listen once for sign-in returns and notification taps.
// The same sign-in link can arrive more than once: Capacitor keeps a link until a listener is attached,
// and in Capacitor 8.5+ App.getLaunchUrl() returns the LAST link the app was opened with, not only a
// cold-start one. Handling a link reloads the page, so a memory kept only in the page would forget it
// and handle it again on every reload (seen on a device: 148 reloads after one Google sign-in).
// The memory therefore lives in sessionStorage, which survives reloads and is empty on a fresh launch.
// It stores a short hash of each link, never the link or its sign-in code.
const HANDLED_KEY = "bloom:v1:handled-links";
const LAUNCH_CHECKED_KEY = "bloom:v1:launch-url-checked";

type SessionLike = Pick<Storage, "getItem" | "setItem">;

function linkHash(link: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < link.length; i++) {
    h ^= link.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

// Remembers which sign-in links were handled, across page reloads within one app launch
export function createLinkMemory(storage: SessionLike | null) {
  const read = (): string[] => {
    try { return JSON.parse(storage?.getItem(HANDLED_KEY) ?? "[]") as string[]; } catch { return []; }
  };
  return {
    seen: (link: string) => read().includes(linkHash(link)),
    remember: (link: string) => {
      try { storage?.setItem(HANDLED_KEY, JSON.stringify([...read(), linkHash(link)].slice(-20))); } catch {}
    },
    // getLaunchUrl() only answers "what launched the app" on the first page load of a launch
    firstLoadOfLaunch: () => {
      try {
        if (storage?.getItem(LAUNCH_CHECKED_KEY)) return false;
        storage?.setItem(LAUNCH_CHECKED_KEY, "1");
        return true;
      } catch { return false; }
    },
  };
}

function session(): SessionLike | null {
  try { return window.sessionStorage; } catch { return null; }
}

function openAuthReturn(link: string | undefined): void {
  if (!link) return;
  const path = authReturnPath(link);
  if (!path) return;
  const memory = createLinkMemory(session());
  if (memory.seen(link)) return;
  memory.remember(link);
  void Browser.close().catch(() => {});
  window.location.assign(path);
}

export function startNativeBridge(): void {
  if (bridged || !isNativeApp()) return;
  bridged = true;
  void App.addListener("appUrlOpen", ({ url }) => openAuthReturn(url));
  if (createLinkMemory(session()).firstLoadOfLaunch()) {
    void App.getLaunchUrl().then((launch) => openAuthReturn(launch?.url)).catch(() => {});
  }
  void LocalNotifications.addListener("localNotificationActionPerformed", ({ notification }) => {
    const href = typeof notification.extra?.url === "string" ? notification.extra.url : "/today";
    if (href.startsWith("/") && !href.startsWith("//")) window.location.assign(href);
  });
}

export type NativePermission = "default" | "granted" | "denied";

const mapPermission = (display: string): NativePermission =>
  display === "granted" ? "granted" : display === "denied" ? "denied" : "default";

export async function nativeNotificationPermission(): Promise<NativePermission> {
  try { return mapPermission((await LocalNotifications.checkPermissions()).display); } catch { return "default"; }
}

export async function requestNativeNotifications(): Promise<NativePermission> {
  try { return mapPermission((await LocalNotifications.requestPermissions()).display); } catch { return "denied"; }
}

// Scheduled iPhone notifications for step reminders and the morning note, so they arrive with Bloom
// closed. Only notifications Bloom scheduled (extra.bloom) are touched. Runs one at a time so quick
// edits can't race each other. Pass null to clear them (signed out, demo).
let syncing: Promise<void> = Promise.resolve();

export function syncNativeReminders(data: BloomData | null): Promise<void> {
  if (!isNativeApp()) return Promise.resolve();
  syncing = syncing.then(() => syncNow(data)).catch(() => {});
  return syncing;
}

async function syncNow(data: BloomData | null): Promise<void> {
  // Never asks: the permission prompt only appears when the person sets a reminder (NotifyAsk)
  if ((await nativeNotificationPermission()) !== "granted") return;
  const { notifications } = await LocalNotifications.getPending();
  const owned = notifications
    .filter((n) => (n.extra as { bloom?: unknown } | undefined)?.bloom === 1)
    .map((n) => ({ id: n.id, key: (n.extra as { key?: string }).key }));
  const { cancel, schedule } = diffPending(data ? planNotifications(data) : [], owned);
  if (cancel.length) await LocalNotifications.cancel({ notifications: cancel.map((id) => ({ id })) });
  if (schedule.length) {
    await LocalNotifications.schedule({
      notifications: schedule.map((p) => ({
        id: p.id,
        title: p.title,
        body: p.body,
        schedule: { at: p.at, allowWhileIdle: true },
        extra: { bloom: 1, key: p.key, url: p.url, kind: p.kind },
      })),
    });
  }
}
