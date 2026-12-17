import { exerciseCatalog, findExercise, type Exercise, type TrainingMode } from '../../../shared/exercises';

/** Form v4 groups training by type, never by difficulty. `mixed` catalog moves are shown as HIIT. */
export type TrainingType = 'cardio' | 'strength' | 'hiit' | 'mobility';
export type TypeOrOther = TrainingType | 'other';
export const trainingTypes: readonly TrainingType[] = ['cardio', 'strength', 'hiit', 'mobility'];
const modeTypes: Record<TrainingMode, TrainingType> = { cardio: 'cardio', strength: 'strength', mixed: 'hiit', mobility: 'mobility' };
const typeModes: Record<TrainingType, TrainingMode> = { cardio: 'cardio', strength: 'strength', hiit: 'mixed', mobility: 'mobility' };
const typeNames: Record<TypeOrOther, [string, string]> = { cardio: ['Cardio', '有氧'], strength: ['Strength', '力量'], hiit: ['HIIT', 'HIIT'], mobility: ['Mobility', '柔韧恢复'], other: ['Other', '其他'] };
export const trainingTypeOfMode = (mode: TrainingMode): TrainingType => modeTypes[mode];
export const trainingModeOfType = (type: TrainingType): TrainingMode => typeModes[type];
export const trainingTypeLabel = (type: TypeOrOther, zh: boolean) => typeNames[type][zh ? 1 : 0];
/** For sentences such as "a 30-minute strength session"; HIIT keeps its capitals. */
export const trainingTypeWord = (type: TrainingType, zh: boolean) => zh ? typeNames[type][1] : type === 'hiit' ? 'HIIT' : typeNames[type][0].toLowerCase();

/** The catalog's editorial difficulty, renamed for v4: beginner → Light, intermediate → Moderate, advanced → Intense. */
export type DifficultyLevel = 1 | 2 | 3;
const levels: Record<Exercise['difficulty'], DifficultyLevel> = { beginner: 1, intermediate: 2, advanced: 3 };
const levelNames: [string, string][] = [['Light', '轻松'], ['Moderate', '适中'], ['Intense', '高强度']];
export const difficultyLevel = (difficulty: Exercise['difficulty']): DifficultyLevel => levels[difficulty];
export const difficultyLabel = (level: DifficultyLevel, zh: boolean) => levelNames[level - 1][zh ? 1 : 0];

/** Body mass assumed when none is known. The result is then flagged `estimated`. */
export const ASSUMED_BODY_MASS_KG = 70;
export type KcalEstimate = { kcal: number; low: number; high: number; weightKg: number; estimated: boolean };
const knownMass = (weightKg: number | null | undefined): weightKg is number => typeof weightKg === 'number' && Number.isFinite(weightKg) && weightKg >= 20 && weightKg <= 400;
const validMet = (met: number) => Number.isFinite(met) && met > 0 && met <= 30;

/**
 * Gross estimate (v4 rule): MET × kg × minutes / 60 × 1.05, always shown as a ±20 % range.
 * Several MET rows widen the range from the lowest to the highest. No MET means no number.
 */
export function energyRange(mets: number[], minutes: number, weightKg?: number | null): KcalEstimate | null {
  return rangeOf([{ mets, minutes }], weightKg);
}
function rangeOf(parts: { mets: number[]; minutes: number }[], weightKg?: number | null): KcalEstimate | null {
  if (!parts.length) return null;
  const mass = knownMass(weightKg) ? weightKg : ASSUMED_BODY_MASS_KG;
  let low = 0, high = 0;
  for (const { mets, minutes } of parts) {
    if (!mets.length || !mets.every(validMet) || !Number.isFinite(minutes) || minutes <= 0 || minutes > 240) return null;
    const factor = mass * minutes / 60 * 1.05;
    low += Math.min(...mets) * factor; high += Math.max(...mets) * factor;
  }
  return { kcal: Math.round((low + high) / 2 * 10) / 10, low: Math.round(low * 0.8), high: Math.round(high * 1.2), weightKg: mass, estimated: !knownMass(weightKg) };
}
export const kcalPer10Min = (met: number, weightKg?: number | null) => energyRange([met], 10, weightKg);

