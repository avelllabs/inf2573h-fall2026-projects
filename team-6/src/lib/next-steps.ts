/*
 * Next steps the learner chose to keep, from a practice debrief. They live in the profile's plan
 * (the same list as the first actions after onboarding), so Home can show them with a checkbox.
 */
import type { Profile } from './types';

export type PlanItem = NonNullable<Profile['plan']>[number];
export const MAX_PLAN = 8;

const hash = (t: string) => {
  let h = 0;
  for (const c of t) h = (h * 31 + c.charCodeAt(0)) | 0;
  return (h >>> 0).toString(36);
};
export const stepId = (text: string) => `step-${hash(text.trim().toLowerCase())}`;

/** A plan item for one next step: the first sentence is the title, the rest the body. */
export function stepItem(text: string, from: string): PlanItem {
  const t = text.trim();
  const cut = t.search(/(?<=[.!?])\s/);
  const title = (cut > 0 ? t.slice(0, cut) : t).slice(0, 160);
  const rest = cut > 0 ? t.slice(cut + 1).trim() : '';
  return {
    id: stepId(t),
    title,
    body: [rest, from].filter(Boolean).join(' · ').slice(0, 300),
    href: '/app/learn',
    icon: 'Footprints',
    tint: 'indigo',
    done: false,
  };
}

export const hasStep = (plan: PlanItem[] | null | undefined, text: string) =>
  (plan || []).some((p) => p.id === stepId(text));

/**
 * The plan with this step added. Finished items make room first; if every slot is still open,
 * returns null so the caller can say the list is full rather than dropping something silently.
 */
export function addStep(
  plan: PlanItem[] | null | undefined,
  text: string,
  from: string,
): PlanItem[] | null {
  const list = [...(plan || [])];
  if (hasStep(list, text)) return list;
  while (list.length >= MAX_PLAN) {
    const done = list.findIndex((p) => p.done);
    if (done < 0) return null;
    list.splice(done, 1);
  }
  return [...list, stepItem(text, from)];
}

export const openSteps = (plan: PlanItem[] | null | undefined) =>
  (plan || []).filter((p) => p.id.startsWith('step-'));
