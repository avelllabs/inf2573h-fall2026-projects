// Every scan photo, in the private scan-photos bucket under <user id>/<scan id>.jpg.
// Kept 90 days for scan evals, then removed by the sweep below (run after each scan).
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { decodeBase64 } from 'jsr:@std/encoding@1/base64';

export const BUCKET = 'scan-photos';
export const KEEP_DAYS = 90;
const SWEEP_BATCH = 100;

export async function savePhoto(admin: SupabaseClient, userId: string, scanId: string, base64: string, mimeType: string): Promise<string | null> {
  const path = `${userId}/${scanId}.${mimeType === 'image/png' ? 'png' : 'jpg'}`;
  const { error } = await admin.storage.from(BUCKET).upload(path, decodeBase64(base64), { contentType: mimeType });
  if (error) {
    // A previous attempt might have uploaded the same scan before its response was lost.
    if ('code' in error && ['Duplicate', 'ResourceAlreadyExists'].includes(String(error.code))) return path;
    console.error('scan photo not saved', error.status);
    return null;
  }
  return path;
}

export async function sweepOldPhotos(admin: SupabaseClient): Promise<void> {
  const cutoff = new Date(Date.now() - KEEP_DAYS * 86400000).toISOString();
  const { data } = await admin
    .from('photo_scans')
    .select('id, photo_path')
    .not('photo_path', 'is', null)
    .lt('created_at', cutoff)
    .limit(SWEEP_BATCH);
  if (!data?.length) return;
  const { error } = await admin.storage.from(BUCKET).remove(data.map((r) => r.photo_path as string));
  if (error) return console.error('scan photo sweep failed', error.status);
  await admin.from('photo_scans').update({ photo_path: null }).in('id', data.map((r) => r.id));
}

// Every photo of one person, for account deletion and "Delete my scan photos".
export async function removeUserPhotos(admin: SupabaseClient, userId: string): Promise<boolean> {
  for (;;) {
    const { data, error } = await admin.storage.from(BUCKET).list(userId, { limit: 100 });
    if (error) return false;
    if (!data?.length) break;
    const { error: removeError } = await admin.storage.from(BUCKET).remove(data.map((f) => `${userId}/${f.name}`));
    if (removeError) return false;
  }
  await admin.from('photo_scans').update({ photo_path: null }).eq('user_id', userId).not('photo_path', 'is', null);
  return true;
}
