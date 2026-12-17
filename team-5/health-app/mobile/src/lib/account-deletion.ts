import { FunctionsHttpError } from '@supabase/supabase-js';
import { accountRequest } from './account-request';
import { finishDeletedAccountCleanup } from './deleted-account-cleanup';

export class AccountDeletionError extends Error {
  constructor(public code: string, message: string) { super(message); this.name = 'AccountDeletionError'; }
}
type Account = { userId: string; authorization: string };
type Dependencies = {
  capture: () => Promise<Account>;
  currentAccount: () => Promise<string | null>;
  remove: (account: Account) => Promise<unknown>;
  cleanup: (account: string) => Promise<void>;
};
const unknownOutcome = () => new AccountDeletionError('ACCOUNT_DELETE_UNCONFIRMED', 'We could not confirm deletion. Reconnect and retry here. Your account may already have been deleted.');

/** One explicit intent keeps its original bearer token for an uncertain-response retry. */
export function createAccountDeletionOperation(expectedAccount: string, dependencies: Dependencies) {
  let account: Account | null = null;
  let deleted = false;
  let pending: Promise<void> | null = null;
  return {
    get deleted() { return deleted; },
    run(confirmation: string): Promise<void> {
      if (confirmation !== 'DELETE') return Promise.reject(new AccountDeletionError('CONFIRMATION_REQUIRED', 'Type DELETE to confirm.'));
      if (pending) return pending;
      pending = (async () => {
        if (!deleted) {
          if (!account) account = await dependencies.capture();
          if (!expectedAccount || account.userId !== expectedAccount || await dependencies.currentAccount() !== expectedAccount) {
            throw new AccountDeletionError('ACCOUNT_CHANGED', 'Your account changed. Close this page and reopen account settings.');
          }
          let result: unknown;
          try { result = await dependencies.remove(account); }
          catch (error) { throw error instanceof AccountDeletionError ? error : unknownOutcome(); }
          if (!result || typeof result !== 'object' || (result as Record<string, unknown>).deleted !== true || (result as Record<string, unknown>).user_id !== expectedAccount) throw unknownOutcome();
          deleted = true;
        }
        try { await dependencies.cleanup(expectedAccount); }
        catch { throw new AccountDeletionError('DEVICE_CLEANUP_PENDING', 'Your account has been deleted. Device cleanup could not finish. Retry cleanup to remove local drafts and reminders.'); }
      })().finally(() => { pending = null; });
      return pending;
    },
  };
}

export function accountDeletionOperation(expectedAccount: string) {
  let client: Awaited<ReturnType<typeof accountRequest>>['db'] | null = null;
  return createAccountDeletionOperation(expectedAccount, {
    async capture() { const captured = await accountRequest(); client = captured.db; return captured; },
    async currentAccount() { const result = await client!.auth.getSession(); if (result.error) throw new AccountDeletionError('SIGN_IN_REQUIRED', 'Sign in again before deleting your account.'); return result.data.session?.user.id ?? null; },
    async remove(account) {
      const { data, error } = await client!.functions.invoke('delete-account', { body: { confirmation: 'DELETE' }, headers: { Authorization: account.authorization }, timeout: 30000 });
      if (error) {
        let code = '';
        if (error instanceof FunctionsHttpError) {
          try { const body = await error.context.json(); code = typeof body.error === 'string' ? body.error : body.error?.code ?? body.code ?? ''; } catch { /* Unverified response stays uncertain. */ }
        }
        if (code === 'SIGN_IN_REQUIRED') throw new AccountDeletionError(code, 'Your session has expired. Sign in again to check your account before retrying deletion.');
        if (code === 'ACCOUNT_FILES_REMAIN') throw new AccountDeletionError(code, 'Your account could not be deleted because uploaded files still need to be removed. Contact support before retrying.');
        if (code === 'INVALID_DELETE_REQUEST') throw new AccountDeletionError(code, 'Deletion could not be requested. Close this page and try again.');
        throw unknownOutcome();
      }
      return data;
    },
    cleanup: finishDeletedAccountCleanup,
  });
}
