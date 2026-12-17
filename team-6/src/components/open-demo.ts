'use client';
import { ENTERING_KEY } from './loading-screen';
import { jsonRequest } from './workspace';
import { DEMO_ACCOUNT, keys } from '@/lib/storage';

/** Signs in to the demo workspace and returns where to go. Always a fresh, full copy. */
export async function openDemo() {
  const data = await jsonRequest('/api/auth', {
    mode: 'sample',
    email: DEMO_ACCOUNT,
    password: 'demo',
  });
  localStorage.removeItem(keys.workspace(data.id));
  localStorage.setItem(keys.sample, 'yes');
  localStorage.setItem(keys.account, DEMO_ACCOUNT);
  try {
    sessionStorage.setItem(ENTERING_KEY, '1');
  } catch {}
  return data.url as string;
}
