"use client";

import { useEffect, useState } from "react";
import { NOTIFICATIONS_ALLOWED, isNativeApp, nativeNotificationPermission, requestNativeNotifications } from "./native";

export type NotificationPermissionState = "default" | "granted" | "denied" | "unsupported";

const read = (): NotificationPermissionState => {
  if (isNativeApp()) return "default";
  return typeof Notification === "undefined" ? "unsupported" : Notification.permission;
};

// The notification permission (the browser's, or the iPhone app's), and a way to ask for it.
// Only used on pages shown after the store loads, never on the server.
export function useNotificationPermission() {
  const [permission, setPermission] = useState<NotificationPermissionState>(read);

  useEffect(() => {
    if (!isNativeApp()) return;
    let alive = true;
    void nativeNotificationPermission().then((p) => { if (alive) setPermission(p); });
    return () => { alive = false; };
  }, []);

  async function request(): Promise<NotificationPermissionState> {
    if (isNativeApp()) {
      const next = await requestNativeNotifications();
      setPermission(next);
      if (next === "granted") window.dispatchEvent(new Event(NOTIFICATIONS_ALLOWED));
      return next;
    }
    if (typeof Notification === "undefined") return "unsupported";
    const next = await Notification.requestPermission();
    setPermission(next);
    return next;
  }

  return { permission, request };
}
