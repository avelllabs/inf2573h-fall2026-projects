import { supabase } from './supabase';

export class AccountRequestError extends Error {
  constructor(public code: 'SIGN_IN_REQUIRED' | 'ACCOUNT_CHANGED', message: string) { super(message); this.name = 'AccountRequestError'; }
}

/** Capture one account and token for the entire operation, including paginated reads.
 * Local session data only scopes the request; server authentication and RLS remain authoritative. */
export async function accountRequest() {
  if (!supabase) throw new Error('The service is not configured yet.');
  const { data, error } = await supabase.auth.getSession();
  const session = data.session;
  if (error || !session?.access_token || !session.user.id || session.user.is_anonymous) {
    throw new AccountRequestError('SIGN_IN_REQUIRED', 'Sign in again to access your plans and records.');
  }
  return { db: supabase, userId: session.user.id, authorization: `Bearer ${session.access_token}` };
}

/** Never display a late response or acknowledge a save in a different account. */
export async function assertRequestAccount(account: Awaited<ReturnType<typeof accountRequest>>) {
  const { data, error } = await account.db.auth.getSession();
  if (error || data.session?.user.id !== account.userId || data.session.user.is_anonymous) {
    throw new AccountRequestError('ACCOUNT_CHANGED', 'Your account changed. Reopen this page before continuing.');
  }
}
