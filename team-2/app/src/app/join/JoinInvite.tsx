"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LilyArt } from "@/components/LilyArt";
import { appJoinLink, rememberJoin } from "@/lib/join";
import { useBloom } from "@/lib/store";

export function JoinInvite({ garden }: { garden: string | null }) {
  const { ready, profile } = useBloom();
  const router = useRouter();

  // Signed in, Community offers to join straight away; signed out, the garden waits through sign-in
  const openWeb = () => {
    if (!garden) return;
    rememberJoin(garden);
    router.push(profile ? "/community" : "/");
  };

  if (!garden) {
    return (
      <main className="join-page page narrow">
        <Link href="/" className="lp-brand">Bloom</Link>
        <h1 className="h1">This invite is missing its garden</h1>
        <p className="sub">Ask your friend to send the invite again from Bloom on their iPhone.</p>
        <p><Link href="/" className="btn btn-blue">Go to Bloom</Link></p>
      </main>
    );
  }

  return (
    <main className="join-page page narrow">
      <Link href="/" className="lp-brand">Bloom</Link>
      <div className="join-art" aria-hidden="true"><LilyArt className="lp-art-svg" /></div>
      <header className="page-head">
        <p className="eyebrow">A garden invite</p>
        <h1 className="h1">Join <span data-replay-private>{garden}</span></h1>
        <p className="sub">A friend invited you to grow a garden together on Bloom, one small step at a time.</p>
      </header>
      <div className="join-actions">
        <a href={appJoinLink(garden)} className="btn btn-blue">Open in the Bloom app</a>
        <button type="button" className="btn lp-btn-pink" onClick={openWeb} disabled={!ready}>Use Bloom on the web</button>
      </div>
      <p className="community-note">
        Team gardens are a preview. Joining sets up this garden in your own Bloom with sample teammates. Shared gardens
        aren&apos;t connected yet, so you won&apos;t see your friend&apos;s flowers. If the app button does nothing, Bloom
        isn&apos;t installed on this device: use the web instead.
      </p>
    </main>
  );
}
