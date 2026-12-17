import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { authIdentity } from "../auth-identity";
import type { GardenDocument } from "../cloud";
import { EMPTY_GARDEN } from "../garden-model";
import type { BloomData } from "../types";
import { GardenUnavailable, type GardenAccess } from "./protocol";
import type { ToolOutcome } from "./tools";

// The garden behind a connector request, opened with the person's own access token. Supabase checks the token and
// its row rules let it reach only that person's garden, exactly as in the app: the server holds no key of its own
// that could read anyone else's.

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const connectorConfigured = Boolean(URL_ && KEY);

// The Supabase Auth server that signs people in and hands assistants their tokens
export function authorizationServer(): string | null {
  return URL_ ? `${URL_.replace(/\/$/, "")}/auth/v1` : null;
}

function clientFor(token: string): SupabaseClient {
  return createClient(URL_!, KEY!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

// A new account's first garden, the same one the app would start
function firstGarden(user: User): GardenDocument {
  return { name: authIdentity(user).name || "Your garden", data: { ...EMPTY_GARDEN, account: { email: user.email, joinedAt: user.created_at } } };
}

const TIMEOUT = 15000;

// Null when the token isn't a signed-in Bloom account (expired, revoked or made up)
export async function openGarden(token: string): Promise<{ user: User; access: GardenAccess } | null> {
  if (!connectorConfigured) return null;
  const client = clientFor(token);
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return null;
  const user = data.user;

  async function load(): Promise<{ document: GardenDocument; revision: number }> {
    const { data: row, error: readError } = await client.from("bloom_gardens").select("document, revision")
      .eq("user_id", user.id).abortSignal(AbortSignal.timeout(TIMEOUT)).maybeSingle();
    if (readError) throw new GardenUnavailable("Bloom couldn't open the garden just now. Please try again.");
    if (!row) return { document: firstGarden(user), revision: 0 };
    const document = row.document as GardenDocument;
    // Older gardens may be missing a list; the tools always get all three
    const data = document.data ?? EMPTY_GARDEN;
    return { document: { ...document, data: { ...data, ideas: data.ideas ?? [], steps: data.steps ?? [], materials: data.materials ?? [] } }, revision: row.revision as number };
  }

  const access: GardenAccess = {
    async read(): Promise<BloomData> {
      return (await load()).document.data;
    },
    // Saves with the revision it read, so a change made in the app at the same moment is never overwritten:
    // on a clash it reads the fresh garden and makes the change again on that (up to three times)
    async change(edit): Promise<ToolOutcome> {
      for (let attempt = 1; attempt <= 3; attempt++) {
        const { document, revision } = await load();
        const outcome = edit(document.data);
        if (!outcome.data) return outcome;
        const { data: saved, error: saveError } = await client.rpc("save_bloom_garden", {
          garden_user_id: user.id,
          garden_document: { ...document, data: outcome.data },
          expected_revision: revision,
        }).abortSignal(AbortSignal.timeout(TIMEOUT));
        if (!saveError && typeof saved === "number") return outcome;
        if (!saveError?.message.includes("garden_revision_conflict")) {
          throw new GardenUnavailable("Bloom couldn't save that change. Nothing was changed. Please try again.");
        }
      }
      throw new GardenUnavailable("The garden was being changed somewhere else at the same time. Nothing was changed. Please try again.");
    },
  };
  return { user, access };
}
