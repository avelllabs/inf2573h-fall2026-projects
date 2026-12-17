import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { getReminderStatus, onReminderResync, recordReminderReceived, registerPushDevice, remindersSupported, resumeReminderWork, stopReminderWork, syncLocalReminders } from '../lib/notifications';

const MIN_GAP_MS = 10 * 60 * 1000;
const ROUTES = new Set(['/today', '/train', '/meals']);
const handledResponses = new Set<string>();
const MAX_HANDLED_RESPONSES = 32;

/**
 * Mounted once inside the signed-in app. Each foreground open reschedules local reminders
 * (moving the comeback nudge out) and refreshes the server's last-seen time for this device.
 */
export function ReminderSync({ account }: { account: string }) {
  const last = useRef(0);
  useEffect(() => {
    if (!remindersSupported) return;
    resumeReminderWork(account);
    let running = false, active = true, pending = false, retryTimer:ReturnType<typeof setTimeout>|undefined;
    let nativeToken:Notifications.DevicePushToken|undefined;
    last.current = 0;
    const run = (force = false) => {
      if (!active) return;
      if (running) { pending = pending || force; return; }
      const status=getReminderStatus(account),needsRetry=['error','unavailable','unknown','permission'].includes(status.push)||['error','unknown','permission'].includes(status.local);
      if (!force && Date.now() - last.current < (needsRetry?30000:MIN_GAP_MS)) return;
      running = true; last.current = Date.now();
      void syncLocalReminders(account).catch(() => {})
        .then(() => active ? registerPushDevice(account,undefined,nativeToken).catch(() => {}) : undefined)
        .finally(() => {
          running = false;if(!active)return;
          if(pending){pending=false;run(true);return;}
          const latest=getReminderStatus(account);
          if(latest.push==='error'||latest.push==='unavailable'||latest.local==='error'){
            clearTimeout(retryTimer);retryTimer=setTimeout(()=>{if(active&&AppState.currentState==='active')run();},60000);
          }
        });
    };
    run(true);
    const state = AppState.addEventListener('change', next => { if (next === 'active') run(); });
    const off = onReminderResync(() => run(true));
    const token = Notifications.addPushTokenListener(next => {
      if(!active||typeof next.data!=='string'||(next.type!=='ios'&&next.type!=='android'))return;
      if(nativeToken?.type===next.type&&nativeToken.data===next.data)return;
      // iOS emits this event after an explicit native-token fetch too. Consume
      // its payload: fetching another native token from here would emit again.
      nativeToken={type:next.type,data:next.data};
      run(true);
    });
    const received = Notifications.addNotificationReceivedListener(notification => {if(active)recordReminderReceived(account,notification.request.content.data??{});});
    const open = (response: Notifications.NotificationResponse | null) => {
      if (!active || !response) return;
      const { notification, actionIdentifier } = response;
      const { identifier, content } = notification.request;
      const owner = content.data?.account;
      recordReminderReceived(account,content.data??{});
      // A recurring identifier is not a delivery identity: later comeback taps must open too.
      const identity = JSON.stringify([owner, identifier, notification.date, actionIdentifier]);
      if (handledResponses.has(identity)) return;
      handledResponses.add(identity);
      if (handledResponses.size > MAX_HANDLED_RESPONSES) handledResponses.delete(handledResponses.values().next().value!);
      void Notifications.clearLastNotificationResponseAsync().catch(() => {});
      const url = content.data?.url;
      if (active && owner === account && Number.isFinite(notification.date) && typeof url === 'string' && ROUTES.has(url)) router.navigate(url as '/today');
    };
    void Notifications.getLastNotificationResponseAsync().then(open).catch(() => {});
    const tap = Notifications.addNotificationResponseReceivedListener(open);
    return () => { active = false; clearTimeout(retryTimer);state.remove(); off(); tap.remove();token.remove();received.remove();void stopReminderWork(account).catch(() => {}); };
  }, [account]);
  return null;
}
