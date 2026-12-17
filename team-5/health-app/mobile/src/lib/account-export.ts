import { accountRequest, assertRequestAccount } from './account-request';
import { isAccountSessionRetired } from './supabase';

const tables = new Set(['wellness_profiles', 'body_records', 'sleep_records', 'check_ins', 'plans', 'plan_versions', 'plan_item_schedule', 'plan_progress', 'workout_routines', 'workout_routine_versions', 'workout_sessions', 'workout_feedback', 'activities', 'meals', 'food_entries', 'custom_foods', 'nutrition_targets', 'nutrition_target_versions', 'shopping_batches', 'shopping_items', 'coach_turns', 'coach_proposals', 'reward_ledger', 'coach_sessions']);
type ExportCursor = { table: number; key: string };
type ExportRecord = { table: string; key: string; data: Record<string, unknown> };
type ExportPage = { version: 1; generated_at: string; snapshot_consistent: false; scope: 'public_business_data'; records: ExportRecord[]; next_cursor: ExportCursor | null; complete: boolean };
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const invalid = () => new Error('The data export could not be verified. No partial file was exported. Please retry.');
export async function assertExportAccount(account: Awaited<ReturnType<typeof accountRequest>>) {
  if (isAccountSessionRetired(account.userId)) throw invalid();
  await assertRequestAccount(account);
  if (isAccountSessionRetired(account.userId)) throw invalid();
}
function page(value: unknown, owner: string): ExportPage {
  if (!object(value) || value.version !== 1 || value.scope !== 'public_business_data' || value.snapshot_consistent !== false || typeof value.generated_at !== 'string' || !Number.isFinite(Date.parse(value.generated_at)) || typeof value.complete !== 'boolean' || !Array.isArray(value.records) || value.records.length > 100) throw invalid();
  for (const row of value.records) {
    if (!object(row) || typeof row.table !== 'string' || !tables.has(row.table) || typeof row.key !== 'string' || !row.key || row.key.length > 200 || !object(row.data) || row.data.user_id !== owner) throw invalid();
    if (['body_records', 'coach_turns', 'coach_sessions'].includes(row.table) && row.data.deleted_at != null) throw invalid();
  }
  const cursor = value.next_cursor;
  if (value.complete ? cursor !== null : !object(cursor) || !Number.isInteger(cursor.table) || Number(cursor.table) < 0 || Number(cursor.table) >= tables.size || typeof cursor.key !== 'string' || cursor.key.length > 200) throw invalid();
  return value as ExportPage;
}

/** Only returns a complete export. No data is logged, cached or sent to another service. */
export async function prepareAccountExport(expectedOwner: string, signal: AbortSignal, onProgress: (rows: number) => void = () => {}) {
  const account = await accountRequest();
  if (account.userId !== expectedOwner || isAccountSessionRetired(account.userId)) throw invalid();
  const records: ExportRecord[] = [], identities = new Set<string>();
  let cursor: ExportCursor | null = null, bytes = 0, startedAt = '';
  for (let pages = 0; pages < 1000; pages++) {
    signal.throwIfAborted();
    await assertExportAccount(account);
    const { data, error } = await account.db.rpc('export_account_data', { p_cursor: cursor, p_limit: 100 })
      .setHeader('Authorization', account.authorization).abortSignal(signal);
    signal.throwIfAborted();
    await assertExportAccount(account);
    if (error) throw new Error(error.code === '54000' ? 'A saved record is too large for this export. Contact the project administrator for a complete export.' : 'Could not load your export. Reconnect and try again.');
    const result = page(data, expectedOwner);
    startedAt ||= result.generated_at;
    for (const row of result.records) {
      const identity = `${row.table}:${row.key}`;
      if (identities.has(identity)) throw invalid();
      identities.add(identity);
      bytes += new TextEncoder().encode(JSON.stringify(row)).length;
      if (bytes > 32 * 1024 * 1024) throw new Error('This export exceeds the device limit. Contact the project administrator for a complete export. No partial file was exported.');
      records.push(row);
    }
    onProgress(records.length);
    if (result.complete) {
      signal.throwIfAborted();
      return { account, json: JSON.stringify({ version: 1, scope: 'public_business_data', owner_id: expectedOwner, started_at: startedAt, completed_at: result.generated_at, snapshot_consistent: false, records }) };
    }
    const next: ExportCursor = result.next_cursor!;
    if (!result.records.length || (cursor && (next.table < cursor.table || (next.table === cursor.table && next.key <= cursor.key)))) throw invalid();
    cursor = next;
  }
  throw new Error('This export exceeds the device limit. Contact the project administrator for a complete export. No partial file was exported.');
}
