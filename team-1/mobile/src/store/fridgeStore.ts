import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { startOfWeek } from '@/lib/gamification';
import { notify } from '@/lib/confirm';
import { posthog } from '@/lib/posthog';
import { AiRecipe, fetchAiRecipes } from '@/lib/recipes';
import { supabase } from '@/lib/supabase';
import { useScanStore } from '@/store/scanStore';
import { useAuthStore } from '@/store/authStore';
import {
  daysUntil,
  FoodCategory,
  FridgeItem,
  ItemOutcome,
  ItemSource,
  LoggedOutcome,
  TossReason,
} from '@/types/fridge';
import type { Tables, TablesInsert } from '@/types/supabase';

function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export interface Progress {
  xp: number;
  level: number;
  streakDays: number;
  streakFreezes: number;
  lastRescueDate: string | null;
}

export interface Member {
  userId: string;
  displayName: string;
}

export interface Household {
  id: string;
  name: string;
  inviteCode: string;
  members: Member[];
}

export interface HouseEvent {
  id: string;
  userId: string;
  kind: 'used' | 'tossed' | 'half';
  xp: number;
  itemName: string;
  category: FoodCategory;
  createdAt: string;
}

export interface ShoppingItem {
  id: string;
  name: string;
  checked: boolean;
}

export interface QuestCompletion {
  questId: string;
  completedOn: string;
  createdAt: string;
}

type NewItem = Omit<FridgeItem, 'id' | 'addedDate'>;

interface FridgeState {
  liveConnected: boolean;
  ownerUserId: string | null;
  memberships: { id: string; name: string; starter: boolean }[];
  loadStatus: 'idle' | 'loading' | 'ready' | 'error';
  syncError: string | null;
  switching: boolean;
  pendingWrites: number;
  items: FridgeItem[];
  log: LoggedOutcome[];
  householdId: string | null;
  household: Household | null;
  houseEvents: HouseEvent[];
  progress: Progress | null;
  profile: {
    displayName: string | null;
    onboarded: boolean;
    emailRecap: boolean;
    emailTips: boolean;
    emailReminders: boolean;
    referralCode: string | null;
  } | null;
  questCompletions: QuestCompletion[];
  aiRecipes: AiRecipe[];
  aiRecipesStatus: 'idle' | 'loading' | 'error' | 'limit';
  // "New ideas" left today for this household; null until the server has said.
  aiRefreshesLeft: number | null;
  shopping: ShoppingItem[];
  claimedCount: number;
  receiptAdds: number;
  hydrated: boolean;
  setHydrated: () => void;
  syncFromServer: () => Promise<boolean>;
  selectHousehold: (id: string) => Promise<string | null>;
  refreshProgress: () => Promise<void>;
  resetLocal: () => void;
  addItem: (input: NewItem) => void;
  addItems: (inputs: NewItem[]) => Promise<boolean>;
  removeItem: (id: string) => void;
  resolveItem: (id: string, outcome: ItemOutcome, reason?: TossReason) => Promise<boolean>;
  markHalfLeft: (id: string) => Promise<boolean>;
  setAmountLeft: (id: string, amount: number) => Promise<boolean>;
  updateItem: (id: string, patch: { name?: string; expiryDate?: string; category?: FoodCategory }) => Promise<boolean>;
  claimItem: (id: string, claim: boolean) => void;
  completeQuest: (questId: string, itemIds: string[]) => Promise<{ ok: boolean; xp: number }>;
  loadAiRecipes: (refresh?: boolean) => Promise<void>;
  addShopping: (name: string) => void;
  toggleShopping: (id: string) => void;
  removeShopping: (ids: string[]) => void;
  markOnboarded: (persona?: string) => void;
  setEmailPrefs: (patch: { emailRecap?: boolean; emailTips?: boolean; emailReminders?: boolean }) => void;
  joinHousehold: (code: string) => Promise<string | null>;
  loadDemoData: () => void;
  clearAll: () => void;
}

