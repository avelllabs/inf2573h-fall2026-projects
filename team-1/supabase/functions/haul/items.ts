// Pure clean-up of what Gemini returns for a scan: names, categories, shelf life and where each item
// should be kept. No network or Deno APIs here so it can be unit-tested (items_test.ts).

export const CATEGORIES = ['dairy', 'cheese', 'produce', 'meat', 'bread', 'egg', 'beverage', 'condiment', 'leftovers', 'other'];
export const STORAGE = ['fridge', 'freezer', 'counter', 'pantry'] as const;
export type Storage = (typeof STORAGE)[number];

// Raw meat and leftovers spoil fast; a longer guess is only trusted when the name says it keeps
// (frozen, tinned, jarred, dried or cured).
const PERISHABLE = ['meat', 'leftovers'];
const MAX_FRESH_PERISHABLE_DAYS = 5;
export const KEEPS = /\b(frozen|canned|tinned|jarred|dried|cured)\b|\bin (oil|brine)\b/i;
// Categories that belong in the fridge (eggs too, as sold in North America). A counter or pantry
// word in the name ("honey ham", "garlic sausage") doesn't move them; only a can or jar does.
const COLD_CATEGORIES = ['dairy', 'cheese', 'meat', 'leftovers', 'egg'];
export const MAX_TIP = 60;

const FROZEN = /\b(frozen|ice cream|ice pops?|popsicles?)\b/;
// Prepared or opened forms of counter/pantry foods that do need the fridge ("potato salad",
// "cooked rice", "coffee creamer", "garlic butter", "fresh pasta").
const NEEDS_COLD =
  /\b(salad|dip|mashed|cooked|leftovers?|butter|milk|cream|creamer|yog(h)?urt|cheese|cold brew|iced|cut|soup|salsa|hummus|pesto|dressing|smoothie|juice|fresh (pasta|noodles))\b/;

interface StorageRule {
  match: RegExp;
  storage: Storage;
  tip: string;
  // Cans and jars are shelf-stable whatever is inside ("canned tuna").
  anyCategory?: boolean;
}

// Checked in order; the first match wins. Matched against the lowercased name with punctuation removed.
export const STORAGE_RULES: StorageRule[] = [
  { match: /\b(canned|tinned|jarred|cans? of|tins? of|jars? of)\b/, storage: 'pantry', tip: 'Unopened cans and jars keep in the pantry', anyCategory: true },
  { match: /\b(olive|vegetable|canola|sunflower|coconut|sesame|avocado|peanut|cooking) oil\b|^oil$/, storage: 'pantry', tip: 'Oils keep best in a cool, dark cupboard' },
  { match: /\bhoney\b/, storage: 'pantry', tip: 'Honey keeps for ages in the pantry' },
  { match: /\b(coffee|espresso)\b/, storage: 'pantry', tip: 'Keep coffee sealed in the pantry' },
  { match: /\b(chips|crisps|crackers|pretzels|popcorn)\b/, storage: 'pantry', tip: 'Snacks stay crisp in the pantry' },
  {
    match: /\b(rice|pasta|spaghetti|penne|macaroni|fusilli|noodles|quinoa|couscous|oats|oatmeal|cereal|granola|flour|sugar|lentils)\b/,
    storage: 'pantry',
    tip: 'Dry goods keep in the pantry',
  },
  {
    match: /\b(bread|loaf|bagels?|baguettes?|buns?|tortillas?|pitas?|croissants?|english muffins?)\b/,
    storage: 'counter',
    tip: 'Bread goes stale faster in the fridge',
  },
  { match: /\b(bananas?|plantains?)\b/, storage: 'counter', tip: 'Bananas ripen best on the counter' },
  { match: /\bpotato(e?s)?\b(?! (sauce|paste|puree))|\byams?\b/, storage: 'pantry', tip: 'Keep potatoes somewhere cool and dark' },
  { match: /(?<!\b(green|spring) )\bonions?\b|\bshallots?\b/, storage: 'pantry', tip: 'Onions keep cool and dry, apart from potatoes' },
  { match: /\bgarlic\b/, storage: 'pantry', tip: 'Garlic keeps best somewhere cool and dry' },
  { match: /\btomato(e?s)?\b(?! (sauce|paste|puree|passata))/, storage: 'counter', tip: 'Whole tomatoes taste best on the counter' },
  { match: /\bavocados?\b/, storage: 'counter', tip: 'Ripen avocados on the counter, then chill' },
];

