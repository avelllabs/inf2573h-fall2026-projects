import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { adminClient, emailSecret, json } from '../_shared/email.ts';
import { deliverSmartReminders } from './delivery.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const admin = adminClient();
  if (req.headers.get('x-reminder-secret') !== await emailSecret(admin)) return json({ error: 'unauthorized' }, 401);
  try {
    const result = await deliverSmartReminders(async (name, args) => {
      const { data, error } = await admin.rpc(name, args);
      if (error) throw error;
      return data;
    }, fetch, Deno.env.get('EXPO_ACCESS_TOKEN'));
    return json({ ok: true, ...result });
  } catch {
    // Do not log push tokens, user inventory, or credentials.
    console.error('[smart-reminders] delivery job failed');
    return json({ error: 'delivery_job_failed' }, 500);
  }
});