function demoItems(): FridgeItem[] {
  const today = new Date();
  const iso = (offsetDays: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() + offsetDays);
    return d.toISOString();
  };
  return [
    { id: makeId(), name: 'Block cheddar', category: 'cheese', quantity: '1 block', addedDate: iso(-18), expiryDate: iso(-1) },
    { id: makeId(), name: 'Cottage cheese', category: 'dairy', quantity: 'half tub', addedDate: iso(-10), expiryDate: iso(1) },
    { id: makeId(), name: 'Apples', category: 'produce', quantity: '6 lb bag', addedDate: iso(-14), expiryDate: iso(2) },
    { id: makeId(), name: 'Half & half', category: 'dairy', quantity: '1 carton', addedDate: iso(-6), expiryDate: iso(0) },
    { id: makeId(), name: 'Grapes', category: 'produce', quantity: '1 bunch', addedDate: iso(-3), expiryDate: iso(3) },
    { id: makeId(), name: 'Leftover soup', category: 'leftovers', quantity: '2 servings', addedDate: iso(-1), expiryDate: iso(2) },
    { id: makeId(), name: 'Eggs', category: 'egg', quantity: '8 left', addedDate: iso(-5), expiryDate: iso(14) },
    { id: makeId(), name: 'Sourdough', category: 'bread', quantity: '1 loaf', addedDate: iso(-2), expiryDate: iso(4) },
    { id: makeId(), name: 'Whole milk', category: 'dairy', quantity: '1 gallon', addedDate: iso(-4), expiryDate: iso(5) },
    { id: makeId(), name: 'Greek yogurt', category: 'dairy', quantity: '4-pack', addedDate: iso(-6), expiryDate: iso(8) },
    { id: makeId(), name: 'Butter', category: 'dairy', quantity: '1 stick', addedDate: iso(-20), expiryDate: iso(21) },
    { id: makeId(), name: 'Mozzarella', category: 'cheese', quantity: '8 oz ball', addedDate: iso(-5), expiryDate: iso(6) },
    { id: makeId(), name: 'Bananas', category: 'produce', quantity: '5', addedDate: iso(-4), expiryDate: iso(0) },
    { id: makeId(), name: 'Spinach', category: 'produce', quantity: '1 bag', addedDate: iso(-3), expiryDate: iso(1) },
    { id: makeId(), name: 'Carrots', category: 'produce', quantity: '2 lb bag', addedDate: iso(-7), expiryDate: iso(12) },
    { id: makeId(), name: 'Tomatoes', category: 'produce', quantity: '4', addedDate: iso(-2), expiryDate: iso(3) },
    { id: makeId(), name: 'Chicken breast', category: 'meat', quantity: '2 lb pack', addedDate: iso(-1), expiryDate: iso(1) },
    { id: makeId(), name: 'Bacon', category: 'meat', quantity: '1 pack', addedDate: iso(-8), expiryDate: iso(4) },
    { id: makeId(), name: 'Bagels', category: 'bread', quantity: '6-pack', addedDate: iso(-3), expiryDate: iso(2) },
    { id: makeId(), name: 'Orange juice', category: 'beverage', quantity: 'half carton', addedDate: iso(-6), expiryDate: iso(0) },
    { id: makeId(), name: 'Ketchup', category: 'condiment', quantity: '1 bottle', addedDate: iso(-40), expiryDate: iso(90) },
    { id: makeId(), name: 'Leftover pasta', category: 'leftovers', quantity: '1 serving', addedDate: iso(0), expiryDate: iso(3) },
  ];
}

function toBestBy(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Local noon keeps the calendar day stable when the date is read back in any timezone.
function fromBestBy(bestBy: string): string {
  const [y, m, d] = bestBy.split('-').map(Number);
  return new Date(y, m - 1, d, 12).toISOString();
}

function rowToItem(row: Tables<'items'>): FridgeItem {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    quantity: row.quantity ?? '1',
    addedDate: row.created_at,
    expiryDate: fromBestBy(row.best_by),
    amountLeft: Number(row.amount_left),
    source: row.source,
    addedBy: row.added_by,
    claimedBy: row.claimed_by,
  };
}

function toInsert(item: NewItem | FridgeItem, householdId: string): TablesInsert<'items'> {
  return {
    household_id: householdId,
    name: item.name.slice(0, 80),
    category: item.category,
    quantity: item.quantity,
    best_by: toBestBy(item.expiryDate),
    source: item.source ?? 'manual',
  };
}

function rowToProgress(row: Tables<'user_progress'>): Progress {
  return {
    xp: row.xp,
    level: row.level,
    streakDays: row.streak_days,
    streakFreezes: row.streak_freezes,
    lastRescueDate: row.last_rescue_date,
  };
}

// Returns the client only when there is a signed-in user with a known household to write to.
function remote(householdId: string | null) {
  if (!supabase || !householdId || !useAuthStore.getState().session) return null;
  return supabase;
}

function currentUserId(): string | null {
  return useAuthStore.getState().session?.user.id ?? null;
}

// Words that describe a food rather than name it, so "Large eggs" and "Free-range eggs" both reduce to "egg".
const DESCRIPTORS = new Set(['large', 'small', 'medium', 'organic', 'fresh', 'free', 'range', 'whole', 'baby', 'frozen', 'pack', 'the', 'and', 'with']);

function foodWords(name: string): Set<string> {
  return new Set(
    name
      .toLowerCase()
      .split(/[^a-z]+/)
      .map((w) => w.replace(/(es|s)$/, ''))
      .filter((w) => w.length >= 3 && !DESCRIPTORS.has(w))
  );
}

// Same type and at least one shared food word: likely another batch of something already in the fridge.
function sameFood(a: { name: string; category: FoodCategory }, b: { name: string; category: FoodCategory }): boolean {
  if (a.category !== b.category) return false;
  const words = foodWords(b.name);
  return [...foodWords(a.name)].some((w) => words.has(w));
}

// Analytics only: notes when someone restocks a food before finishing what they already have.
function trackNewBatches(added: NewItem[], existing: FridgeItem[]) {
  for (const item of added) {
    const batches = existing.filter((e) => sameFood(item, e));
    if (batches.length === 0) continue;
    const oldestDays = Math.min(...batches.map((b) => daysUntil(b.expiryDate)));
    posthog?.capture('batch_added', {
      category: item.category,
      source: item.source ?? 'manual',
      existing_batches: batches.length,
      days_left_on_oldest: oldestDays,
      oldest_expired: oldestDays < 0,
    });
  }
}

