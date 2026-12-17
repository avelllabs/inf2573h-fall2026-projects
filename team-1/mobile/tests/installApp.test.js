import { expect, mock, test } from 'bun:test';

mock.module('react-native', () => ({ Platform: { OS: 'web' } }));
mock.module('../src/lib/posthog.ts', () => ({ posthog: null }));
const { detectInstallWay } = await import('../src/lib/installApp.ts');

const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';
const android = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36';

test('each browser gets the install route it supports', () => {
  expect(detectInstallWay(iphone, 5, false)).toBe('ios');
  expect(detectInstallWay(iphone + ' Instagram 300', 5, false)).toBe('open-safari');
  expect(detectInstallWay(mac, 5, false)).toBe('ios'); // iPad
  expect(detectInstallWay(mac, 0, false)).toBe('mac-safari');
  expect(detectInstallWay(android, 5, true)).toBe('prompt');
  expect(detectInstallWay(android, 5, false)).toBe('none');
});
