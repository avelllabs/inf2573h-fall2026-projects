"use client";

import { useCallback, useEffect, useState } from "react";
import type { OAuthGrant } from "@supabase/supabase-js";
import { useBloom } from "@/lib/store";
import { getSupabase } from "@/lib/supabase";

// Settings → Use Bloom from your AI: the connector's address to paste into Claude, ChatGPT or another assistant
// that supports MCP connectors, and the assistants already allowed, each with Disconnect.
export function ConnectAssistant() {
  const { profile } = useBloom();
  const [address, setAddress] = useState("");
  const [copied, setCopied] = useState(false);
  const [grants, setGrants] = useState<OAuthGrant[] | null>(null);
  const [problem, setProblem] = useState("");

  const load = useCallback(async () => {
    const client = getSupabase();
    if (!client) return;
    const { data, error } = await client.auth.oauth.listGrants();
    // Before the connector is switched on in Supabase this fails; there's simply nothing to list yet
    setGrants(error ? null : data);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is this site's own, known after mount
    setAddress(`${window.location.origin}/api/mcp`);
    if (profile?.cloud) void load();
  }, [profile?.cloud, load]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setProblem("Copying didn't work here. Select the address and copy it yourself.");
    }
  }

  async function disconnect(grant: OAuthGrant) {
    setProblem("");
    const { error } = await getSupabase()!.auth.oauth.revokeGrant({ clientId: grant.client.id });
    if (error) setProblem(`${grant.client.name} couldn't be disconnected. Please try again.`);
    await load();
  }

  return (
    <section className="card stack" id="connect" aria-labelledby="connect-h">
      <h2 id="connect-h" className="section-title">Use Bloom from your AI</h2>
      {profile?.cloud ? (
        <>
          <p className="sub">
            Add Bloom as a connector in Claude, ChatGPT or another assistant that supports MCP: paste this address, then sign in
            with Google and allow it. Your assistant can then see today&apos;s steps, plant ideas and tick steps done. It never
            deletes anything, and it doesn&apos;t use your AI breakdowns.
          </p>
          <div className="connect-url">
            <input className="input" readOnly value={address} aria-label="Connector address" onFocus={(e) => e.target.select()} />
            <button type="button" className="btn btn-ghost btn-sm" onClick={copy}>{copied ? "Copied" : "Copy"}</button>
          </div>
          {grants && grants.length > 0 && (
            <>
              <h3 className="section-title">Connected</h3>
              <ul className="connect-list">
                {grants.map((g) => (
                  <li key={g.client.id}>
                    <span>
                      {g.client.name}
                      <span className="fine"> · since {new Date(g.granted_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
                    </span>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => disconnect(g)}>Disconnect</button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {problem && <p role="alert" className="form-error">{problem}</p>}
        </>
      ) : (
        <p className="sub">Sign in with Google to use your garden from Claude, ChatGPT or another AI assistant.</p>
      )}
    </section>
  );
}