function notifyFailure(action: string) {
  notify("Couldn't sync", `We couldn't ${action}. Check your connection and try again.`);
}

const EMPTY_ACCOUNT = {
  liveConnected: false,
  ownerUserId: null as string | null,
  memberships: [] as { id: string; name: string; starter: boolean }[],
  loadStatus: 'idle' as 'idle' | 'loading' | 'ready' | 'error',
  syncError: null as string | null,
  switching: false,
  pendingWrites: 0,
  items: [] as FridgeItem[],
  log: [] as LoggedOutcome[],
  householdId: null,
  household: null,
  houseEvents: [] as HouseEvent[],
  progress: null,
  profile: null,
  questCompletions: [] as QuestCompletion[],
  aiRecipes: [] as AiRecipe[],
  aiRecipesStatus: 'idle' as const,
  aiRefreshesLeft: null as number | null,
  shopping: [] as ShoppingItem[],
  claimedCount: 0,
  receiptAdds: 0,
};

export const useFridgeStore = create<FridgeState>()(
  persist(
    (set, get) => {
      // Every async callback belongs to one account/household generation.
      let generation = 0;
      let request = 0;
      let writeRevision = 0;
      let refreshQueued = false;
      let syncPromise: Promise<boolean> | null = null;
      let syncGeneration = -1;
      const scope = () => {
        const version = generation;
        const uid = currentUserId();
        const hid = get().householdId;
        const valid = () => generation === version && currentUserId() === uid && get().householdId === hid;
        const guardedSet: typeof set = (update) => { if (valid()) set(update); };
        return { valid, set: guardedSet };
      };
      const canEdit = () => !supabase || (!!currentUserId() && get().ownerUserId === currentUserId()
        && get().loadStatus === 'ready' && !get().switching);
      const trackWrite = <T,>(operation: () => T): T => {
        const version = generation;
        writeRevision++;
        set({ pendingWrites: get().pendingWrites + 1 });
        const finish = () => {
          if (version !== generation) return;
          writeRevision++;
          set({ pendingWrites: Math.max(0, get().pendingWrites - 1) });
          if (!get().pendingWrites && refreshQueued) {
            refreshQueued = false;
            void get().syncFromServer();
          }
        };
        try {
          const result = operation();
          if (result && typeof (result as unknown as PromiseLike<unknown>).then === 'function') {
            return Promise.resolve(result).finally(finish) as T;
          }
          finish();
          return result;
        } catch (error) { finish(); throw error; }
      };
      const changeHousehold = async (value: string, joining: boolean): Promise<string | null> => {
        const uid = currentUserId();
        if (!supabase || !uid) return 'Sign in to share a fridge.';
        if (get().switching) return 'A fridge switch is already in progress.';
        if (get().pendingWrites) return 'Wait for your changes to finish saving, then try again.';
        generation++;
        request++;
        const version = generation;
        const valid = () => version === generation && uid === currentUserId();
        // Keep membership choices, but never show inventory from the previous fridge.
        set({ switching: true, liveConnected: false, loadStatus: 'loading', syncError: null,
          items: [], log: [], houseEvents: [], shopping: [], aiRecipes: [], aiRecipesStatus: 'idle', aiRefreshesLeft: null });
        try {
          const result = joining
            ? await supabase.rpc('join_household', { code: value })
            : await supabase.rpc('set_active_household', { target_household_id: value });
          if (!valid()) return 'Your account changed. Try again.';
          if (result.error) throw result.error;
          set({ householdId: result.data, household: null, switching: false });
          const loaded = await get().syncFromServer();
          return loaded ? null : get().syncError ?? "Couldn't load this fridge. Try again.";
        } catch (error) {
          if (!valid()) return 'Your account changed. Try again.';
          const message = error instanceof Error ? error.message : (error as { message?: string })?.message ?? 'Check your connection and try again.';
          const friendly = message.includes('invalid invite code') ? "That code doesn't match a fridge." : message;
          set({ switching: false, loadStatus: 'error', syncError: friendly });
          return friendly;
        }
      };
      const actions: FridgeState = {
      ...EMPTY_ACCOUNT,
      hydrated: false,
      setHydrated: () => set({ hydrated: true }),

      syncFromServer: async () => {
        const uid = currentUserId();
        if (!supabase || !uid || get().switching) return false;
        if (get().ownerUserId !== uid) {
          generation++;
          set({ ...EMPTY_ACCOUNT, ownerUserId: uid });
        }
        if (get().pendingWrites) { refreshQueued = true; return false; }
        const token = ++request;
        const version = generation;
        const revision = writeRevision;
        const valid = () => token === request && version === generation && currentUserId() === uid;
        const client = supabase;
        set({ loadStatus: get().loadStatus === 'ready' ? 'ready' : 'loading', syncError: null });
        try {
          const { data: selected, error: settingError } = await client.rpc('get_active_household');
          if (settingError || !selected) throw settingError ?? new Error('No active fridge.');
          if (!valid()) return false;
          const householdId = selected;
          if (get().householdId !== householdId) {
            set({ householdId, household: null, loadStatus: 'loading', items: [], log: [], houseEvents: [], shopping: [], aiRecipes: [], aiRecipesStatus: 'idle', aiRefreshesLeft: null });
          }

          const fetchItems = () =>
            client.from('items').select('*').eq('household_id', householdId).eq('status', 'active').order('best_by');

          const itemsRes = await fetchItems();
          if (itemsRes.error) throw itemsRes.error;

          const lastWeekStart = startOfWeek();
          lastWeekStart.setDate(lastWeekStart.getDate() - 7);

          const [householdRes, membersRes, myEventsRes, houseEventsRes, progressRes, profileRes, questsRes, shoppingRes, claimedRes, receiptRes, membershipsRes] =
            await Promise.all([
              client.from('households').select('id, name, invite_code').eq('id', householdId).single(),
              client.from('household_members').select('user_id').eq('household_id', householdId),
              client
                .from('item_events')
                .select('id, kind, xp, days_left, created_at, items(name, category)')
                .eq('user_id', uid)
                .eq('household_id', householdId)
                .in('kind', ['used', 'tossed'])
                .order('created_at', { ascending: false })
                .limit(500),
              client
                .from('item_events')
                .select('id, user_id, kind, xp, created_at, items(name, category)')
                .eq('household_id', householdId)
                .gte('created_at', lastWeekStart.toISOString())
                .order('created_at', { ascending: false })
                .limit(300),
              client.from('user_progress').select('*').eq('user_id', uid).maybeSingle(),
              client.from('profiles').select('display_name, onboarded_at, email_recap, email_tips, email_reminders, referral_code').eq('id', uid).maybeSingle(),
              client.from('quest_completions').select('quest_id, completed_on, created_at').eq('user_id', uid).order('created_at', { ascending: false }).limit(200),
              client.from('shopping_items').select('id, name, checked').eq('household_id', householdId).order('created_at'),
              client.from('items').select('id', { count: 'exact', head: true }).eq('claimed_by', uid).eq('household_id', householdId),
              client.from('items').select('id', { count: 'exact', head: true }).eq('added_by', uid).eq('source', 'receipt').eq('household_id', householdId),
              client.from('household_members').select('household_id, households(id, name, created_by)').eq('user_id', uid).order('joined_at'),
            ]);

          const firstError = [householdRes, membersRes, myEventsRes, houseEventsRes, progressRes, profileRes, questsRes, shoppingRes, claimedRes, receiptRes, membershipsRes].find((r) => r.error);
          if (firstError) throw firstError.error;

          const memberIds = (membersRes.data ?? []).map((m) => m.user_id);
          const namesRes = await client.from('profiles').select('id, display_name').in('id', memberIds);
          if (namesRes.error) throw namesRes.error;
          if (!valid()) return false;
          // An optimistic write started during this fetch: retry after it settles.
          if (revision !== writeRevision || get().pendingWrites) {
            if (get().pendingWrites) { refreshQueued = true; return false; }
            return actions.syncFromServer();
          }
          const nameOf = new Map((namesRes.data ?? []).map((p) => [p.id, p.display_name ?? 'Housemate']));

          set({
            householdId,
            ownerUserId: uid,
            loadStatus: 'ready',
            syncError: null,
            memberships: (membershipsRes.data ?? []).flatMap((m) => m.households ? [{ id: m.households.id, name: m.households.name, starter: m.households.created_by === uid }] : []),
            items: itemsRes.data.map(rowToItem),
            household: householdRes.data
              ? {
                  id: householdRes.data.id,
                  name: householdRes.data.name,
                  inviteCode: householdRes.data.invite_code,
                  members: memberIds.map((id) => ({ userId: id, displayName: nameOf.get(id) ?? 'Housemate' })),
                }
              : null,
            log: (myEventsRes.data ?? []).map((e) => ({
              id: e.id,
              name: e.items?.name ?? 'Item',
              category: (e.items?.category ?? 'other') as FoodCategory,
              outcome: e.kind as ItemOutcome,
              decidedDate: e.created_at,
              xp: e.xp,
              daysLeft: e.days_left,
            })),
            houseEvents: (houseEventsRes.data ?? []).map((e) => ({
              id: e.id,
              userId: e.user_id,
              kind: e.kind,
              xp: e.xp,
              itemName: e.items?.name ?? 'an item',
              category: (e.items?.category ?? 'other') as FoodCategory,
              createdAt: e.created_at,
            })),
            progress: progressRes.data ? rowToProgress(progressRes.data) : null,
            profile: {
              displayName: profileRes.data?.display_name ?? null,
              // A new account's profile row starts with no onboarded_at, which sends it through onboarding once.
              onboarded: profileRes.data ? profileRes.data.onboarded_at !== null : true,
              emailRecap: profileRes.data?.email_recap ?? true,
              emailTips: profileRes.data?.email_tips ?? false,
              emailReminders: profileRes.data?.email_reminders ?? true,
              referralCode: profileRes.data?.referral_code ?? null,
            },
            questCompletions: (questsRes.data ?? []).map((q) => ({
              questId: q.quest_id,
              completedOn: q.completed_on,
              createdAt: q.created_at,
            })),
            shopping: shoppingRes.data ?? [],
            claimedCount: claimedRes.count ?? 0,
            receiptAdds: receiptRes.count ?? 0,
          });
          return true;
        } catch (error) {
          if (valid()) set({ loadStatus: 'error', syncError: "Couldn't load your fridge. Check your connection and retry." });
          console.warn('[sync]', error);
          return false;
        }
      },

      selectHousehold: (id) => changeHousehold(id, false),

      refreshProgress: async () => {
        const { set, valid } = scope();
        const uid = currentUserId();
        if (!supabase || !uid) return;
        const { data } = await supabase.from('user_progress').select('*').eq('user_id', uid).maybeSingle();
        if (valid() && data) set({ progress: rowToProgress(data) });
      },

      resetLocal: () => {
        generation++;
        request++;
        refreshQueued = false;
        set({ ...EMPTY_ACCOUNT });
      },

      addItem: (input) => {
        const { set, valid } = scope();
        if (!canEdit()) return;
        const draft: FridgeItem = { ...input, id: makeId(), addedDate: new Date().toISOString(), amountLeft: 1 };
        trackNewBatches([input], get().items);
        set((state) => ({ items: [...state.items, draft] }));
        posthog?.capture('item_added', { source: input.source ?? 'manual', count: 1, category: input.category });

        const householdId = get().householdId;
        const client = remote(householdId);
        if (!client || !householdId) return;
        return client
          .from('items')
          .insert(toInsert(draft, householdId))
          .select()
          .single()
          .then(({ data, error }) => {
            if (!valid()) return;
            if (error || !data) {
              set((state) => ({ items: state.items.filter((i) => i.id !== draft.id) }));
              notifyFailure('save that item');
              return;
            }
            set((state) => ({ items: state.items.map((i) => (i.id === draft.id ? rowToItem(data) : i)) }));
          });
      },

      addItems: async (inputs) => {
        const { set, valid } = scope();
        if (!canEdit()) return false;
        const drafts: FridgeItem[] = inputs.map((input) => ({
          ...input,
          id: makeId(),
          addedDate: new Date().toISOString(),
          amountLeft: 1,
        }));
        trackNewBatches(inputs, get().items);
        set((state) => ({ items: [...state.items, ...drafts] }));
        posthog?.capture('item_added', { source: inputs[0]?.source ?? 'manual', count: inputs.length });

        const householdId = get().householdId;
        const client = remote(householdId);
        if (!client || !householdId) return true;
        const { data, error } = await client.from('items').insert(drafts.map((d) => toInsert(d, householdId))).select();
        if (!valid()) return false;
        const draftIds = new Set(drafts.map((d) => d.id));
        if (error || !data) {
          set((state) => ({ items: state.items.filter((i) => !draftIds.has(i.id)) }));
          notifyFailure('save those items');
          return false;
        }
        set((state) => ({
          items: [...state.items.filter((i) => !draftIds.has(i.id)), ...data.map(rowToItem)],
          receiptAdds: state.receiptAdds + data.filter((r) => r.source === 'receipt').length,
        }));
        return true;
      },

      removeItem: (id) => {
        const { set, valid } = scope();
        if (!canEdit()) return;
        const item = get().items.find((i) => i.id === id);
        if (!item) return;
        set((state) => ({ items: state.items.filter((i) => i.id !== id) }));

        const client = remote(get().householdId);
        if (!client) return;
        return client
          .from('items')
          .update({ status: 'removed', resolved_at: new Date().toISOString() })
          .eq('id', id).eq('household_id', get().householdId!)
          .then(({ error }) => {
            if (!valid()) return;
            if (error) {
              set((state) => ({ items: [...state.items, item] }));
              notifyFailure('remove that item');
            }
          });
      },

      resolveItem: async (id, outcome, reason) => {
        const { set, valid } = scope();
        if (!canEdit()) return false;
        const item = get().items.find((i) => i.id === id);
        if (!item) return false;
        const entry: LoggedOutcome = {
          id: makeId(),
          name: item.name,
          category: item.category,
          outcome,
          decidedDate: new Date().toISOString(),
          daysLeft: daysUntil(item.expiryDate),
        };
        set((state) => ({ items: state.items.filter((i) => i.id !== id), log: [entry, ...state.log] }));

        const householdId = get().householdId;
        const client = remote(householdId);
        if (!client || !householdId) return true;
        let event: { id: string; user_id: string; kind: 'used' | 'tossed' | 'half'; xp: number; days_left: number | null; created_at: string } | null = null;
        try {
          const result = await client.from('item_events')
            .insert({ item_id: id, household_id: householdId, kind: outcome, toss_reason: outcome === 'tossed' ? (reason ?? null) : null })
            .select('id, user_id, kind, xp, days_left, created_at').single();
          if (!result.error) event = result.data;
        } catch { /* Restore the optimistic item below. */ }
        if (!valid()) return false;
        if (!event) {
          set((state) => ({ items: [...state.items, item], log: state.log.filter((l) => l.id !== entry.id) }));
          notifyFailure('log that');
          return false;
        }
        const data = event;
        set((state) => ({
          log: state.log.map((l) => (l.id === entry.id ? { ...l, id: data.id, xp: data.xp, daysLeft: data.days_left ?? l.daysLeft } : l)),
          houseEvents: [
            { id: data.id, userId: data.user_id, kind: data.kind, xp: data.xp, itemName: item.name, category: item.category, createdAt: data.created_at },
            ...state.houseEvents,
          ],
        }));
        const daysLeft = Math.round((new Date(item.expiryDate).getTime() - Date.now()) / 86400000);
        posthog?.capture(outcome === 'used' ? 'item_rescued' : 'item_tossed', {
          category: item.category,
          days_left: daysLeft,
          xp: data.xp,
          ...(outcome === 'tossed' ? { reason: reason ?? null } : {}),
        });
        if (valid()) void get().refreshProgress();
        return true;
      },

      markHalfLeft: async (id) => {
        const { set, valid } = scope();
        if (!canEdit()) return false;
        const item = get().items.find((i) => i.id === id);
        if (!item || (item.amountLeft ?? 1) <= 0.5) return false;
        set((state) => ({ items: state.items.map((i) => (i.id === id ? { ...i, amountLeft: 0.5 } : i)) }));

        const householdId = get().householdId;
        const client = remote(householdId);
        if (!client || !householdId) return true;
        let failed = false;
        try {
          const { error } = await client.from('item_events').insert({ item_id: id, household_id: householdId, kind: 'half' });
          failed = !!error;
        } catch { failed = true; }
        if (!valid()) return false;
        if (failed) {
          set((state) => ({ items: state.items.map((i) => (i.id === id ? item : i)) }));
          notifyFailure('save that');
          return false;
        }
        if (valid()) void get().refreshProgress();
        return true;
      },

      setAmountLeft: async (id, amount) => {
        const { set, valid } = scope();
        if (!canEdit() || !Number.isFinite(amount) || amount <= 0 || amount > 1) return false;
        const item = get().items.find((i) => i.id === id);
        if (!item) return false;
        set((state) => ({ items: state.items.map((i) => (i.id === id ? { ...i, amountLeft: amount } : i)) }));
        const client = remote(get().householdId);
        if (!client) return true;
        try {
          const { data, error } = await client.from('items').update({ amount_left: amount })
            .eq('id', id).eq('household_id', get().householdId!).eq('status', 'active').select('id').maybeSingle();
          if (!valid()) return false;
          if (!error && data?.id === id) return true;
        } catch { if (!valid()) return false; }
        set((state) => ({ items: state.items.map((i) => (i.id === id ? item : i)) }));
        return false;
      },

      updateItem: async (id, patch) => {
        const { set, valid } = scope();
        if (!canEdit()) return false;
        const item = get().items.find((i) => i.id === id);
        if (!item) return false;
        const next = { ...item, ...patch };
        set((state) => ({ items: state.items.map((i) => (i.id === id ? next : i)) }));
        const client = remote(get().householdId);
        if (!client) return true;
        try {
          const { data, error } = await client.from('items').update({
            ...(patch.name !== undefined ? { name: patch.name.slice(0, 80) } : {}),
            ...(patch.expiryDate !== undefined ? { best_by: toBestBy(patch.expiryDate) } : {}),
            ...(patch.category !== undefined ? { category: patch.category } : {}),
          }).eq('id', id).eq('household_id', get().householdId!).eq('status', 'active').select('id').maybeSingle();
          if (!valid()) return false;
          if (!error && data?.id === id) return true;
        } catch { if (!valid()) return false; }
        set((state) => ({ items: state.items.map((i) => (i.id === id ? item : i)) }));
        return false;
      },

      claimItem: (id, claim) => {
        const { set, valid } = scope();
        if (!canEdit()) return;
        const uid = currentUserId();
        const item = get().items.find((i) => i.id === id);
        if (!item || !uid) return;
        set((state) => ({
          items: state.items.map((i) => (i.id === id ? { ...i, claimedBy: claim ? uid : null } : i)),
          claimedCount: state.claimedCount + (claim ? 1 : 0),
        }));
        const client = remote(get().householdId);
        if (!client) return;
        return client
          .from('items')
          .update({ claimed_by: claim ? uid : null })
          .eq('id', id).eq('household_id', get().householdId!)
          .then(({ error }) => {
            if (!valid()) return;
            if (error) {
              set((state) => ({ items: state.items.map((i) => (i.id === id ? item : i)) }));
              notifyFailure('call dibs');
            }
          });
      },

      completeQuest: async (questId, itemIds) => {
        const { set, valid } = scope();
        if (!canEdit()) return { ok: false, xp: 0 };
        const before = get().progress?.xp ?? 0;
        const results = await Promise.all(itemIds.map((id) => get().resolveItem(id, 'used')));
        if (!valid() || results.some((ok) => !ok)) return { ok: false, xp: 0 };
        if (questId !== 'daily') {
          posthog?.capture('recipe_cooked', { quest_id: questId, items: itemIds.length, source: questId.startsWith('ai-') ? 'ai' : questId.startsWith('sp-') ? 'sponsored' : 'builtin' });
        }

        const client = remote(get().householdId);
        if (client) {
          const { data, error } = await client
            .from('quest_completions')
            .insert({ quest_id: questId })
            .select('quest_id, completed_on, created_at')
            .single();
          // A repeat of today's quest is refused by the database; the item rescues still count.
          if (!error && data) {
            set((state) => ({
              questCompletions: [
                { questId: data.quest_id, completedOn: data.completed_on, createdAt: data.created_at },
                ...state.questCompletions,
              ],
            }));
          }
        }
        if (!valid()) return { ok: false, xp: 0 };
        await get().refreshProgress();
        return { ok: true, xp: Math.max(0, (get().progress?.xp ?? before) - before) };
      },

      loadAiRecipes: async (refresh = false) => {
        const { set, valid } = scope();
        if (!canEdit() || !remote(get().householdId) || get().aiRecipesStatus === 'loading') return;
        set({ aiRecipesStatus: 'loading' });
        const result = await fetchAiRecipes(refresh, get().householdId);
        if (!valid()) return;
        if (result.ok) {
          // An empty answer (fewer than 2 items) keeps the last set rather than blanking the list.
          set((state) => ({
            aiRecipes: result.recipes.length ? result.recipes : state.aiRecipes,
            aiRecipesStatus: 'idle',
            aiRefreshesLeft: result.refreshesLeft ?? state.aiRefreshesLeft,
          }));
          posthog?.capture('recipes_generated', { count: result.recipes.length, cached: result.cached, refresh });
        } else {
          set((state) => ({
            aiRecipesStatus: result.reason === 'refresh_limit' ? 'limit' : 'error',
            aiRefreshesLeft: result.reason === 'refresh_limit' ? 0 : (result.refreshesLeft ?? state.aiRefreshesLeft),
          }));
          posthog?.capture('recipes_failed', { reason: result.reason, refresh });
        }
      },

      addShopping: (name) => {
        const { set, valid } = scope();
        if (!canEdit()) return;
        const trimmed = name.trim().slice(0, 80);
        if (!trimmed) return;
        const draft: ShoppingItem = { id: makeId(), name: trimmed, checked: false };
        set((state) => ({ shopping: [...state.shopping, draft] }));
        const householdId = get().householdId;
        const client = remote(householdId);
        if (!client || !householdId) return;
        return client
          .from('shopping_items')
          .insert({ household_id: householdId, name: trimmed })
          .select('id, name, checked')
          .single()
          .then(({ data, error }) => {
            if (!valid()) return;
            if (error || !data) {
              set((state) => ({ shopping: state.shopping.filter((s) => s.id !== draft.id) }));
              notifyFailure('add that to the list');
              return;
            }
            set((state) => ({ shopping: state.shopping.map((s) => (s.id === draft.id ? data : s)) }));
          });
      },

      toggleShopping: (id) => {
        const { set, valid } = scope();
        if (!canEdit()) return;
        const entry = get().shopping.find((s) => s.id === id);
        if (!entry) return;
        set((state) => ({ shopping: state.shopping.map((s) => (s.id === id ? { ...s, checked: !s.checked } : s)) }));
        const client = remote(get().householdId);
        if (!client) return;
        return client
          .from('shopping_items')
          .update({ checked: !entry.checked })
          .eq('id', id).eq('household_id', get().householdId!)
          .then(({ error }) => {
            if (!valid()) return;
            if (error) set((state) => ({ shopping: state.shopping.map((s) => (s.id === id ? entry : s)) }));
          });
      },

      removeShopping: (ids) => {
        const { set, valid } = scope();
        if (!canEdit()) return;
        const removed = get().shopping.filter((s) => ids.includes(s.id));
        set((state) => ({ shopping: state.shopping.filter((s) => !ids.includes(s.id)) }));
        const client = remote(get().householdId);
        if (!client || ids.length === 0) return;
        return client
          .from('shopping_items')
          .delete()
          .in('id', ids).eq('household_id', get().householdId!)
          .then(({ error }) => {
            if (!valid()) return;
            if (error) {
              set((state) => ({ shopping: [...state.shopping, ...removed] }));
              notifyFailure('update the list');
            }
          });
      },


      markOnboarded: (persona) => {
        const { set, valid } = scope();
        const previous = get().profile;
        if (previous) set({ profile: { ...previous, onboarded: true } });
        posthog?.capture('onboarding_completed', { items: get().items.length });
        const uid = currentUserId();
        if (!supabase || !uid) return;
        supabase
          .from('profiles')
          .update({ onboarded_at: new Date().toISOString() })
          .eq('id', uid)
          .then(({ error }) => {
            if (!valid()) return;
            if (error) console.warn('[onboarding] could not save', error);
          });
        // The function only sends once per account (welcome_sent_at), so a retry is harmless.
        // Only the persona word goes along, so the welcome can speak to a student or a busy parent.
        supabase.functions.invoke('welcome-email', { method: 'POST', body: persona ? { persona } : {} }).then(({ error }) => {
          if (!valid()) return;
          if (error) console.warn('[email] welcome not sent', error);
        });
      },

      setEmailPrefs: (patch) => {
        const { set, valid } = scope();
        const previous = get().profile;
        if (!previous) return;
        set({ profile: { ...previous, ...patch } });
        posthog?.capture('email_prefs_changed', patch);
        const uid = currentUserId();
        if (!supabase || !uid) return;
        supabase
          .from('profiles')
          .update({
            ...(patch.emailRecap !== undefined ? { email_recap: patch.emailRecap } : {}),
            ...(patch.emailReminders !== undefined ? { email_reminders: patch.emailReminders } : {}),
            // Tips are commercial email: record when consent was given (CASL), clear it on opt-out.
            ...(patch.emailTips !== undefined
              ? { email_tips: patch.emailTips, email_tips_consent_at: patch.emailTips ? new Date().toISOString() : null }
              : {}),
          })
          .eq('id', uid)
          .then(({ error }) => {
            if (!valid()) return;
            if (error) {
              set({ profile: previous });
              notifyFailure('save your email settings');
            }
          });
      },

      joinHousehold: (code) => changeHousehold(code.trim().toUpperCase(), true),

      loadDemoData: () => {
        const { set, valid } = scope();
        if (!canEdit()) return;
        const demo = demoItems();
        set({ items: demo });

        const householdId = get().householdId;
        const client = remote(householdId);
        if (!client || !householdId) return;
        return client
          .from('items')
          .insert(demo.map((i) => toInsert(i, householdId)))
          .select()
          .then(({ data, error }) => {
            if (!valid()) return;
            if (error || !data) {
              set({ items: [] });
              notifyFailure('load the sample items');
              return;
            }
            set({ items: data.map(rowToItem) });
          });
      },

      clearAll: () => { if (canEdit()) set({ items: [], log: [] }); },
      };
      return {
        ...actions,
        syncFromServer: () => {
          if (syncPromise && syncGeneration === generation) return syncPromise;
          const result = actions.syncFromServer();
          syncGeneration = generation;
          const promise = result.finally(() => { if (syncPromise === promise) syncPromise = null; });
          syncPromise = promise;
          return promise;
        },
        addItem: (input) => trackWrite(() => actions.addItem(input)),
        addItems: (inputs) => trackWrite(() => actions.addItems(inputs)),
        removeItem: (id) => trackWrite(() => actions.removeItem(id)),
        resolveItem: (id, outcome, reason) => trackWrite(() => actions.resolveItem(id, outcome, reason)),
        markHalfLeft: (id) => trackWrite(() => actions.markHalfLeft(id)),
        setAmountLeft: (id, amount) => trackWrite(() => actions.setAmountLeft(id, amount)),
        updateItem: (id, patch) => trackWrite(() => actions.updateItem(id, patch)),
        claimItem: (id, claim) => trackWrite(() => actions.claimItem(id, claim)),
        completeQuest: (id, items) => trackWrite(() => actions.completeQuest(id, items)),
        addShopping: (name) => trackWrite(() => actions.addShopping(name)),
        toggleShopping: (id) => trackWrite(() => actions.toggleShopping(id)),
        removeShopping: (ids) => trackWrite(() => actions.removeShopping(ids)),
        loadDemoData: () => trackWrite(() => actions.loadDemoData()),
      };
    },
    {
      name: 'fridgekeeper-storage',
      version: 2,
      migrate: () => ({} as FridgeState),
      // Signed-in inventory lives in memory, scoped to ownerUserId + householdId.
      // Never restore the old unscoped disk cache, even before auth is ready.
      merge: (persisted, current) => supabase ? current : { ...current, ...(persisted as Partial<FridgeState>) },
      storage: createJSONStorage(() => AsyncStorage),
      onRehydrateStorage: () => (state) => {
        state?.setHydrated();
      },
      partialize: (state) => supabase ? {} : ({
        items: state.items,
        log: state.log,
        householdId: state.householdId,
        household: state.household,
        houseEvents: state.houseEvents,
        progress: state.progress,
        profile: state.profile,
        questCompletions: state.questCompletions,
        aiRecipes: state.aiRecipes,
        shopping: state.shopping,
        claimedCount: state.claimedCount,
        receiptAdds: state.receiptAdds,
      }),
    }
  )
);

// Food eaten on or before its date in the last 7 days. Food eaten late doesn't count as saved;
// events logged before days-left was recorded still count, so nobody's history drops.
export function weeklySavedCount(log: LoggedOutcome[]): number {
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  return log.filter(
    (l) => l.outcome === 'used' && new Date(l.decidedDate).getTime() >= weekAgo && (l.daysLeft == null || l.daysLeft >= 0)
  ).length;
}

export function sortedByUrgency(items: FridgeItem[]): FridgeItem[] {
  return [...items].sort((a, b) => daysUntil(a.expiryDate) - daysUntil(b.expiryDate));
}

export type { FoodCategory, ItemSource };

// Clear synchronously on every auth identity change, including A -> B without a sign-out render.
useAuthStore.subscribe((next, previous) => {
  if (next.session?.user.id !== previous.session?.user.id) useFridgeStore.getState().resetLocal();
});

useFridgeStore.subscribe((next, previous) => {
  if (next.ownerUserId !== previous.ownerUserId || next.householdId !== previous.householdId || next.switching !== previous.switching) useScanStore.getState().clear();
});
