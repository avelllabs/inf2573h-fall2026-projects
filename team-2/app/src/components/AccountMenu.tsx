"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useBloom } from "@/lib/store";

export function Avatar({ size = 30 }: { size?: number }) {
  const { profile, data } = useBloom();
  const photo = data.account?.avatar;
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- small data URL */}
      {photo ? <img src={photo} alt="" /> : (profile?.name.charAt(0).toUpperCase() ?? "?")}
    </span>
  );
}

// The avatar opens a small menu: Profile, Settings, Sign out.
// "up" sits in the sidebar's bottom corner; "down" is the phone version at the top of the page.
export function AccountMenu({ placement = "up", compact = false }: { placement?: "up" | "down"; compact?: boolean }) {
  const { profile, signOut } = useBloom();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const path = usePathname();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Close after moving to another page
  const [lastPath, setLastPath] = useState(path);
  if (path !== lastPath) {
    setLastPath(path);
    setOpen(false);
  }

  if (!profile) return null;
  const on = path === "/profile" || path === "/settings";

  return (
    <div className={`account ${placement} ${compact ? "compact" : ""}`} ref={root}>
      <button type="button" className={`account-btn ${on ? "on" : ""}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Avatar size={compact ? 32 : 30} />
        {!compact && <span className="account-name">{profile.name}</span>}
        {!compact && (
          <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" className="account-chev"><path d="M4 10l4-4l4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
        )}
        <span className="sr-only">Account menu</span>
      </button>
      {open && (
        <div className="account-menu" role="menu">
          <div className="account-who">
            <Avatar size={36} />
            <span>
              <strong>{profile.name}</strong>
              <span className="fine">{profile.cloud ? "Your synced garden" : "Your temporary demo garden"}</span>
            </span>
          </div>
          <Link role="menuitem" href="/profile" className={path === "/profile" ? "on" : ""}>Profile</Link>
          <Link role="menuitem" href="/settings" className={path === "/settings" ? "on" : ""}>Settings</Link>
          <button type="button" role="menuitem" className="account-out" onClick={async () => { if (await signOut()) router.replace("/"); }}>Sign out</button>
        </div>
      )}
    </div>
  );
}
