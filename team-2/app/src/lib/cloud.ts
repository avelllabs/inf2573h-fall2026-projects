import type { BloomData } from "./types";
import { getSupabase } from "./supabase";

export type GardenDocument = { name: string; data: BloomData };

export async function readGarden(userId: string): Promise<{ document: GardenDocument | null; revision: number }> {
  const client = getSupabase();
  if (!client) throw new Error("Cloud sign-in is not configured.");
  const { data, error } = await client.from("bloom_gardens").select("document, revision").eq("user_id", userId).abortSignal(AbortSignal.timeout(15000)).maybeSingle();
  if (error) throw error;
  return { document: data?.document ?? null, revision: data?.revision ?? 0 };
}

export async function writeGarden(userId: string, document: GardenDocument, revision: number): Promise<number> {
  const client = getSupabase();
  if (!client) throw new Error("Cloud sign-in is not configured.");
  const { data, error } = await client.rpc("save_bloom_garden", { garden_user_id: userId, garden_document: document, expected_revision: revision }).abortSignal(AbortSignal.timeout(15000));
  if (error) {
    if (error.message.includes("garden_revision_conflict")) {
      throw new Error("This garden changed in another tab or device. Your unsaved copy is kept in this browser. Reload to open the cloud copy.");
    }
    throw new Error("Your changes have not reached the cloud. Check your connection, then retry.");
  }
  if (typeof data !== "number") throw new Error("The cloud did not confirm the save.");
  return data;
}
