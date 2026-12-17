import { exerciseCatalog, findExercise, searchExercises } from '../../../../shared/exercises.ts';
import { CoachError } from './contract.ts';

const SEARCH_LIMIT = 12;

/** A bounded server-owned selection avoids a model round trip for routine planning.
 * Include the English teaching/safety cues; selection still is not personal clearance.
 * If the catalog grows beyond this budget, retain the existing search path.
 */
export function compactExerciseSelection() {
  const selection = {
    catalog_version: exerciseCatalog.catalogVersion,
    exercises: exerciseCatalog.exercises.map(exercise => ({
      id: exercise.id, name: exercise.nameEn, trainingMode: exercise.trainingMode,
      difficulty: exercise.difficulty, equipmentIds: exercise.equipmentIds,
      primaryMuscleIds: exercise.primaryMuscleIds,
      techniqueCues: exercise.techniqueCues.slice(0, 1).map(cue => cue.en),
      safetyCues: exercise.safetyCues.map(cue => cue.en),
    })),
  };
  return selection.exercises.length <= 80 && JSON.stringify(selection).length <= 25000 ? selection : null;
}
const nullableString = { type: ['string', 'null'] };
export const exerciseSearchTool = {
  type: 'function', name: 'search_exercises', strict: true,
  description: 'Search the trusted Form exercise catalog before selecting new exercise IDs. Saved/pending structured references can be reused without search when changing their prescriptions. Read-only, once per turn. Query matches ALL words in one exercise: use one movement name, or query=null to browse; never send a list of movement names. Optional exact equipment/muscle/training-mode filters; null means unused. Returns at most 12 entries, not user-specific safety clearance or calorie burn. Zero matches does not invalidate retained references.',
  parameters: {
    type: 'object', additionalProperties: false,
    required: ['query', 'equipment_id', 'muscle_id', 'training_mode', 'limit'],
    properties: {
      query: { ...nullableString, maxLength: 160 },
      equipment_id: { type: ['string', 'null'], enum: [...new Set(['bodyweight', ...exerciseCatalog.equipment.map(item => item.id)]), null] },
      muscle_id: { type: ['string', 'null'], enum: [...exerciseCatalog.muscles.map(item => item.id), null] },
      training_mode: { type: ['string', 'null'], enum: [...new Set(exerciseCatalog.exercises.map(item => item.trainingMode)), null] },
      limit: { type: 'integer', minimum: 1, maximum: SEARCH_LIMIT },
    },
  },
};

function invalidTool() {
  return new CoachError('INVALID_TOOL_CALL', 502, 'The coach could not look up a reliable exercise selection. No plan was changed.');
}

export function searchExerciseCatalog(argumentsJson: unknown) {
  if (typeof argumentsJson !== 'string' || argumentsJson.length > 2000) throw invalidTool();
  let value: unknown;
  try { value = JSON.parse(argumentsJson); } catch { throw invalidTool(); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalidTool();
  const args = value as Record<string, unknown>;
  const names = ['query', 'equipment_id', 'muscle_id', 'training_mode', 'limit'];
  if (Object.keys(args).some(key => !names.includes(key)) || names.some(key => !(key in args))) throw invalidTool();
  for (const key of ['query', 'equipment_id', 'muscle_id', 'training_mode']) {
    if (args[key] !== null && (typeof args[key] !== 'string' || (args[key] as string).length > 160)) throw invalidTool();
  }
  if (!Number.isInteger(args.limit) || (args.limit as number) < 1 || (args.limit as number) > SEARCH_LIMIT ||
      (args.equipment_id !== null && args.equipment_id !== 'bodyweight' && !exerciseCatalog.equipment.some(item => item.id === args.equipment_id)) ||
      (args.muscle_id !== null && !exerciseCatalog.muscles.some(item => item.id === args.muscle_id)) ||
      (args.training_mode !== null && !exerciseCatalog.exercises.some(item => item.trainingMode === args.training_mode))) throw invalidTool();
  const matches = searchExercises({
    query: typeof args.query === 'string' ? args.query.trim() : undefined,
    equipmentId: typeof args.equipment_id === 'string' ? args.equipment_id : undefined,
    muscleId: typeof args.muscle_id === 'string' ? args.muscle_id : undefined,
    trainingMode: typeof args.training_mode === 'string' ? args.training_mode : undefined,
    limit: args.limit as number,
  });
  return {
    catalog_version: exerciseCatalog.catalogVersion,
    result_count: matches.length,
    exercises: matches.map(exercise => ({
      id: exercise.id, nameEn: exercise.nameEn, nameZh: exercise.nameZh,
      trainingMode: exercise.trainingMode, movementPattern: exercise.movementPattern, difficulty: exercise.difficulty,
      equipmentIds: exercise.equipmentIds, primaryMuscleIds: exercise.primaryMuscleIds, secondaryMuscleIds: exercise.secondaryMuscleIds,
      techniqueCues: exercise.techniqueCues, safetyCues: exercise.safetyCues, energyReferenceIds: exercise.energyReferenceIds,
      sourceNotes: exercise.sourceNotes ?? [],
    })),
  };
}

/** Only persisted plan/draft references may bypass a new lookup; prose never grants access. */
export function contextExerciseIds(context: unknown): Set<string> {
  const ids = new Set<string>();
  if (!context || typeof context !== 'object' || Array.isArray(context)) return ids;
  const data = context as Record<string, unknown>;
  const pending = data.pending_draft && typeof data.pending_draft === 'object'
    ? (data.pending_draft as Record<string, unknown>).changes : [];
  for (const plans of [data.saved_plans, pending]) {
    if (!Array.isArray(plans)) continue;
    for (const plan of plans) {
      const items = plan?.structured_payload?.items;
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        const ref = item?.exercise;
        if (ref && typeof ref.exercise_id === 'string' && typeof ref.catalog_version === 'string' &&
            findExercise(ref.exercise_id, ref.catalog_version)) ids.add(ref.exercise_id);
      }
    }
  }
  return ids;
}

/** Model text cannot cite a catalog ID merely because it guessed a real one. */
export function assertRetrievedExercises(value: unknown, allowedIds: ReadonlySet<string>): void {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const proposal = (value as Record<string, unknown>).proposal;
  if (!proposal || typeof proposal !== 'object' || Array.isArray(proposal)) return;
  const changes = (proposal as Record<string, unknown>).changes;
  if (!Array.isArray(changes)) return;
  for (const change of changes) {
    const items = change?.structured_payload?.items;
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      const ref = item?.exercise;
      if (ref && (typeof ref.exercise_id !== 'string' || typeof ref.catalog_version !== 'string' ||
          !allowedIds.has(ref.exercise_id) || !findExercise(ref.exercise_id, ref.catalog_version))) {
        throw new CoachError('INVALID_MODEL_OUTPUT', 502, 'The coach returned an exercise outside the verified selection. No plan was changed.');
      }
    }
  }
}
