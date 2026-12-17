import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as Crypto from 'expo-crypto';
import { assertExportAccount } from './account-export';
import type { prepareAccountExport } from './account-export';

const activeFiles = new Set<string>();
const folder = () => new Directory(Paths.cache, 'forme-account-exports-v1');
/** Only this dedicated cache is eligible for cleanup; never touch other app files. */
export function clearTemporaryAccountExports() {
  if (Platform.OS === 'web') return;
  const directory = folder();
  if (!directory.exists) return;
  for (const file of directory.list()) if (file instanceof File && /^forme-data-[0-9]+(?:-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?\.json$/i.test(file.name) && !activeFiles.has(file.uri)) file.delete();
}

export async function saveAccountExport(result: Awaited<ReturnType<typeof prepareAccountExport>>, signal: AbortSignal) {
  await assertExportAccount(result.account);
  signal.throwIfAborted();
  const name = `forme-data-${Date.now()}-${Crypto.randomUUID()}.json`;
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([result.json], { type: 'application/json;charset=utf-8' }));
    let link: HTMLAnchorElement | undefined;
    try { link = document.createElement('a'); link.href = url; link.download = name; document.body.appendChild(link); link.click(); }
    finally { link?.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
    return;
  }
  if (!await Sharing.isAvailableAsync()) throw new Error('File sharing is unavailable on this device. Please try again on a supported device.');
  await assertExportAccount(result.account);
  signal.throwIfAborted();
  clearTemporaryAccountExports();
  const directory = folder();
  directory.create({ idempotent: true });
  const file = new File(directory, name);
  activeFiles.add(file.uri);
  const remove = () => { if (file.exists) file.delete(); };
  const abort = () => { try { remove(); } catch { /* Retry in finally and on the next export. */ } };
  signal.addEventListener('abort', abort, { once: true });
  try {
    file.create(); file.write(result.json);
    await assertExportAccount(result.account);
    signal.throwIfAborted();
    await Sharing.shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: 'Save your Forme data' });
    signal.throwIfAborted();
    await assertExportAccount(result.account);
  } finally {
    signal.removeEventListener('abort', abort);
    activeFiles.delete(file.uri);
    remove();
  }
}
