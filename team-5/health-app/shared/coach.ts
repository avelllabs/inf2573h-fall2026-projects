import type { QuantifiedRecipe } from './recipes';
import type { FoodPlanItem } from './nutrition';
import type { LoadMetadata } from './workout-load';
/** Shared public contract. Provider secrets and database clients never belong here. */
export type ExercisePrescription = {
  exercise_id: string; catalog_version: string;
  sets: number | null; reps: number | null; rest_seconds: number | null; load_kg: number | null;
  side: 'both' | 'each' | 'alternating' | null;
  load?: LoadMetadata | null;
};
export type StructuredPlan = {
  schema_version: 1;
  period: string;
  time_commitment: string;
  expectations: string;
  items: { label: string; day: string; details: string; minutes: number | null; exercise?: ExercisePrescription | null; recipe?: QuantifiedRecipe | null; food?: FoodPlanItem | null }[];
};
export type PlanSnapshot = {
  id: string; title: string; kind: 'workout' | 'meal'; instructions: string;
  version: number; structured_payload: StructuredPlan | null;
};
export type PlanChange = {
  plan_id: string; expected_version: number; title: string; kind: 'workout' | 'meal';
  instructions: string; structured_payload: StructuredPlan; before: PlanSnapshot | null;
};
/** Editable values only: identity, kind, base version and before snapshots stay server-owned. */
export type EditablePlanChange = Pick<PlanChange, 'plan_id' | 'title' | 'instructions' | 'structured_payload'>;
export type CoachCurrentDraft = { proposal_id: string; changes: EditablePlanChange[] };
export type CoachTurn = {
  id: string; user_id: string; user_message: string; focus_plan_id: string | null; assistant_message: string | null;
  session_id?: string | null;
  status: 'processing' | 'completed' | 'failed'; proposal_id: string | null;
  error_code: string | null; created_at: string; updated_at: string;
};
export type CoachProposal = {
  id: string; user_id: string; turn_id: string; summary: string; rationale: string;
  session_id?: string | null;
  scope: string; changes: PlanChange[]; status: 'pending' | 'accepted' | 'rejected';
  results: { plan_id: string; version: number }[] | null;
  created_at: string; decided_at: string | null;
};
export type CoachResult = { turn: CoachTurn; proposal: CoachProposal | null };
