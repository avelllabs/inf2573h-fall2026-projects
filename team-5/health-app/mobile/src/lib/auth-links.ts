import 'react-native-url-polyfill/auto';

// Keep this exact native destination aligned with the Supabase redirect allowlist.
export const AUTH_EMAIL_REDIRECT = 'vibe5://sign-in';
export type AuthReturnNotice = 'returned' | 'expired' | 'error';
const invalidReturn = '/sign-in?confirmation=error';
const callbackKeys = ['access_token', 'refresh_token', 'code', 'token', 'token_hash', 'error', 'error_code', 'error_description', 'type'];

export function authReturnNotice(value: unknown): AuthReturnNotice | null {
  return value === 'returned' || value === 'expired' || value === 'error' ? value : null;
}

function parameters(path: string) {
  const query = path.indexOf('?'), hash = path.indexOf('#');
  return [new URLSearchParams(query < 0 || (hash >= 0 && query > hash) ? '' : path.slice(query + 1, hash < 0 ? undefined : hash)),
    new URLSearchParams(hash < 0 ? '' : path.slice(hash + 1))];
}

function noticeFrom(parts: URLSearchParams[]): AuthReturnNotice {
  const codes = parts.flatMap(part => part.getAll('error_code'));
  if (codes.length === 1 && codes[0] === 'otp_expired') return 'expired';
  if (parts.some(part => ['error', 'error_code', 'error_description'].some(key => part.has(key)))) return 'error';
  const notice = parts.flatMap(part => part.getAll('confirmation'));
  return notice.length === 1 ? authReturnNotice(notice[0]) ?? 'error' : notice.length ? 'error' : 'returned';
}

/** Route only a static notice. A bearer URL is never evidence of an authenticated account. */
export function nativeAuthReturnPath(path: string): string | null {
  if (path.length > 16384 || /[\u0000-\u001f\u007f]/.test(path)) return invalidReturn;
  try {
    const native = /^vibe5:\/\/sign-in\/?(?:[?#]|$)/.test(path);
    const relative = /^\/sign-in\/?(?:[?#]|$)/.test(path);
    const parts = parameters(path);
    const hasCallback = parts.some(part => callbackKeys.some(key => part.has(key)) || part.has('confirmation'));
    if (!native && !relative) return hasCallback ? invalidReturn : null;
    if (relative && !hasCallback && !path.includes('?') && !path.includes('#')) return null;
    return `/sign-in?confirmation=${noticeFrom(parts)}`;
  } catch {
    return invalidReturn;
  }
}

/** Web is a development surface; discard callback credentials even on an unexpected route. */
export function webAuthReturnPath(href: string): string | null {
  try {
    if (href.length > 16384) return invalidReturn;
    const url = new URL(href);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    const parts = parameters(href);
    if (!parts.some(part => callbackKeys.some(key => part.has(key)) || part.has('confirmation'))) return null;
    return /^\/sign-in\/?$/.test(url.pathname)
      ? `/sign-in?confirmation=${noticeFrom(parts)}`
      : url.pathname.startsWith('//') ? '/' : url.pathname;
  } catch {
    return null;
  }
}

export function cleanWebAuthReturn() {
  if (typeof window === 'undefined' || !window.location?.href || !window.history?.replaceState) return;
  const path = webAuthReturnPath(window.location.href);
  if (!path || `${window.location.pathname}${window.location.search}${window.location.hash}` === path) return;
  try { window.history.replaceState(window.history.state, '', path); } catch { /* URL tokens remain inert if browser history is unavailable. */ }
}

export function readWebAuthNotice(): AuthReturnNotice | null {
  if (typeof window === 'undefined' || !window.location?.href) return null;
  const path = webAuthReturnPath(window.location.href);
  return path?.startsWith('/sign-in?confirmation=') ? authReturnNotice(path.split('=')[1]) : null;
}

export function watchWebAuthReturns(onChange?: () => void) {
  if (typeof window === 'undefined' || !window.location?.href || !window.addEventListener) return () => {};
  cleanWebAuthReturn();
  const changed = () => { cleanWebAuthReturn(); onChange?.(); };
  window.addEventListener('hashchange', changed);
  window.addEventListener('popstate', changed);
  return () => {
    window.removeEventListener('hashchange', changed);
    window.removeEventListener('popstate', changed);
  };
}
