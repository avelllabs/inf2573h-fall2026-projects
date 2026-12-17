"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { OAuthAuthorizationDetails } from "@supabase/supabase-js";
import { ConsentChoice } from "@/components/ConsentChoice";
import { rememberConsentPage } from "@/lib/oauth-return";
import { useBloom } from "@/lib/store";
import { getSupabase } from "@/lib/supabase";

// The permission page for the Bloom connector. An assistant (Claude, ChatGPT…) sends people here through Supabase
// Auth; they sign in if needed, see what the assistant could do, and allow it or not. Their answer goes back to
// Supabase, which hands the assistant a token for this person's garden only.

type State =
  | { kind: "loading" }
  | { kind: "missing" }
  | { kind: "signed-out" }
  | { kind: "asking"; details: OAuthAuthorizationDetails }
  | { kind: "sending"; details: OAuthAuthorizationDetails; allow: boolean }
  | { kind: "leaving" }
  | { kind: "error"; message: string };

export default function ConsentPage() {
  const { authReady, authUser, signInWithGoogle, signOut } = useBloom();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!authReady) return;
    const id = new URLSearchParams(window.location.search).get("authorization_id");
    let alive = true;
    const show = (next: State) => { if (alive) setState(next); };
    const client = getSupabase();
    if (!id) show({ kind: "missing" });
    else if (!client) show({ kind: "error", message: "Bloom's sign-in isn't set up here." });
    else if (!authUser) show({ kind: "signed-out" });
    else {
      show({ kind: "loading" });
      void client.auth.oauth.getAuthorizationDetails(id).then(({ data, error }) => {
        if (error || !data) show({ kind: "error", message: "This request has expired or was already answered. Go back to your assistant and connect Bloom again." });
        else if ("redirect_url" in data) {
          // Already allowed before: straight back to the assistant
          show({ kind: "leaving" });
          window.location.assign(data.redirect_url);
        } else show({ kind: "asking", details: data });
      });
    }
    return () => { alive = false; };
  }, [authReady, authUser]);

  async function signIn() {
    setError("");
    setSigningIn(true);
    rememberConsentPage();
    try { await signInWithGoogle(); } catch (e) { setError(e instanceof Error ? e.message : "Google sign-in failed. Please retry."); } finally { setSigningIn(false); }
  }

  async function answer(details: OAuthAuthorizationDetails, allow: boolean) {
    const client = getSupabase();
    if (!client) return;
    setError("");
    setState({ kind: "sending", details, allow });
    const oauth = client.auth.oauth;
    const { data, error } = allow
      ? await oauth.approveAuthorization(details.authorization_id, { skipBrowserRedirect: true })
      : await oauth.denyAuthorization(details.authorization_id, { skipBrowserRedirect: true });
    if (error || !data?.redirect_url) {
      setError("Your answer didn't go through. Please try again.");
      setState({ kind: "asking", details });
      return;
    }
    setState({ kind: "leaving" });
    window.location.assign(data.redirect_url);
  }

  const details = state.kind === "asking" || state.kind === "sending" ? state.details : null;
  const assistant = details?.client.name || "This assistant";

  return (
    <main className="page narrow consent-page">
      <header className="page-head">
        <p className="eyebrow">Bloom connector</p>
        <h1 className="display-sm">{details ? `Connect ${assistant} to your garden?` : "Connect your Bloom garden"}</h1>
      </header>

      {state.kind === "loading" && <p className="sub" role="status">Checking the request…</p>}
      {state.kind === "leaving" && <p className="sub" role="status">Taking you back to your assistant…</p>}

      {state.kind === "missing" && (
        <p className="sub">This link is missing its details. Go back to your assistant and connect Bloom again.</p>
      )}

      {state.kind === "error" && (
        <div className="stack">
          <p className="sub">{state.message}</p>
          <Link href="/" className="btn btn-ghost">Back to Bloom</Link>
        </div>
      )}

      {state.kind === "signed-out" && (
        <div className="stack">
          <p className="sub">An assistant wants to use your Bloom garden. Sign in first, then you can choose whether to allow it.</p>
          <button type="button" className="btn btn-dark btn-wide" disabled={signingIn} onClick={signIn}>Continue with Google</button>
        </div>
      )}

      {details && (
        <ConsentChoice
          assistant={assistant}
          email={details.user.email || authUser?.email || ""}
          returnTo={details.redirect_uri}
          sending={state.kind === "sending" ? (state.allow ? "allow" : "deny") : null}
          onAnswer={(allow) => answer(details, allow)}
          onSwitch={async () => { if (await signOut()) setState({ kind: "signed-out" }); }}
        />
      )}

      {error && <p role="alert" className="form-error">{error}</p>}
    </main>
  );
}