export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Where an item should go right after shopping. Known counter/pantry foods are decided here rather
// than by the model; otherwise the model's answer is used, and anything missing defaults to the fridge.
export function decideStorage(
  name: string,
  category: string,
  modelStorage?: unknown,
  modelTip?: unknown
): { storage: Storage; storageTip: string | null } {
  const key = normalizeName(name);
  if (FROZEN.test(key)) return { storage: 'freezer', storageTip: null };
  if (!NEEDS_COLD.test(key)) {
    const cold = COLD_CATEGORIES.includes(category);
    const rule = STORAGE_RULES.find((r) => (r.anyCategory || !cold) && r.match.test(key));
    if (rule) return { storage: rule.storage, storageTip: rule.tip };
  }
  let storage: Storage = STORAGE.includes(modelStorage as Storage) ? (modelStorage as Storage) : 'fridge';
  // Raw meat and leftovers are never left out, whatever the model says.
  if ((storage === 'counter' || storage === 'pantry') && PERISHABLE.includes(category) && !KEEPS.test(name)) storage = 'fridge';
  if (storage === 'fridge' || storage === 'freezer') return { storage, storageTip: null };
  const tip = typeof modelTip === 'string' ? modelTip.trim().slice(0, MAX_TIP) : '';
  return { storage, storageTip: tip || (storage === 'counter' ? 'Keeps best on the counter' : 'Keeps best in the pantry') };
}

export interface HaulItem {
  name: string;
  category: string;
  quantity: string;
  days: number | null;
  confidence: number;
  storage: Storage;
  storage_tip: string | null;
}

export function cleanItem(entry: unknown): HaulItem | null {
  const r = (entry ?? {}) as {
    name?: string;
    category?: string;
    quantity?: string;
    days?: number;
    confidence?: number;
    storage?: string;
    storage_tip?: string;
  };
  const trimmed = String(r.name ?? '').trim().slice(0, 60);
  if (!trimmed) return null;
  const name = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  const category = CATEGORIES.includes(r.category ?? '') ? (r.category as string) : 'other';
  // Missing or nonsense shelf life falls back to the app's category default.
  let days: number | null = Number(r.days) > 0 ? Math.min(365, Math.round(Number(r.days))) : null;
  if (days !== null && PERISHABLE.includes(category) && !KEEPS.test(name) && days > MAX_FRESH_PERISHABLE_DAYS) days = null;
  const { storage, storageTip } = decideStorage(name, category, r.storage, r.storage_tip);
  return {
    name,
    category,
    quantity: String(r.quantity ?? '1').trim().slice(0, 30) || '1',
    days,
    confidence: Math.min(1, Math.max(0, Number(r.confidence) || 0)),
    storage,
    storage_tip: storageTip,
  };
}

export function cleanItems(raw: unknown): HaulItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(cleanItem).filter((i): i is HaulItem => i !== null).slice(0, 40);
}

// Reject the whole text result if a row is malformed so the app can retry the image.
export function cleanReceiptRows(raw: unknown): HaulItem[] {
  if (!Array.isArray(raw)) return [];
  const rows = [];
  for (const row of raw) {
    if (!Array.isArray(row) || row.length !== 7) return [];
    const [name, category, quantity, days, confidence, storage, storage_tip] = row;
    if (typeof name !== 'string' || !name.trim() || !CATEGORIES.includes(category) ||
        typeof quantity !== 'string' || !Number.isInteger(days) || !Number.isFinite(confidence) ||
        !STORAGE.includes(storage) || typeof storage_tip !== 'string') return [];
    rows.push({ name, category, quantity, days, confidence, storage, storage_tip });
  }
  return cleanItems(rows);
}
