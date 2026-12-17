export const statusText = {
  ready: ['Ready when you are', 'The message is ready. Tap once to send it to your demo phone.'],
  sending: ['Sending encouragement', 'Your request is in progress. Keep this page open.'],
  accepted: ['Accepted by the push service', 'The service accepted your message. Check delivery status for its next update.'],
  pending: ['Delivery is pending', 'The service is still processing this message. Check again in a moment.'],
  provider_delivered: ['Handed to Apple or Google', 'The push provider confirmed handoff. Look at your phone to confirm it appeared.'],
  failed: ['The message could not be delivered', 'Check that reminders are enabled on your phone, then try a new message when ready.'],
  unknown: ['Delivery is not confirmed', 'This request is saved. Check its status before sending anything else.'],
};
export const errors = {
  BUSY: 'A request is already in progress. Wait for its result before sending again.',
  EXPIRED: 'This demo control has expired. Ask for a new control before sending again.',
  CONTROL_UNAVAILABLE: 'This control or its linked phone is unavailable. Check the setup before trying again.',
  RATE_LIMITED: 'The service is limiting requests. Wait a minute, then check delivery status.',
  LOCAL_STATE_UNAVAILABLE: 'The local request record could not be saved. Close this page and check the control setup.',
  CHECK_FIRST: 'A request is already waiting for confirmation. Check delivery status first.',
  COOLDOWN: 'Please allow one minute between messages.',
  UNCONFIRMED: 'The connection did not confirm the outcome. Your saved request will not be sent again automatically.',
  NOT_SENT: 'Send your first encouragement to see its delivery status.',
};

export function mountControl(document, fetchImpl = fetch, clock = Date.now, interval = setInterval) {
  const byId = id => document.getElementById(id);
  let csrf = ''; let state = null; let busy = false; let receivedAt = clock();
  let reconnect = false;
  function render() {
    if (!state) return;
    const expired = state.expired || clock() >= Date.parse(state.expiresAt);
    const seconds = Math.max(0, state.cooldownSeconds - Math.floor((clock() - receivedAt) / 1000));
    const [title, copy] = expired ? ['Demo control expired', errors.EXPIRED] : statusText[state.status] ?? statusText.unknown;
    byId('status-title').textContent = title;
    byId('status-copy').textContent = copy;
    byId('status-dot').className = `status-dot${expired || state.status === 'failed' ? ' error' : ['accepted', 'provider_delivered'].includes(state.status) ? ' success' : ''}`;
    byId('send').disabled = busy || expired || ['unknown', 'pending', 'sending'].includes(state.status) || seconds > 0 || Boolean(state.notice === 'LOCAL_STATE_UNAVAILABLE');
    byId('send-label').textContent = busy ? 'Please wait…' : seconds > 0 ? `Ready in ${seconds}s` : 'Send encouragement';
    byId('check').disabled = busy || expired || !state.canCheck;
    byId('count').textContent = state.sendCount ? `${state.sendCount} request${state.sendCount === 1 ? '' : 's'} from this control` : 'No requests yet';
    byId('expiry').textContent = expired ? 'Control expired' : `Available until ${new Date(state.expiresAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`;
    byId('feedback').textContent = errors[state.notice] ?? '';
    byId('feedback').hidden = !byId('feedback').textContent;
  }
  async function refresh() {
    const response = await fetchImpl('/api/state', { cache: 'no-store' });
    if (!response.ok) throw new Error('LOCAL_UNAVAILABLE');
    const result = await response.json();
    csrf = result.csrf; state = result.state; receivedAt = clock(); reconnect = false;
    byId('check').textContent = 'Check delivery status'; render();
  }
  async function action(actionName) {
    if (busy) return;
    busy = true; render();
    try {
      if (reconnect) { await refresh(); return; }
      const response = await fetchImpl('/api/action', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forme-CSRF': csrf },
        body: JSON.stringify({ action: actionName }),
      });
      const result = await response.json();
      if (!result.state) throw new Error('LOCAL_UNAVAILABLE');
      state = result.state; receivedAt = clock();
      if (!response.ok) state.notice = result.error;
    } catch {
      reconnect = true;
      if (state) state = { ...state, status: 'unknown', canSend: false, notice: 'UNCONFIRMED' };
      byId('check').textContent = 'Reconnect to control';
    } finally { busy = false; render(); if (reconnect) byId('check').disabled = false; }
  }
  byId('send').addEventListener('click', () => action('send'));
  byId('check').addEventListener('click', () => action('status'));
  const ready = refresh().catch(() => {
    reconnect = true;
    byId('status-title').textContent = 'Local control is unavailable';
    byId('status-copy').textContent = 'Open the Forme shortcut again, then reconnect here.';
    byId('send-label').textContent = 'Send encouragement';
    byId('check').textContent = 'Reconnect to control'; byId('check').disabled = false;
  });
  const timer = interval(render, 1000); // Only updates the clock; never sends or polls.
  return { ready, action, timer };
}
if (typeof document !== 'undefined') mountControl(document);
