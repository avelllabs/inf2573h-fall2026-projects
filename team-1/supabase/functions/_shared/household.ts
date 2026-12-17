import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

// Recipes and emails share the same database resolver as the mobile client.
export async function activeHouseholdFor(admin: SupabaseClient, userId: string): Promise<string | null> {
  const { data, error } = await admin.rpc('get_active_household', { target_user_id: userId });
  if (error) throw error;
  return data;
}
