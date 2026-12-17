// In-app account deletion (App Store requirement). Removes households where the
// caller is the only member, then deletes the auth user; every other row
// (profile, progress, memberships, events, quests) cascades from auth.users.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { adminClient, emailSecret, exitSurveyUrl, json, preflight, sendEmails } from '../_shared/email.ts';
import { accountDeleted } from '../_shared/messages.ts';
import { removeUserPhotos } from '../haul/photos.ts';

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const admin = adminClient();
  const token = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData.user) return json({ error: 'unauthorized' }, 401);
  const uid = userData.user.id;
  const email = userData.user.email;

  const { data: memberships, error: memberError } = await admin
    .from('household_members')
    .select('household_id')
    .eq('user_id', uid);
  if (memberError) return json({ error: 'server_error' }, 500);

  for (const { household_id } of memberships ?? []) {
    const { count, error } = await admin
      .from('household_members')
      .select('user_id', { count: 'exact', head: true })
      .eq('household_id', household_id);
    if (error) return json({ error: 'server_error' }, 500);
    if ((count ?? 0) <= 1) {
      const { error: deleteError } = await admin.from('households').delete().eq('id', household_id);
      if (deleteError) return json({ error: 'server_error' }, 500);
    }
  }

  // Scan photos live in storage, which doesn't cascade from auth.users.
  if (!(await removeUserPhotos(admin, uid))) return json({ error: 'server_error' }, 500);

  const { error: authError } = await admin.auth.admin.deleteUser(uid);
  if (authError) return json({ error: 'server_error' }, 500);

  // Confirmation is the last email this address gets from FridgePal; failures don't undo the deletion.
  // Its one-question survey is anonymous: the nonce isn't tied to the (now deleted) account.
  if (email) {
    try {
      const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
      const bye = accountDeleted(await exitSurveyUrl(await emailSecret(admin), nonce));
      await sendEmails([{ to: email, subject: bye.subject, html: bye.html, text: bye.text }]);
    } catch {
      // ignore
    }
  }
  return json({ ok: true });
});
