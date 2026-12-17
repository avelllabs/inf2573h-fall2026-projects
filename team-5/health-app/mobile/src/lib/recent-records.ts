import type { Activity, Meal } from './api';
import { recentInsightWindow } from './recent-insights';
import { supabase } from './supabase';

const PAGE_SIZE = 500;
const MAX_RECORDS_PER_TABLE = 10_000;
type RecordsClient = Pick<NonNullable<typeof supabase>, 'from'> & {
  auth: Pick<NonNullable<typeof supabase>['auth'], 'getSession'>;
};
type RecentRecords = { meals: Meal[]; activities: Activity[] };
type Cursor = { id: string; logged_at: string };

function assertCursor(row: Cursor) {
  // These database fields are interpolated into PostgREST's raw OR grammar.
  if (!row || typeof row.id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(row.id)
    || typeof row.logged_at !== 'string'
    || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(row.logged_at)
    || !Number.isFinite(Date.parse(row.logged_at))) {
    throw new Error('Recent records returned an invalid paging key. Please refresh.');
  }
}

/** Injecting the client keeps pagination testable without reading private records. */
export function createRecentRecordsLoader(client: RecordsClient | null) {
  return async function load(now = new Date()): Promise<RecentRecords> {
    // Capture both boundaries before any asynchronous work, including session hydration.
    const fixedNow = new Date(now.getTime());
    const { start } = recentInsightWindow(fixedNow);
    const startISO = start.toISOString();
    const throughISO = fixedNow.toISOString();
    if (!client) throw new Error('The service is not configured yet.');
    const session = await client.auth.getSession();
    if (session.error) throw new Error(session.error.message);
    const userId = session.data.session?.user.id;
    if (!userId) throw new Error('Sign in to load your recent records.');

    async function allPages<T extends Cursor>(table: 'meals' | 'activities'): Promise<T[]> {
      const rows: T[] = [];
      const seen = new Set<string>();
      let cursor: Cursor | undefined;
      for (;;) {
        let query = client!.from(table).select('*').eq('user_id', userId!)
          .gte('logged_at', startISO).lte('logged_at', throughISO)
          .order('logged_at', { ascending: true }).order('id', { ascending: true }).limit(PAGE_SIZE);
        if (cursor) {
          // Keep PostgreSQL's timestamp precision; converting a cursor to Date drops microseconds.
          query = query.or(`logged_at.gt."${cursor.logged_at}",and(logged_at.eq."${cursor.logged_at}",id.gt."${cursor.id}")`);
        }
        const { data, error } = await query;
        if (error) throw new Error(error.message);
        if (!Array.isArray(data)) throw new Error('Recent records could not be read. Please refresh.');
        if (!data.length) return rows;
        if (rows.length + data.length > MAX_RECORDS_PER_TABLE) {
          throw new Error('There are too many recent records to summarize reliably. Please try again later.');
        }
        for (const row of data as T[]) {
          assertCursor(row);
          if (seen.has(row.id)) throw new Error('Recent records changed while loading. Please refresh.');
          seen.add(row.id);
          rows.push(row);
        }
        cursor = rows[rows.length - 1];
        // Read until an empty page: a server may impose a lower row cap than PAGE_SIZE.
      }
    }

    const [meals, activities] = await Promise.all([allPages<Meal>('meals'), allPages<Activity>('activities')]);
    const current = await client.auth.getSession();
    if (current.error) throw new Error(current.error.message);
    if (current.data.session?.user.id !== userId) throw new Error('Your account changed. Please refresh your records.');
    return { meals, activities };
  };
}

/** All actual records in the last seven local calendar dates, through this fixed instant. */
export function loadRecentRecords(now = new Date()): Promise<RecentRecords> {
  return createRecentRecordsLoader(supabase)(now);
}
