import { getSupabase } from "./supabase";

// Cloud gardens use private Storage; demo attachments live only in memory.
let cloudOwner: string | null = null;
export function setFileOwner(userId: string | null) { cloudOwner = userId; }

export async function deleteCloudFiles(userId: string, ids: string[]) {
  const client = getSupabase();
  if (!client) throw new Error("Cloud storage is not configured.");
  for (let start = 0; start < ids.length; start += 100) {
    const { error } = await client.storage.from("bloom-materials").remove(ids.slice(start, start + 100).map((id) => `${userId}/${id}`));
    if (error) throw error;
  }
}

function remoteFile(id: string) {
  if (!cloudOwner) return null;
  const client = getSupabase();
  if (!client) throw new Error("Cloud storage is not configured.");
  return { bucket: client.storage.from("bloom-materials"), path: `${cloudOwner}/${id}` };
}

const demoFiles = new Map<string, Blob>();
export function resetDemoFiles() { demoFiles.clear(); }
export function putDemoFile(id: string, blob: Blob) { demoFiles.set(id, blob); }

export async function putFile(id: string, blob: Blob) {
  const remote = remoteFile(id);
  if (remote) {
    const { error } = await remote.bucket.upload(remote.path, blob, { upsert: true, contentType: blob.type || "application/octet-stream" });
    if (error) throw new Error("The file could not be uploaded. Please retry.");
    return;
  }
  demoFiles.set(id, blob);
}

export async function getFile(id: string): Promise<Blob | undefined> {
  const remote = remoteFile(id);
  if (remote) {
    const { data, error } = await remote.bucket.download(remote.path);
    if (error) throw new Error("The file could not be downloaded. Please retry.");
    return data;
  }
  return demoFiles.get(id);
}

export async function deleteFile(id: string) {
  const remote = remoteFile(id);
  if (remote) {
    const { error } = await remote.bucket.remove([remote.path]);
    if (error) throw new Error("The file could not be deleted. Please retry.");
    return;
  }
  demoFiles.delete(id);
}
