import catalogue from '@/data/recipeCatalogue.json';
import type { FridgeItem } from '@/types/fridge';

// Only our known routes, in the currently selected fridge, can open from a reminder.
export function smartReminderDestination(data: Record<string, unknown>, householdId: string | null, items: FridgeItem[]) {
  if (data.kind !== 'smart-reminder') return null;
  if (data.householdId !== householdId) return '/' as const;
  const item = items.find((i) => i.id === data.itemId);
  if (!item) return '/' as const;
  const expiry = new Date(item.expiryDate);
  const bestBy = `${expiry.getFullYear()}-${String(expiry.getMonth() + 1).padStart(2, '0')}-${String(expiry.getDate()).padStart(2, '0')}`;
  if (data.expiryDate !== bestBy) return '/' as const;
  if (typeof data.recipeId === 'string' && catalogue.some((r) => r.id === data.recipeId)) {
    return { pathname: '/quest/[id]' as const, params: { id: data.recipeId } };
  }
  return { pathname: '/item/[id]' as const, params: { id: item.id } };
}
