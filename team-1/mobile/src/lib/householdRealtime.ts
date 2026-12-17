import type { SupabaseClient } from '@supabase/supabase-js';

// Events are invalidations. Never merge their (possibly partial) row payloads.
export function subscribeToHousehold(
  client: SupabaseClient,
  householdId: string,
  refresh: () => Promise<unknown>,
  connection: (connected: boolean) => void,
) {
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let fetching = false;
  let dirty = false;
  const schedule = () => {
    if (disposed) return;
    dirty = true;
    if (timer || fetching) return;
    timer = setTimeout(async () => {
      timer = undefined;
      if (disposed) return;
      dirty = false;
      fetching = true;
      try { await refresh(); }
      finally {
        fetching = false;
        if (dirty) schedule();
      }
    }, 180);
  };
  const channel = client.channel(`inventory:${householdId}`)
    .on('postgres_changes', {
      event: '*', schema: 'public', table: 'household_inventory_versions',
      filter: `household_id=eq.${householdId}`,
    }, schedule)
    .subscribe((status) => {
      if (disposed) return;
      connection(status === 'SUBSCRIBED');
      // Fetch on every subscription/reconnection to close the initial-load gap.
      if (status === 'SUBSCRIBED') schedule();
    });
  return () => {
    disposed = true;
    if (timer) clearTimeout(timer);
    void client.removeChannel(channel);
  };
}