/** Only catalog MET references count. Strength and mobility entries have none, so they get no number. */
export function exerciseMets(exercise: Pick<Exercise, 'energyReferenceIds'>): number[] {
  return exerciseCatalog.energyReferences.filter(reference => exercise.energyReferenceIds.includes(reference.id)).map(reference => reference.met);
}
export function exerciseKcalPer10Min(exercise: Pick<Exercise, 'energyReferenceIds'>, weightKg?: number | null) {
  return energyRange(exerciseMets(exercise), 10, weightKg);
}

/** Minimal plan-item shapes, so this module stays independent of the API layer. */
export type PlanItemLike = { minutes: number | null; exercise?: { exercise_id: string; catalog_version: string } | null };
export type PlanRowLike = { plan: { kind: 'workout' | 'meal'; deleted_at?: string | null }; item: PlanItemLike; date: string | null; progress?: { status: string; local_date: string } };
export const planItemExercise = (item: PlanItemLike) => item.exercise ? findExercise(item.exercise.exercise_id, item.exercise.catalog_version) : undefined;
/** Items without a catalog exercise in the bundled release are "Other"; nothing is guessed from their text. */
export function planItemType(item: PlanItemLike): TypeOrOther {
  const exercise = planItemExercise(item);
  return exercise ? trainingTypeOfMode(exercise.trainingMode) : 'other';
}
export type TypeTally = Record<TypeOrOther, number>;
const tally = (): TypeTally => ({ cardio: 0, strength: 0, hiit: 0, mobility: 0, other: 0 });
const knownMinutes = (item: PlanItemLike) => typeof item.minutes === 'number' && Number.isFinite(item.minutes) && item.minutes >= 0;

export function exerciseCountsByType(exercises: Pick<Exercise, 'trainingMode'>[] = exerciseCatalog.exercises): Record<TrainingType, number> {
  const counts = { cardio: 0, strength: 0, hiit: 0, mobility: 0 };
  for (const exercise of exercises) counts[trainingTypeOfMode(exercise.trainingMode)]++;
  return counts;
}
export function countItemsByType(items: PlanItemLike[]): TypeTally {
  const counts = tally();
  for (const item of items) counts[planItemType(item)]++;
  return counts;
}
/** Known minutes per type; `unknown` counts items whose duration is still unset (never treated as zero). */
export function minutesByType(items: PlanItemLike[]): { minutes: TypeTally; unknown: TypeTally; total: number } {
  const minutes = tally(), unknown = tally();
  for (const item of items) { const type = planItemType(item); if (knownMinutes(item)) minutes[type] += item.minutes!; else unknown[type]++; }
  return { minutes, unknown, total: Object.values(minutes).reduce((sum, value) => sum + value, 0) };
}
/** The type with the most known minutes, then the most items; null for no items. */
export function dominantType(items: PlanItemLike[]): TypeOrOther | null {
  if (!items.length) return null;
  const { minutes } = minutesByType(items), counts = countItemsByType(items);
  return ([...trainingTypes, 'other'] as TypeOrOther[]).reduce((best, type) => minutes[type] > minutes[best] || (minutes[type] === minutes[best] && counts[type] > counts[best]) ? type : best, 'cardio');
}
/** Highest catalog difficulty among linked moves (the card shows the hardest move), or null when none are linked. */
export function itemsDifficulty(items: PlanItemLike[]): DifficultyLevel | null {
  const found = items.map(planItemExercise).filter((exercise): exercise is Exercise => !!exercise).map(exercise => difficultyLevel(exercise.difficulty));
  return found.length ? Math.max(...found) as DifficultyLevel : null;
}
/** A whole-session range only when every item has a MET reference and a planned duration; never a partial total. */
export function itemsKcalRange(items: PlanItemLike[], weightKg?: number | null): KcalEstimate | null {
  const parts = items.map(item => { const exercise = planItemExercise(item); return { mets: exercise ? exerciseMets(exercise) : [], minutes: knownMinutes(item) ? item.minutes! : NaN }; });
  return rangeOf(parts, weightKg);
}

