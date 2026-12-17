import type { CSSProperties } from "react";
import { personColor } from "@/lib/community";

// A teammate's picture: their initial on their flower's colour. Your own uses Avatar, which can show your photo.
export function PersonAvatar({ name, size = 44 }: { name: string; size?: number }) {
  const style = { width: size, height: size, fontSize: size * 0.42, "--person": `var(--petal-${personColor(name)})` } as CSSProperties;
  return <span className="avatar person-avatar" style={style} aria-hidden="true">{Array.from(name)[0]?.toUpperCase()}</span>;
}
