import type { StructuredPlan } from '../../../shared/coach';
import { findExercise } from '../../../shared/exercises';
import { exerciseLoadDescription } from './workout-load-presentation';

type PlanItem = StructuredPlan['items'][number];
type Prescription = NonNullable<PlanItem['exercise']>;
export type WorkoutItemDraft = {
  key: string;
  label: string;
  day: string;
  details: string;
  minutes: string;
  exercise?: Prescription | null;
  sets: string;
  reps: string;
  rest_seconds: string;
  load_kg: string;
  side: Prescription['side'];
};
export type WorkoutDraft = {
  period: string;
  time_commitment: string;
  expectations: string;
  items: WorkoutItemDraft[];
};
const numberText = (value: number | null | undefined) => value == null ? '' : String(value);

/** Keep old freeform items and nullable prescriptions intact when entering the editor. */
export function itemToDraft(item: PlanItem, key: string): WorkoutItemDraft {
  return { key, label: item.label, day: item.day, details: item.details, minutes: numberText(item.minutes),
    ...(item.exercise === undefined ? {} : { exercise: item.exercise && { ...item.exercise } }),
    sets: numberText(item.exercise?.sets), reps: numberText(item.exercise?.reps),
    rest_seconds: numberText(item.exercise?.rest_seconds), load_kg: numberText(item.exercise?.load_kg),
    side: item.exercise?.side ?? null };
}

/** Empty is unknown, not zero. Reject exponent, sign and locale-ambiguous input. */
export function optionalNumber(text: string, min: number, max: number, integer = false, decimals?: number): number | null {
  if (!text.trim()) return null;
  if (!/^\d+(?:\.\d+)?$/.test(text.trim())) throw new Error('Enter a number without units.');
  const value = Number(text);
  if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value)) ||
    (decimals !== undefined && (text.trim().split('.')[1]?.length ?? 0) > decimals)) throw new Error('Value is outside the supported range.');
  return value;
}

export function draftToItem(item: WorkoutItemDraft): PlanItem {
  if (!item.label.trim() || item.label.length > 160 || !item.day.trim() || item.day.length > 160 || !item.details.trim() || item.details.length > 2000) throw new Error('Complete each activity name, day and notes.');
  const base: PlanItem = { label: item.label, day: item.day, details: item.details, minutes: optionalNumber(item.minutes, 0, 240) };
  if (item.exercise === null) base.exercise = null;
  if (item.exercise) base.exercise = { ...item.exercise,
    sets: optionalNumber(item.sets, 1, 20, true), reps: optionalNumber(item.reps, 1, 100, true),
    rest_seconds: optionalNumber(item.rest_seconds, 0, 600, true), load_kg: optionalNumber(item.load_kg, 0, 500, false, 2), side: item.side };
  return base;
}

export function draftToStructure(draft: WorkoutDraft): StructuredPlan {
  if (!draft.period.trim() || draft.period.length > 240 || !draft.time_commitment.trim() || draft.time_commitment.length > 240 ||
    !draft.expectations.trim() || draft.expectations.length > 1000 || !draft.items.length || draft.items.length > 30) throw new Error('Complete the schedule and add 1–30 activities.');
  return { schema_version: 1, period: draft.period, time_commitment: draft.time_commitment, expectations: draft.expectations, items: draft.items.map(draftToItem) };
}

export function moveWorkoutItem<T>(items: T[], from: number, direction: -1 | 1): T[] {
  const target = from + direction;
  if (from < 0 || from >= items.length || target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[from], next[target]] = [next[target], next[from]];
  return next;
}

export function prescriptionSummary(item: PlanItem, language: 'en' | 'zh'): string {
  const p = item.exercise;
  if (!p) return '';
  const zh = language === 'zh';
  return [p.sets === null ? '' : `${p.sets} ${zh ? '组' : 'sets'}`, p.reps === null ? '' : `${p.reps} ${zh ? '次' : 'reps'}`,
    exerciseLoadDescription(p.load_kg, p.load, findExercise(p.exercise_id, p.catalog_version), language), p.rest_seconds === null ? '' : `${zh ? '休息 ' : 'rest '}${p.rest_seconds}${zh ? ' 秒' : ' s'}`,
    p.side === 'each' ? (zh ? '每侧' : 'each side') : p.side === 'alternating' ? (zh ? '交替' : 'alternating') : p.side === 'both' ? (zh ? '双侧' : 'both sides') : ''].filter(Boolean).join(' · ');
}

const instructionLabels = {
  en: { schedule: 'Current activity schedule', notes: 'Plan notes (use the current schedule for training parameters)' },
  zh: { schedule: '当前活动安排', notes: '计划备注（训练参数以上方当前活动安排为准）' },
};
const instructionEnd = '\n<!-- /form-workout:v1 -->';

/** Only our complete, length-checked envelope is split. Arbitrary legacy prose stays intact. */
export function parseWorkoutInstructions(instructions: string): { schedule: string; notes: string } | null {
  const match = /^<!-- form-workout:v1 locale=(en|zh) schedule=(\d{1,5}) notes=(\d{1,5}) -->\n/.exec(instructions);
  if (!match) return null;
  const labels = instructionLabels[match[1] as 'en' | 'zh'];
  const prefix = match[0] + labels.schedule + '\n';
  const divider = '\n\n' + labels.notes + '\n';
  const scheduleEnd = prefix.length + Number(match[2]);
  const notesStart = scheduleEnd + divider.length;
  const notesEnd = notesStart + Number(match[3]);
  if (!instructions.startsWith(prefix) || instructions.slice(scheduleEnd, notesStart) !== divider || instructions.slice(notesEnd) !== instructionEnd) return null;
  return { schedule: instructions.slice(prefix.length, scheduleEnd), notes: instructions.slice(notesStart, notesEnd) };
}

/** Regenerate the current schedule on every save; user notes remain a separate section. */
export function workoutInstructions(structure: StructuredPlan | null | undefined, notes: string, language: 'en' | 'zh'): string {
  const schedule = structure?.items.map(item => [
    `${item.day} · ${item.label}`,
    [prescriptionSummary(item, language), item.minutes === null ? '' : `${item.minutes} ${language === 'zh' ? '分钟' : 'min'}`].filter(Boolean).join(' · '),
    item.details,
  ].filter(Boolean).join('\n')).join('\n\n') || '';
  const labels = instructionLabels[language];
  const instructions = structure ? `<!-- form-workout:v1 locale=${language} schedule=${schedule.length} notes=${notes.length} -->\n${labels.schedule}\n${schedule}\n\n${labels.notes}\n${notes}${instructionEnd}` : notes.trim();
  if (instructions.length > 10000) throw new Error('The text schedule exceeds 10000 characters.');
  return instructions;
}
