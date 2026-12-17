"use client";

import Link from "next/link";
import type { Toast } from "@/lib/store";

// A compact card with the app icon, the message, and a way to open what it's about
export function Note({ toast, onDismiss }: { toast: Toast; onDismiss: () => void }) {
  return (
    <div className={`note-slip note-${toast.kind}`} role="status">
      <span className="note-mark" aria-hidden="true" />
      <div className="note-body">
        <strong className="note-title">{toast.title}</strong>
        {toast.body && <span className="note-text">{toast.body}</span>}
      </div>
      <div className="note-actions">
        {toast.href && (
          <Link href={toast.href} className="note-open" onClick={onDismiss}>
            Open
          </Link>
        )}
        <button type="button" className="note-close" onClick={onDismiss} aria-label="Dismiss">
          ✕
        </button>
      </div>
    </div>
  );
}
