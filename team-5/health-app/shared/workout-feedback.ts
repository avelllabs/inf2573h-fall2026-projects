/** Self-reported feedback is separate from a completed set or a confirmed load. */
export type WorkoutFeedback = 'too_light' | 'about_right' | 'too_heavy' | 'pain';
export type WorkoutFeedbackInput = {
  eventId: string;
  sessionId: string;
  exerciseRowId: string;
  setId: string;
  exerciseId: string | null;
  catalogVersion: string | null;
  feedback: WorkoutFeedback;
};
export type WorkoutFeedbackRecord = WorkoutFeedbackInput & { userId: string; createdAt: string };

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const exactKeys = (value: Record<string, unknown>, names: string[]) => Object.keys(value).length === names.length && names.every(name => Object.hasOwn(value, name));
const uuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const rowId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value);
const inputFields = ['eventId', 'sessionId', 'exerciseRowId', 'setId', 'exerciseId', 'catalogVersion', 'feedback'];

export function validateWorkoutFeedback(value: unknown): value is WorkoutFeedback {
  return typeof value === 'string' && ['too_light', 'about_right', 'too_heavy', 'pain'].includes(value);
}

function validInputFields(value: Record<string, unknown>): boolean {
  if (!uuid(value.eventId) || !uuid(value.sessionId) || !rowId(value.exerciseRowId) || !rowId(value.setId) || !validateWorkoutFeedback(value.feedback)) return false;
  if (value.exerciseId === null || value.catalogVersion === null) return value.exerciseId === null && value.catalogVersion === null;
  return typeof value.exerciseId === 'string' && /^[a-z0-9_]{1,100}$/.test(value.exerciseId) &&
    typeof value.catalogVersion === 'string' && value.catalogVersion.trim().length > 0 && value.catalogVersion.length <= 40;
}

/** The RPC additionally checks that a non-null catalog identity actually exists. */
export function validateWorkoutFeedbackInput(value: unknown): value is WorkoutFeedbackInput {
  return record(value) && exactKeys(value, inputFields) && validInputFields(value);
}

export function validateWorkoutFeedbackRecord(value: unknown): value is WorkoutFeedbackRecord {
  return record(value) && exactKeys(value, [...inputFields, 'userId', 'createdAt']) && validInputFields(value) && uuid(value.userId) &&
    typeof value.createdAt === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value.createdAt) && Number.isFinite(Date.parse(value.createdAt));
}

/** An uncertain save must retry the same event and payload, never invent a new receipt. */
export function verifyWorkoutFeedbackReceipt(value: unknown, input: WorkoutFeedbackInput, userId: string): WorkoutFeedbackRecord {
  if (!validateWorkoutFeedbackInput(input) || !uuid(userId) || !validateWorkoutFeedbackRecord(value) || value.userId.toLowerCase() !== userId.toLowerCase() ||
      value.eventId.toLowerCase() !== input.eventId.toLowerCase() || value.sessionId.toLowerCase() !== input.sessionId.toLowerCase() ||
      value.exerciseRowId !== input.exerciseRowId || value.setId !== input.setId || value.exerciseId !== input.exerciseId ||
      value.catalogVersion !== input.catalogVersion || value.feedback !== input.feedback) {
    throw new Error('The feedback save receipt could not be verified. Retry the same feedback.');
  }
  return value;
}
