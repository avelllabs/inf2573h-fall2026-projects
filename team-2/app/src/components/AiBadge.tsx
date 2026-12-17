import type { SuggestedBy } from "@/lib/types";

// The one mark for anything the AI suggested, so it's never mixed up with what the person wrote.
// When there's no AI key (or the AI fails), Bloom's built-in rules stand in, and the mark says "Rules" instead.
export function Sparkle({ size = 12 }: { size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" className="sparkle">
      <path d="M7 1.5l1.5 4.2L12.7 7.2L8.5 8.7L7 12.9L5.5 8.7L1.3 7.2L5.5 5.7z" fill="currentColor" />
      <path d="M12.6 10.4l.6 1.6l1.6.6l-1.6.6l-.6 1.6l-.6-1.6l-1.6-.6l1.6-.6z" fill="currentColor" />
    </svg>
  );
}

export function AiBadge({ by, label }: { by?: SuggestedBy | null; label?: string }) {
  const rules = by === "rules";
  return (
    <span className={`ai-badge ${rules ? "is-rules" : ""}`} title={rules ? "Written by Bloom's simple rules, because the AI isn't connected" : "Suggested by AI"}>
      <Sparkle />
      {label ?? (rules ? "Rules" : "AI")}
    </span>
  );
}
