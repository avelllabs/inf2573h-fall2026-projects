import type { PostHog } from "posthog-js";
import type { AuthIdentity } from "./auth-identity";

type Client = Pick<PostHog, "identify" | "reset" | "get_distinct_id" | "get_property" | "is_capturing" |
  "get_explicit_consent_status" | "opt_in_capturing" | "opt_out_capturing">;
export type AnalyticsMode = "account" | "demo" | "signed_out";

function resetIdentity(client: Client) {
  // This SDK version clears consent on reset. Restore the existing choice, never grant new consent.
  const consent = client.get_explicit_consent_status();
  client.reset(true);
  if (consent === "denied") client.opt_out_capturing();
  else if (consent === "granted") client.opt_in_capturing({ captureEventName: false });
}

export class AnalyticsIdentity {
  private context: string | null = null;
  private identified: string | null = null;

  sync(client: Client, user: AuthIdentity | null, mode: AnalyticsMode): { changed: boolean; canCapture: boolean } {
    const context = user ? `account:${user.id}` : mode;
    const changed = context !== this.context;
    const previousUser = client.get_property("$user_id");
    const switchedAccount = previousUser && previousUser !== user?.id;
    // First sign-in can use the current SDK state; logout, account changes, and demos need a fresh identity.
    if (switchedAccount || (this.context !== null && changed && !(this.context === "signed_out" && user))) {
      resetIdentity(client);
    }
    if (changed) this.identified = null;
    this.context = context;
    if (!client.is_capturing()) {
      this.identified = null;
      return { changed, canCapture: false };
    }
    if (user) {
      const properties = {
        ...(user.email ? { email: user.email } : {}),
        ...(user.name ? { name: user.name } : {}),
      };
      const signature = JSON.stringify([user.id, properties]);
      if (this.identified !== signature || client.get_distinct_id() !== user.id) {
        client.identify(user.id, properties);
        if (client.get_distinct_id() === user.id) this.identified = signature;
      }
    }
    return { changed, canCapture: true };
  }
}
