"use client";

import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { Avatar } from "@/components/AccountMenu";
import { PhotoCropper } from "@/components/PhotoCropper";
import { useBloom } from "@/lib/store";

export default function ProfilePage() {
  const { profile, data, updateAccount, signOut } = useBloom();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(profile?.name ?? "");
  const [email, setEmail] = useState(data.account?.email ?? "");
  const [error, setError] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [saved, setSaved] = useState(false);
  const [cropping, setCropping] = useState<File | null>(null);
  const hasPhoto = !!data.account?.avatar;

  const bloomed = data.ideas.filter((i) => i.status === "bloomed").length;
  const growing = data.ideas.filter((i) => i.status === "growing").length;
  const stepsDone = data.steps.filter((s) => s.doneAt).length;
  // The sign-up date or the first idea, whichever came first (older gardens have no sign-up date)
  const startedAt = [data.account?.joinedAt, ...data.ideas.map((i) => i.createdAt)].filter(Boolean).sort()[0];
  const started = startedAt ? new Date(startedAt).toLocaleDateString([], { month: "long", day: "numeric", year: "numeric" }) : null;

  function pick(files: FileList | null) {
    const f = files?.[0];
    if (input.current) input.current.value = "";
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      setPhotoError("Choose an image file for your photo.");
      return;
    }
    setPhotoError("");
    setCropping(f);
  }

  const cropFailed = useCallback(() => {
    setCropping(null);
    setPhotoError("That photo couldn't be opened. Try a JPG or PNG.");
  }, []);

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError("Your name can't be empty.");
      return;
    }
    if (email && !/^\S+@\S+\.\S+$/.test(email)) {
      setError("That email doesn't look right. Check it, or leave it empty.");
      return;
    }
    updateAccount({ name, email: email.trim() });
    setError("");
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  return (
    <div className="page narrow">
      <header className="page-head">
        <h1 className="display-sm">Profile</h1>
        <p className="sub">How you appear in Bloom.</p>
      </header>

      <section className="card profile-card" aria-labelledby="photo-h">
        <h2 id="photo-h" className="section-title">Photo</h2>
        <div className="profile-photo">
          <Avatar size={88} />
          <div className="profile-photo-side">
            <input ref={input} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => pick(e.target.files)} />
            <div className="row">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => input.current?.click()}>
                <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 11V3M4.5 6.5L8 3l3.5 3.5M3 13h10" /></svg>
                {hasPhoto ? "Change photo" : "Upload photo"}
              </button>
              {hasPhoto && (
                <button type="button" className="btn btn-ghost btn-sm btn-quiet-danger" onClick={() => updateAccount({ avatar: null })}>
                  <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" /></svg>
                  Remove
                </button>
              )}
            </div>
            <span className="meta">You can crop it after choosing. {profile?.cloud ? "It is saved with your account." : "It lasts for this demo visit."}</span>
            {photoError && <p className="form-error" role="alert">{photoError}</p>}
          </div>
        </div>
      </section>

      <form className="card stack" aria-labelledby="info-h" onSubmit={save} noValidate>
        <h2 id="info-h" className="section-title">Account</h2>
        <label htmlFor="p-name" className="field-label">Name</label>
        <input id="p-name" className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        <label htmlFor="p-email" className="field-label">Email <span className="meta">optional</span></label>
        <input id="p-email" className="input" type="email" value={email} placeholder="you@example.com" onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="row">
          <button type="submit" className="btn btn-dark btn-sm">Save</button>
          {saved && <span className="meta" role="status">Saved</span>}
        </div>
        <div className="signin-note">
          <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7.5" /><path d="M10 9v5M10 6.2v.1" /></svg>
          <p>
            {profile?.cloud ? <>You&apos;re signed in with Google. Your garden syncs across devices. Editing the email here changes your profile contact details, not your Google sign-in.</> : <><strong>You&apos;re exploring the demo.</strong> Your changes are temporary. Each new visit or refresh starts with a fresh demo garden.</>}
          </p>
        </div>
      </form>

      <section className="card" aria-labelledby="stats-h">
        <h2 id="stats-h" className="section-title">Your garden so far</h2>
        {started && <p className="meta">Started {started}</p>}
        <dl className="stats">
          <div><dt>Growing</dt><dd>{growing}</dd></div>
          <div><dt>In bloom</dt><dd>{bloomed}</dd></div>
          <div><dt>Steps done</dt><dd>{stepsDone}</dd></div>
          <div><dt>Materials</dt><dd>{data.materials.length}</dd></div>
        </dl>
      </section>

      {cropping && (
        <PhotoCropper
          file={cropping}
          onCancel={() => setCropping(null)}
          onError={cropFailed}
          onSave={(avatar) => {
            updateAccount({ avatar });
            setCropping(null);
          }}
        />
      )}

      <button type="button" className="btn btn-ghost btn-signout" onClick={async () => { if (await signOut()) router.replace("/"); }}>Sign out</button>
    </div>
  );
}
