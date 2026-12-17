export type FoodCategory =
  | 'dairy'
  | 'cheese'
  | 'produce'
  | 'meat'
  | 'bread'
  | 'egg'
  | 'beverage'
  | 'condiment'
  | 'leftovers'
  | 'other';

export type FreshnessStatus = 'fresh' | 'expiring' | 'expired';

export type ItemOutcome = 'used' | 'tossed';

export type ItemSource = 'manual' | 'quick' | 'photo' | 'receipt' | 'barcode';

export type TossReason = 'forgot' | 'too_much' | 'went_off' | 'didnt_like';

export interface FridgeItem {
  id: string;
  name: string;
  category: FoodCategory;
  quantity: string; // free-form: "2", "half carton", "1 bag"
  addedDate: string; // ISO date
  expiryDate: string; // ISO date
  amountLeft?: number; // 0–1
  source?: ItemSource;
  addedBy?: string | null;
  claimedBy?: string | null;
}

export interface LoggedOutcome {
  id: string;
  name: string;
  category: FoodCategory;
  outcome: ItemOutcome;
  decidedDate: string; // ISO date
  xp?: number;
  // Days left when it was used or tossed; missing for events logged before this was recorded.
  daysLeft?: number | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function daysUntil(expiryDate: string, from: Date = new Date()): number {
  const expiry = new Date(expiryDate);
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const end = new Date(expiry.getFullYear(), expiry.getMonth(), expiry.getDate());
  return Math.round((end.getTime() - start.getTime()) / DAY_MS);
}

export function freshnessOf(expiryDate: string, from: Date = new Date()): FreshnessStatus {
  const days = daysUntil(expiryDate, from);
  if (days < 0) return 'expired';
  if (days <= 2) return 'expiring';
  return 'fresh';
}
