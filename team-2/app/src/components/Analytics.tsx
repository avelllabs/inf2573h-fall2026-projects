"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import posthog from "posthog-js/no-external";
import { useBloom } from "@/lib/store";
import { ANY_STATE_PAGES, SIGNED_OUT_PAGES, analyticsPath, demoAnalyticsPath, sanitizeAnalyticsEvent } from "@/lib/analytics";
import { captureTaskEvent, setTaskAnalyticsOwner } from "@/lib/task-analytics";
import { stopReplay, syncReplay } from "@/lib/session-replay";
import { replayAttribute } from "@/lib/replay-privacy";
import { AnalyticsIdentity } from "@/lib/analytics-identity";
import { isNativeApp } from "@/lib/native";

let initialized = false;
const identity = new AnalyticsIdentity();

function connectAnalytics(): boolean {
  if (initialized) return true;
  const key = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;
  if (!key || !host) return false;
  posthog.init(key, {
    api_host: host,
    persistence: "memory",
    disable_persistence: true,
    // Do not accumulate a fresh anonymous alias on the same person after every reload.
    reuseAnonymousId: true,
    person_profiles: "identified_only",
    autocapture: false,
    capture_pageview: false,
    capture_pageleave: false,
    disable_session_recording: true,
    session_recording: {
      // Participants are informed that replay includes their written content and ordinary inputs.
      // Passwords and explicit private regions remain masked.
      maskAllInputs: false,
      maskInputOptions: { password: true },
      maskTextSelector: "[data-replay-private]",
      maskAllElementAttributes: false,
      maskAttributeFn: replayAttribute,
      inlineStylesheet: true,
      slimDOMOptions: { script: true, comment: true },
      blockSelector: "img, video, audio, canvas, iframe, object, embed, input[type='hidden'], input[type='file']",
      captureJsonLd: false,
      recordHeaders: false,
      recordBody: false,
      recordCrossOriginIframes: false,
      collectFonts: false,
      captureCanvas: { recordCanvas: false },
      // Keep only redacted route URLs; never network headers, bodies, or queries.
      maskCapturedNetworkRequestFn: (request) => {
        try { const url = new URL(request.name); return { name: url.origin + analyticsPath(url.pathname), duration: 0, startTime: 0, entryType: "navigation" }; }
        catch { return null; }
      },
    },
    disable_surveys: true,
    // Replay needs project remote config. Flag evaluation and other products stay disabled.
    advanced_disable_feature_flags: true,
    advanced_disable_feature_flags_on_first_load: true,
    disable_product_tours: true,
    disable_web_experiments: true,
    disable_conversations: true,
    enable_recording_console_log: false,
    disable_capture_url_hashes: true,
    disable_external_dependency_loading: true,
    capture_performance: false,
    capture_exceptions: false,
    capture_heatmaps: false,
    capture_dead_clicks: false,
    save_referrer: false,
    save_campaign_params: false,
    ip: false,
    request_batching: false,
    disable_compression: true,
    before_send: sanitizeAnalyticsEvent,
  });
  // Lets PostHog filter iPhone-app testers from browser testers
  posthog.register({ app_platform: isNativeApp() ? "ios-app" : "web" });
  initialized = true;
  return true;
}

export function Analytics() {
  const pathname = usePathname();
  const { authReady, authUser, ready, profile, data } = useBloom();
  const captured = useRef<string | null>(null);

  useEffect(() => {
    if (!authReady || !connectAnalytics()) {
      if (initialized) stopReplay();
      setTaskAnalyticsOwner(null);
      return;
    }
    const mode = authUser ? "account" : profile ? "demo" : "signed_out";
    if (posthog.get_property("$user_id") !== authUser?.id) stopReplay();
    const { changed, canCapture } = identity.sync(posthog, authUser, mode);
    setTaskAnalyticsOwner(canCapture ? authUser?.id ?? (profile && !profile.cloud ? "demo" : null) : null);
    syncReplay(canCapture && ready && profile?.id === authUser?.id ? authUser?.id ?? null : null);
    if (changed) captured.current = null;
    // Identify as soon as Auth resolves, but wait for the matching garden before tracking its pages.
    if (!canCapture || !ready || (authUser && profile?.id !== authUser.id) || (!authUser && profile?.cloud)) return;
    // Ignore pages that are about to redirect while authentication changes. Signed out, only the entry/sign-in page
    // and the "New to Bloom?" introduction count; the privacy policy and connector consent count in either state.
    const signedOutPage = SIGNED_OUT_PAGES.has(pathname);
    if (!ANY_STATE_PAGES.has(pathname) && ((!profile && !signedOutPage) || (profile && signedOutPage))) return;
    const basePath = analyticsPath(pathname);
    const path = mode === "demo" ? demoAnalyticsPath(pathname) : basePath;
    if (captured.current === pathname) return;
    captured.current = pathname;
    if (pathname === "/garden") captureTaskEvent("garden_viewed", {});
    if (basePath === "/garden/:idea") {
      const idea = data.ideas.find((item) => pathname === `/garden/${item.id}`);
      if (idea) captureTaskEvent("idea_opened", { idea_id: idea.id, idea_status: idea.status });
    }
    posthog.capture("$pageview", {
      page_path: path,
      $current_url: window.location.origin + path,
      session_mode: mode,
    });
  }, [authReady, authUser, ready, pathname, profile, data]);

  return null;
}
