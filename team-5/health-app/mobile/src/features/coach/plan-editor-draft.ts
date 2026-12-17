import type { CoachProposal, EditablePlanChange, PlanChange } from '../../../../shared/coach';
import { draftToStructure, itemToDraft, optionalNumber, parseWorkoutInstructions, workoutInstructions, type WorkoutDraft, type WorkoutItemDraft } from '../../lib/workout-editor';

export type EditablePlanDraft = { source: PlanChange; title: string; notes: string; workout: WorkoutDraft };
export type PlanCardAnchor = { x: number; y: number; width: number; height: number };
/** Window coordinates; invalid/offscreen anchors use a short, bounded expansion. */
export function editorMotionGeometry(origin: PlanCardAnchor | undefined, card: PlanCardAnchor, viewport: { width: number; height: number }) {
  if (!origin || ![origin.x, origin.y, origin.width, origin.height].every(Number.isFinite) || origin.width <= 0 || origin.height <= 0 ||
    origin.x + origin.width <= 0 || origin.x >= viewport.width || origin.y + origin.height <= 0 || origin.y >= viewport.height || card.width <= 0 || card.height <= 0) return { x: 0, y: 32, scaleX: .92, scaleY: .92 };
  return { x: Math.max(-viewport.width, Math.min(viewport.width, origin.x + origin.width / 2 - card.x - card.width / 2)),
    y: Math.max(-viewport.height, Math.min(viewport.height, origin.y + origin.height / 2 - card.y - card.height / 2)),
    scaleX: Math.max(.25, Math.min(1, origin.width / card.width)), scaleY: Math.max(.2, Math.min(1, origin.height / card.height)) };
}
export function stableDraft(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(stableDraft).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, entry]) => JSON.stringify(key) + ':' + stableDraft(entry)).join(',') + '}';
  return JSON.stringify(value);
}
export function editableChanges(changes: PlanChange[]): EditablePlanChange[] {
  return changes.map(({ plan_id, title, instructions, structured_payload }) => ({ plan_id, title, instructions, structured_payload }));
}
export function proposalDraft(proposal: CoachProposal): EditablePlanDraft[] {
  return proposal.changes.map(source => ({ source, title: source.title,
    notes: parseWorkoutInstructions(source.instructions)?.notes ?? source.instructions,
    workout: { ...source.structured_payload, items: source.structured_payload.items.map((item, index) => itemToDraft(item, `${source.plan_id}:${index}`)) },
  }));
}
export function finishDraft(draft: EditablePlanDraft[], language: 'en' | 'zh'): EditablePlanChange[] {
  return draft.map(plan => {
    if (plan.source.kind === 'meal') return editableChanges([plan.source])[0];
    if (!plan.title.trim() || plan.title.length > 120) throw new Error('Enter a plan title of 1–120 characters.');
    const structured_payload = draftToStructure(plan.workout);
    // Avoid rewriting an untouched historical note just by opening the card.
    const untouched = stableDraft(structured_payload) === stableDraft(plan.source.structured_payload);
    return { plan_id: plan.source.plan_id, title: plan.title.trim(), structured_payload,
      instructions: untouched && plan.notes === (parseWorkoutInstructions(plan.source.instructions)?.notes ?? plan.source.instructions)
        ? plan.source.instructions : workoutInstructions(structured_payload, plan.notes, language) };
  });
}
/** Editing the number retains its declared basis/setup, but never historical provenance. */
export function patchDraftItem(item: WorkoutItemDraft, update: Partial<WorkoutItemDraft>): WorkoutItemDraft {
  if (update.load_kg === undefined || update.exercise !== undefined || !item.exercise?.load || update.load_kg === item.load_kg) return { ...item, ...update };
  let value: number | null = null;
  try { value = optionalNumber(update.load_kg, 0, 500, false, 2); } catch { /* Preserve typed invalid text until validation. */ }
  return { ...item, ...update, exercise: { ...item.exercise, load: { ...item.exercise.load,
    source: value === null ? 'clarification' : 'user', historySessionId: null,
    guidance: value === null ? 'Choose a load before loaded work.' : 'User-entered plan target; confirm separately for the active session.',
  } } };
}
export function draftChanged(current: EditablePlanDraft[], initial: EditablePlanDraft[]): boolean { return stableDraft(current) !== stableDraft(initial); }
