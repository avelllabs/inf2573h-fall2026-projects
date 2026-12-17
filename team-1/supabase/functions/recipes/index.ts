import { activeHouseholdFor } from '../_shared/household.ts';
// Quick "rescue" recipes from Gemini (free tier), built from the caller's whole fridge, with every
// recipe using at least one item that's about to expire. Only food names and days left are sent to
// Google. A household keeps its last batch until a later day brings newly urgent food (that's the
// only automatic regeneration); "new ideas" ({refresh: true}) is capped at 3 a day per household.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { adminClient, json, preflight } from '../_shared/email.ts';
import { GeminiError, geminiJson, geminiStatus } from '../_shared/gemini.ts';

const DAY = 24 * 60 * 60 * 1000;
const MAX_ITEMS = 40;
const URGENT_DAYS = 3;
const MAX_MINUTES = 20;
const REFRESHES_PER_DAY = 3;

interface Item {
  id: string;
  name: string;
  category: string;
  best_by: string;
}

export interface Recipe {
  id: string;
  title: string;
  minutes: number;
  difficulty: string;
  itemIds: string[];
  pantry: string[];
  steps: string[];
}

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    recipes: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING' },
          minutes: { type: 'INTEGER' },
          difficulty: { type: 'STRING', enum: ['easiest', 'easy', 'medium'] },
          uses: { type: 'ARRAY', items: { type: 'INTEGER' } },
          pantry: { type: 'ARRAY', items: { type: 'STRING' } },
          steps: { type: 'ARRAY', items: { type: 'STRING' } },
        },
        required: ['title', 'minutes', 'difficulty', 'uses', 'pantry', 'steps'],
      },
    },
  },
  required: ['recipes'],
};

