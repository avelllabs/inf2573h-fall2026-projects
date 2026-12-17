"use client";

import { Avatar } from "@/components/AccountMenu";

function hostOf(uri: string) {
  try { return new URL(uri).host; } catch { return uri; }
}

// The question on the connector's permission page: who's signed in, what the assistant could do, Allow or not
export function ConsentChoice({ assistant, email, returnTo, sending, onAnswer, onSwitch }: {
  assistant: string;
  email: string;
  returnTo: string;
  sending: "allow" | "deny" | null;
  onAnswer: (allow: boolean) => void;
  onSwitch: () => void;
}) {
  return (
    <>
      <div className="consent-who">
        <Avatar size={36} />
        <p className="sub">Signed in as {email}</p>
        <button type="button" className="link" disabled={sending !== null} onClick={onSwitch}>Use another account</button>
      </div>

      <section className="card stack" aria-labelledby="can-h">
        <h2 id="can-h" className="section-title">{assistant} will be able to</h2>
        <ul>
          <li>See your ideas, their steps and today&apos;s list</li>
          <li>Read the notes and voice memo transcripts on your Materials shelf</li>
          <li>Plant ideas, add steps, change reminders and tick steps done</li>
        </ul>
        <h2 className="section-title">It can&apos;t</h2>
        <ul>
          <li>Delete anything, or open your photos and files</li>
        </ul>
      </section>

      <p className="fine">You&apos;ll go back to {hostOf(returnTo)}. You can disconnect {assistant} any time in Settings.</p>
      <div className="consent-actions">
        <button type="button" className="btn btn-dark" disabled={sending !== null} onClick={() => onAnswer(true)}>
          {sending === "allow" ? "Allowing…" : "Allow"}
        </button>
        <button type="button" className="btn btn-ghost" disabled={sending !== null} onClick={() => onAnswer(false)}>
          {sending === "deny" ? "Saying no…" : "Don't allow"}
        </button>
      </div>
    </>
  );
}