export type TrainingDayStatus = 'done' | 'todo' | 'rest';
/** Same done semantics as Today: a plan item is done only when marked done on that local date. */
export const itemDoneOn = (row: PlanRowLike, date: string) => row.progress?.status === 'done' && row.progress.local_date === date;
export const itemSettledOn = (row: PlanRowLike, date: string) => row.progress?.local_date === date && ['done', 'skipped'].includes(row.progress.status);
export function trainingDays<Row extends PlanRowLike>(rows: Row[], dates: string[]) {
  return dates.map(date => {
    const workouts = rows.filter(row => row.date === date && row.plan.kind === 'workout' && !row.plan.deleted_at);
    const timed = minutesByType(workouts.map(row => row.item));
    const status: TrainingDayStatus = !workouts.length ? 'rest' : workouts.every(row => itemDoneOn(row, date)) ? 'done' : 'todo';
    return { date, workouts, minutes: timed.total, unknownMinutes: Object.values(timed.unknown).reduce((sum, value) => sum + value, 0), status, type: dominantType(workouts.map(row => row.item)) };
  });
}

/**
 * Jumping moves are recognised from catalog data only: the controlled movementPattern `jump`
 * or an id naming a jump. In release 2026-10-09.1 that is jump_rope and jumping_jack.
 */
export const isJumpingExercise = (exercise: Pick<Exercise, 'id' | 'movementPattern'>) => exercise.movementPattern === 'jump' || /(^|_)jump/.test(exercise.id);

/**
 * "Swap move": the next exercise of the same training type in catalog order, starting after the
 * current one and wrapping, skipping moves already in this session and every jumping move.
 */
export function nextSwapExercise(current: { exerciseId: string | null; catalogVersion: string | null; trainingMode: TrainingMode }, usedExerciseIds: (string | null)[], exercises: Exercise[] = exerciseCatalog.exercises): Exercise | undefined {
  const group = exercises.filter(exercise => exercise.trainingMode === current.trainingMode);
  const used = new Set(usedExerciseIds.filter(Boolean));
  const at = current.catalogVersion === exerciseCatalog.catalogVersion ? group.findIndex(exercise => exercise.id === current.exerciseId) : -1;
  for (let step = 1; step <= group.length; step++) {
    const candidate = group[(at + step) % group.length];
    if (candidate.id !== current.exerciseId && !used.has(candidate.id) && !isJumpingExercise(candidate)) return candidate;
  }
  return undefined;
}

/**
 * Post-workout feel, in neutral v4 wording. There is no column for it yet, so the choice is written as
 * the first line of the session note and saved only when the person saves the workout.
 */
export type WorkoutFeel = 'light' | 'just_right' | 'intense';
export const workoutFeels: readonly WorkoutFeel[] = ['light', 'just_right', 'intense'];
const feelNames: Record<WorkoutFeel, [string, string]> = { light: ['Light', '轻松'], just_right: ['Just right', '刚好'], intense: ['Intense', '高强度'] };
export const workoutFeelLabel = (feel: WorkoutFeel, zh: boolean) => feelNames[feel][zh ? 1 : 0];
const feelLine = /^(?:Felt|体感)[:：] ?(.*)$/;
/** Which feel the note's first line records, if any. */
export function noteFeel(note: string): WorkoutFeel | null {
  const match = feelLine.exec(note.split('\n')[0] ?? '');
  if (!match) return null;
  return workoutFeels.find(feel => feelNames[feel].includes(match[1].trim())) ?? null;
}
/** Sets, replaces or (with null) removes the feel line, keeping everything the person wrote and the 2,000-character limit. */
export function noteWithFeel(note: string, feel: WorkoutFeel | null, zh: boolean, maxLength = 2000): string {
  const lines = note.split('\n');
  const rest = feelLine.test(lines[0] ?? '') ? lines.slice(1).join('\n') : note;
  if (!feel) return rest;
  const line = zh ? `体感：${feelNames[feel][1]}` : `Felt: ${feelNames[feel][0]}`;
  return (rest ? `${line}\n${rest}` : line).slice(0, maxLength);
}
