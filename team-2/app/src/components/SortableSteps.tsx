"use client";

import { useEffect, useRef, useState } from "react";
import { useBloom } from "@/lib/store";
import type { Step } from "@/lib/types";

export type DragHandle = { dragging: boolean; handle: React.ReactNode };

type Props = {
  steps: Step[];
  label: string;
  renderRow: (step: Step, drag: DragHandle) => React.ReactNode;
  // Rows that stay put under the sortable ones, such as steps already done today
  tail?: React.ReactNode;
};

// A list of steps the person can put in their own order: drag the handle with a mouse or finger,
// or focus the handle and use the up and down arrow keys.
export function SortableSteps({ steps, label, renderRow, tail }: Props) {
  const { reorderSteps } = useBloom();
  const listRef = useRef<HTMLUListElement>(null);
  const [preview, setPreview] = useState<string[] | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const refocus = useRef<string | null>(null);

  const byId = new Map(steps.map((s) => [s.id, s]));
  const ids = (preview ?? steps.map((s) => s.id)).filter((id) => byId.has(id));
  const sortable = steps.length > 1;

  // Keep keyboard focus on the handle after a step moves
  useEffect(() => {
    if (!refocus.current) return;
    listRef.current?.querySelector<HTMLButtonElement>(`[data-handle="${refocus.current}"]`)?.focus();
    refocus.current = null;
  });

  // Follow the pointer on the window: the dragged row moves in the page as the list reorders,
  // which would drop a pointer capture held by its handle
  const drag = useRef<{ id: string; order: string[] } | null>(null);

  function onPointerDown(e: React.PointerEvent<HTMLButtonElement>, id: string) {
    if (e.button !== 0) return;
    e.preventDefault();
    drag.current = { id, order: ids };
    setDragId(id);
    setPreview(ids);

    const move = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d || !listRef.current) return;
      const others = Array.from(listRef.current.querySelectorAll<HTMLElement>("[data-sortable]")).filter((r) => r.dataset.stepId !== d.id);
      let at = others.findIndex((r) => {
        const box = r.getBoundingClientRect();
        return ev.clientY < box.top + box.height / 2;
      });
      if (at === -1) at = others.length;
      const next = others.map((r) => r.dataset.stepId!);
      next.splice(at, 0, d.id);
      if (next.join() !== d.order.join()) {
        d.order = next;
        setPreview(next);
      }
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      const d = drag.current;
      drag.current = null;
      setDragId(null);
      setPreview(null);
      if (d && d.order.join() !== ids.join()) {
        reorderSteps(d.order);
        setSaid(`Moved to position ${d.order.indexOf(d.id) + 1} of ${d.order.length}.`);
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, id: string) {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    const from = ids.indexOf(id);
    const to = e.key === "ArrowUp" ? from - 1 : from + 1;
    if (to < 0 || to >= ids.length) return;
    const next = [...ids];
    next.splice(from, 1);
    next.splice(to, 0, id);
    refocus.current = id;
    reorderSteps(next);
    setSaid(`Moved to position ${to + 1} of ${next.length}.`);
  }

  return (
    <>
      <ul className={`steps ${dragId ? "is-sorting" : ""}`} ref={listRef} aria-label={label}>
        {ids.map((id, i) => {
          const step = byId.get(id)!;
          const handle = sortable ? (
            <button
              type="button"
              className="drag-handle"
              data-handle={id}
              aria-label={`Move "${step.text}". Position ${i + 1} of ${ids.length}. Use the up and down arrow keys.`}
              onPointerDown={(e) => onPointerDown(e, id)}
              onKeyDown={(e) => onKeyDown(e, id)}
            >
              <svg viewBox="0 0 12 18" width="10" height="16" aria-hidden="true">
                {[3, 9, 15].map((y) => [3, 9].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.5" fill="currentColor" />))}
              </svg>
            </button>
          ) : null;
          return renderRow(step, { dragging: dragId === id, handle });
        })}
        {tail}
      </ul>
      <p className="sr-only" aria-live="polite">{said}</p>
    </>
  );
}
