import { create } from 'zustand';

import { isOutOfFridge, ScanStorage } from '@/lib/scanStorage';
import { FoodCategory, ItemSource } from '@/types/fridge';

// Hand-off between the scan camera and the review screen. Not persisted: a scan
// that isn't reviewed is simply dropped.

export interface ScanItem {
  key: string;
  name: string;
  category: FoodCategory;
  quantity: string;
  days: number;
  confidence: number;
  // Where it should be kept after shopping; counter and pantry items start unticked.
  storage: ScanStorage;
  storageTip: string | null;
  selected: boolean;
  // Set once the person changes the days, so picking a new type doesn't overwrite their choice.
  daysTouched: boolean;
  // What the scan first said; null for rows the person added themselves.
  original: { name: string; category: FoodCategory } | null;
}

export const LOW_CONFIDENCE = 0.6;

const CATEGORIES: FoodCategory[] = ['dairy', 'cheese', 'produce', 'meat', 'bread', 'egg', 'beverage', 'condiment', 'leftovers', 'other'];

export const DEFAULT_DAYS: Record<FoodCategory, number> = {
  dairy: 7,
  cheese: 14,
  produce: 5,
  meat: 2,
  bread: 5,
  egg: 21,
  beverage: 7,
  condiment: 60,
  leftovers: 3,
  other: 7,
};

export function toCategory(value: unknown): FoodCategory {
  return CATEGORIES.includes(value as FoodCategory) ? (value as FoodCategory) : 'other';
}

let counter = 0;
export function makeScanItem(input: {
  name: string;
  category: FoodCategory;
  quantity?: string;
  days?: number;
  confidence?: number;
  storage?: ScanStorage;
  storageTip?: string | null;
}): ScanItem {
  const confidence = input.confidence ?? 1;
  const storage = input.storage ?? 'fridge';
  return {
    key: `scan-${Date.now()}-${counter++}`,
    name: input.name,
    category: input.category,
    quantity: input.quantity || '1',
    days: Math.max(1, Math.round(input.days ?? DEFAULT_DAYS[input.category])),
    confidence,
    storage,
    storageTip: input.storageTip ?? null,
    // Unsure guesses and food that's better kept out of the fridge wait for the user to tick them,
    // so nothing is added silently.
    selected: confidence >= LOW_CONFIDENCE && !isOutOfFridge(storage),
    daysTouched: false,
    original: { name: input.name, category: input.category },
  };
}

// A low-confidence guess: shown with a CHECK tag and left unticked.
export function needsScanReview(item: ScanItem): boolean {
  return item.confidence < LOW_CONFIDENCE;
}

export type ScanSource = Extract<ItemSource, 'receipt' | 'photo'>;

interface ReviewTiming {
  started: number;
  route: 'receipt_text' | 'image';
  traceId?: string;
  navigationStarted: number;
}

interface ScanState {
  source: ScanSource;
  items: ScanItem[];
  // The haul function's row for this scan, so the review screen can save its answer key.
  scanId: string | null;
  reviewTiming: ReviewTiming | null;
  setResult: (source: ScanSource, items: ScanItem[], scanId?: string | null, timing?: ReviewTiming | null) => void;
  updateItem: (key: string, patch: Partial<ScanItem>) => void;
  setCategory: (key: string, category: FoodCategory) => void;
  addBlank: () => void;
  removeItem: (key: string) => void;
  clear: () => void;
}

export const useScanStore = create<ScanState>((set) => ({
  source: 'receipt',
  items: [],
  scanId: null,
  reviewTiming: null,
  setResult: (source, items, scanId = null, reviewTiming = null) => set({ source, items, scanId, reviewTiming }),
  updateItem: (key, patch) => set((s) => ({ items: s.items.map((i) => (i.key === key ? { ...i, ...patch } : i)) })),
  setCategory: (key, category) =>
    set((s) => ({
      items: s.items.map((i) =>
        i.key === key ? { ...i, category, days: i.daysTouched ? i.days : DEFAULT_DAYS[category] } : i
      ),
    })),
  addBlank: () =>
    set((s) => ({
      items: [...s.items, { ...makeScanItem({ name: '', category: 'other' }), selected: true, original: null }],
    })),
  removeItem: (key) => set((s) => ({ items: s.items.filter((i) => i.key !== key) })),
  clear: () => set({ items: [], scanId: null, reviewTiming: null }),
}));