async function sha(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

const daysLeft = (bestBy: string) => Math.round((new Date(`${bestBy}T00:00:00Z`).getTime() - Date.now()) / DAY);

function prompt(items: Item[]): string {
  const hasUrgent = items.some((i) => daysLeft(i.best_by) <= URGENT_DAYS);
  const list = items
    .map((item, i) => {
      const d = daysLeft(item.best_by);
      return `${i}. ${item.name} (${item.category}, ${d < 0 ? 'past its date' : d === 0 ? 'use today' : `${d} day${d === 1 ? '' : 's'} left`})`;
    })
    .join('\n');
  return `You suggest quick rescue recipes for a food-waste app. The goal is using up food before it goes off, with minimal cooking.

Everything in the fridge, most urgent first:
${list}

Write 3 different recipes. Rules:
- Each takes ${MAX_MINUTES} minutes or less, start to finish, for a beginner home cook.
- Each uses at least 2 of the items above. List them in "uses" by their number.${
    hasUrgent ? `\n- Each must use at least one item with ${URGENT_DAYS} days or fewer left. Fresher items can fill out the meal.` : ''
  }
- Saving more food is better, but only use items that genuinely belong in the dish. Never add an item just to raise the count (no fruit in a savoury omelet).
- Beyond those items, only use common pantry staples (oil, salt, pepper, butter, garlic, onion, rice, pasta, bread, spices, soy sauce, stock, flour, sugar). Put the staples in "pantry".
- 3 to 6 short, plain steps. No headings, numbering or emojis.
- Title: 2 to 4 words, fun but clear.
- Do not use an item that is past its date unless it is a hard cheese, condiment or similar long-lasting food. Never suggest eating anything that might be spoiled.`;
}

async function generate(items: Item[]): Promise<Recipe[] | { error: GeminiError }> {
  const answer = await geminiJson([{ text: prompt(items) }], SCHEMA, 0.8, 'recipes');
  if ('error' in answer) return answer;
  const parsed = answer.data as { recipes?: unknown[] };

  // Keep only recipes that are quick, reference real items, rescue something urgent and have usable steps.
  const urgent = new Set(items.flatMap((item, i) => (daysLeft(item.best_by) <= URGENT_DAYS ? [i] : [])));
  const recipes: (Recipe & { urgentCount: number })[] = [];
  for (const raw of parsed.recipes ?? []) {
    const r = raw as { title?: string; minutes?: number; difficulty?: string; uses?: number[]; pantry?: string[]; steps?: string[] };
    const uses = [...new Set((r.uses ?? []).filter((i) => Number.isInteger(i) && i >= 0 && i < items.length))];
    const steps = (r.steps ?? []).map((s) => String(s).trim()).filter(Boolean).slice(0, 6);
    const minutes = Math.round(Number(r.minutes));
    const urgentCount = uses.filter((i) => urgent.has(i)).length;
    if (!r.title || uses.length < 2 || steps.length < 2 || !(minutes > 0 && minutes <= MAX_MINUTES)) continue;
    if (urgent.size > 0 && urgentCount === 0) continue;
    const itemIds = uses.map((i) => items[i].id);
    recipes.push({
      id: `ai-${(await sha(`${r.title}:${itemIds.join(',')}`)).slice(0, 8)}`,
      title: String(r.title).trim().slice(0, 32).toUpperCase(),
      minutes,
      difficulty: ['easiest', 'easy', 'medium'].includes(r.difficulty ?? '') ? r.difficulty! : 'easy',
      itemIds,
      pantry: (r.pantry ?? []).map((p) => String(p).trim().toLowerCase()).filter(Boolean).slice(0, 6),
      steps: steps.map((s) => s.slice(0, 140)),
      urgentCount,
    });
  }
  // Recipes that save the most food come first; ties go to the one rescuing more urgent items.
  recipes.sort((a, b) => b.itemIds.length - a.itemIds.length || b.urgentCount - a.urgentCount);
  return recipes.length ? recipes.map(({ urgentCount: _, ...r }) => r) : { error: 'bad_output' };
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const admin = adminClient();
  const token = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
  const { data: auth } = await admin.auth.getUser(token);
  const user = auth?.user;
  if (!user) return json({ error: 'unauthorized' }, 401);
  const body = await req.json().catch(() => ({}));
  const refresh = body?.refresh === true;

  const householdId = await activeHouseholdFor(admin, user.id);
  if (body.householdId && body.householdId !== householdId) return json({ error: 'household_changed' }, 409);
  if (!householdId) return json({ recipes: [], cached: false });

  const { data: items } = await admin
    .from('items')
    .select('id, name, category, best_by')
    .eq('household_id', householdId)
    .eq('status', 'active')
    .order('best_by')
    .limit(MAX_ITEMS);
  if (!items || items.length < 2) return json({ recipes: [], cached: false });

  const today = localDay(body?.today);
  const urgentIds = (items as Item[]).filter((i) => daysLeft(i.best_by) <= URGENT_DAYS).map((i) => i.id).sort();

  const { count: refreshesToday } = await admin
    .from('recipe_cache')
    .select('id', { count: 'exact', head: true })
    .eq('household_id', householdId)
    .eq('trigger', 'refresh')
    .eq('day', today);
  const refreshesLeft = Math.max(0, REFRESHES_PER_DAY - (refreshesToday ?? 0));

  if (refresh) {
    if (refreshesLeft === 0) return json({ error: 'refresh_limit', refreshesLeft: 0 }, 429);
  } else {
    // Opening the Recipes tab never regenerates by itself. The last batch stands until a later day
    // brings food close to its date that the last batch didn't know was urgent.
    const { data: last } = await admin
      .from('recipe_cache')
      .select('recipes, day, urgent_ids')
      .eq('household_id', householdId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (last) {
      const known = new Set<string>(last.urgent_ids ?? []);
      const newlyUrgent = urgentIds.some((id) => !known.has(id));
      if (!(last.day < today && newlyUrgent)) return json({ recipes: last.recipes, cached: true, refreshesLeft });
    }
  }

  const result = await generate(items as Item[]);
  if ('error' in result) return json({ error: result.error, refreshesLeft }, geminiStatus(result.error));
  const key = await sha(`${items.map((i) => i.id).sort().join(',')}:${today}`);
  await admin.from('recipe_cache').insert({
    household_id: householdId,
    key,
    recipes: result,
    trigger: refresh ? 'refresh' : 'auto',
    day: today,
    urgent_ids: urgentIds,
  });
  return json({ recipes: result, cached: false, refreshesLeft: refresh ? refreshesLeft - 1 : refreshesLeft });
});

// The caller's local date (YYYY-MM-DD), so "the next day" follows their clock. Anything missing,
// malformed or more than a day away from UTC falls back to the UTC date.
function localDay(value: unknown): string {
  const utc = new Date().toISOString().slice(0, 10);
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return utc;
  const gap = Math.abs(new Date(`${value}T00:00:00Z`).getTime() - new Date(`${utc}T00:00:00Z`).getTime());
  return gap <= DAY ? value : utc;
}
