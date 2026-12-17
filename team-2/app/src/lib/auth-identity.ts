import type { User } from "@supabase/supabase-js";

// Expose only the Auth fields needed by analytics, never the session or its tokens.
export type AuthIdentity = { id: string; email?: string; name?: string };

export function authIdentity(user: Pick<User, "id" | "email" | "user_metadata">): AuthIdentity {
  const fullName = user.user_metadata.full_name;
  const fallback = user.user_metadata.name;
  const name = typeof fullName === "string" && fullName.trim() ? fullName
    : typeof fallback === "string" && fallback.trim() ? fallback : undefined;
  return { id: user.id, email: user.email, name };
}
