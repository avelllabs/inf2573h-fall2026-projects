"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LilyArt } from "@/components/LilyArt";
import { useBloom } from "@/lib/store";
import { isNativeApp } from "@/lib/native";
import { takeConsentReturn } from "@/lib/oauth-return";
import { pendingJoin } from "@/lib/join";
import { StatusBar, Style } from "@capacitor/status-bar";

// The one entry and sign-in page, shown after the opening: Continue with Google, or get to know Bloom first
// (the introduction on /welcome, which also has the demo). /login redirects here.
// A restored session (Google or an active demo) goes straight on to Home, and Google sign-in returns here.
export default function EntryPage() {
  const { ready, profile, signInWithGoogle, cloudError } = useBloom();
  const router = useRouter();
  const [error, setError] = useState("");
  const [googleBusy, setGoogleBusy] = useState(false);

  // Someone who signed in to allow an AI assistant goes back to that permission page instead, and someone who
  // opened a garden invite goes on to Community to join it
  useEffect(() => {
    if (ready && profile) router.replace(takeConsentReturn() ?? (pendingJoin() ? "/community" : "/today"));
  }, [ready, profile, router]);

  // iPhone app: the blue picture runs behind the status bar here, so the clock and battery turn white
  // on this screen only, and go back to the usual dark text when leaving it
  useEffect(() => {
    if (!isNativeApp()) return;
    void StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
    return () => { void StatusBar.setStyle({ style: Style.Default }).catch(() => {}); };
  }, []);

  return (
    <main className="entry">
      <div className="entry-art" aria-hidden="true">
        <div className="entry-frame">
          <LilyArt className="entry-svg" />
          <p className="entry-caption">From someday to started.</p>
        </div>
      </div>
      <div className="entry-copy">
        {/* The original sign-in page's name and line, in its own display and lede styles */}
        <h1 className="display">Bloom</h1>
        <p className="lede entry-lede">A quiet place for unfinished ideas. Plant one, take a small step, watch it grow.</p>
        <div className="entry-actions">
          <button type="button" className="btn btn-dark btn-wide" aria-describedby="entry-notice" disabled={!ready || googleBusy} onClick={async () => {
            setError("");
            setGoogleBusy(true);
            try { await signInWithGoogle(); } catch (e) { setError(e instanceof Error ? e.message : "Google sign-in failed. Please retry."); } finally { setGoogleBusy(false); }
          }}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3zM12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1c-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22zM6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1a10 10 0 0 0 0 9.2zM12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.4L6.4 10C7.2 7.7 9.4 6 12 6z"/></svg>
            Continue with Google
          </button>
          <Link href="/welcome" className="btn btn-ghost btn-wide">New to Bloom? Get to know it</Link>
        </div>
        {(cloudError || error) && (
          <div role="alert" className="entry-error">
            <p className="form-error">{error || cloudError}</p>
            {cloudError && !ready && <button className="btn btn-ghost btn-sm" onClick={() => window.location.reload()}>Try again</button>}
          </div>
        )}
        <p id="entry-notice" className="entry-notice">By signing in, you agree to our <Link href="/privacy">Privacy Policy</Link>.</p>
      </div>
    </main>
  );
}
