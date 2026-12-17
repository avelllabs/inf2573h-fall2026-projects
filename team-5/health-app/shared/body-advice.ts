import { BODY_MEASUREMENT_KEYS, emptyBodyMeasurements, validBodyDate, validateBodyRecordDraft, type BodyMeasurementKey, type BodyMeasurements } from './body.ts';
export type BodyAdviceInput = { request_id: string; message: string; local_date: string; locale: 'en' | 'zh-CN' };
export type BodyAdviceResult = { status: 'draft' | 'clarify'; localDate: string; measurements: BodyMeasurements; ageYears: number | null; note: string; question: string | null };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const record = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const exact = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
export function parseBodyAdviceInput(value: unknown): BodyAdviceInput {
  if (!record(value) || !exact(value, ['request_id', 'message', 'local_date', 'locale']) || typeof value.request_id !== 'string' || !uuid.test(value.request_id) ||
      typeof value.message !== 'string' || !value.message.trim() || value.message.length > 4000 || !validBodyDate(value.local_date) || !['en', 'zh-CN'].includes(value.locale as string)) throw new Error('Enter your measurements with units and a valid date.');
  return { request_id: value.request_id, message: value.message.trim(), local_date: value.local_date, locale: value.locale as BodyAdviceInput['locale'] };
}
const fieldWords: Record<BodyMeasurementKey, RegExp> = {
  weightKg: /weight|weigh|体重/i, heightCm: /height|tall|身高/i, waistCm: /waist|腰围/i, hipCm: /hips?|臀围/i,
  chestCm: /chest|胸围/i, upperArmCm: /upper\s*arm|上臂围|臂围/i, thighCm: /thigh|大腿围/i,
};
const aliases = { kg: 'kg|kilograms?|公斤|千克', lb: 'lbs?|pounds?|磅', cm: 'cm|centimet(?:er|re)s?|厘米|公分', m: 'm|met(?:er|re)s?|米', in: 'inches|inch|in|英寸' };
/** Evidence must quote the message and contain the same number immediately followed by the declared unit. */
export function normalizeBodyExtraction(value: unknown, input: BodyAdviceInput): BodyAdviceResult {
  if (!record(value) || !exact(value, ['status', 'measurements', 'ageYears', 'ageEvidence', 'localDate', 'dateEvidence', 'question']) ||
      !['draft', 'clarify'].includes(value.status as string) || !Array.isArray(value.measurements) || value.measurements.length > 7 ||
      !(value.question === null || typeof value.question === 'string' && value.question.trim() && value.question.length <= 500)) throw new Error('Invalid body draft.');
  if (value.status === 'clarify') {
    if (!value.question || value.measurements.length || value.ageYears !== null || value.ageEvidence !== null || value.localDate !== null || value.dateEvidence !== null) throw new Error('Invalid clarification.');
    return { status: 'clarify', localDate: input.local_date, measurements: emptyBodyMeasurements(), ageYears: null, note: '', question: value.question as string };
  }
  const measurements = emptyBodyMeasurements(); const seen = new Set<string>();
  for (const item of value.measurements) {
    if (!record(item) || !exact(item, ['field', 'value', 'unit', 'evidence']) || !BODY_MEASUREMENT_KEYS.includes(item.field as BodyMeasurementKey) || seen.has(item.field as string) ||
        typeof item.value !== 'number' || !Number.isFinite(item.value) || item.value <= 0 || typeof item.unit !== 'string' || !(item.unit in aliases) ||
        typeof item.evidence !== 'string' || !item.evidence || item.evidence.length > 500 || !input.message.includes(item.evidence)) throw new Error('Unverified measurement.');
    const field = item.field as BodyMeasurementKey; const unit = item.unit as keyof typeof aliases;
    if (field === 'weightKg' ? !['kg', 'lb'].includes(unit) : !['cm', 'm', 'in'].includes(unit)) throw new Error('Measurement unit does not match.');
    // A bare mass in an explicitly selected Body update is weight; dimensions need their body-part label.
    if (field !== 'weightKg' && !fieldWords[field].test(item.evidence)) throw new Error('Name the body measurement.');
    const matches = [...item.evidence.matchAll(new RegExp('(?:^|[^\\d.−-])(\\d+(?:\\.\\d+)?)\\s*(?:' + aliases[unit] + ')(?![a-z])', 'gi'))];
    const allMeasurements = [...item.evidence.matchAll(new RegExp('(?:^|[^\\d.−-])(\\d+(?:\\.\\d+)?)\\s*(?:' + Object.values(aliases).join('|') + ')(?![a-z])', 'gi'))];
    if (allMeasurements.length !== 1 || matches.length !== 1 || Number(matches[0][1]) !== item.value) throw new Error('Measurement evidence does not match.');
    const factor = unit === 'lb' ? 0.45359237 : unit === 'm' ? 100 : unit === 'in' ? 2.54 : 1;
    measurements[field] = Math.round((item.value * factor + Number.EPSILON) * 100) / 100; seen.add(field);
  }
  let ageYears: number | null = null;
  if (value.ageYears !== null) {
    if (typeof value.ageYears !== 'number' || !Number.isInteger(value.ageYears) || value.ageYears < 0 || value.ageYears > 120 ||
        typeof value.ageEvidence !== 'string' || !value.ageEvidence || value.ageEvidence.length > 500 || !input.message.includes(value.ageEvidence)) throw new Error('Unverified age.');
    const ages = [...value.ageEvidence.matchAll(/(?:\bage(?:d)?\s*[:：]?\s*|年龄\s*[:：]?\s*)(\d{1,3})(?![\d.])|(?:^|[^\d.−-])(\d{1,3})\s*(?:years?\s*old\b|岁)/gi)].map(match => Number(match[1] ?? match[2]));
    if (!ages.length || ages.some(age => age !== value.ageYears)) throw new Error('Unverified age.');
    ageYears = value.ageYears;
  } else if (value.ageEvidence !== null) throw new Error('Unverified age.');
  let localDate = input.local_date;
  if (value.localDate !== null) {
    if (!validBodyDate(value.localDate) || typeof value.dateEvidence !== 'string' || !input.message.includes(value.dateEvidence) ||
        !(value.dateEvidence.includes(value.localDate) || value.localDate === input.local_date && /today|今天|今日/i.test(value.dateEvidence))) throw new Error('Use an explicit measurement date.');
    localDate = value.localDate;
  } else if (value.dateEvidence !== null || /yesterday|tomorrow|\bago\b|\blast\b|昨天|前天|明天|上周|上个月|上月/.test(input.message.toLowerCase())) throw new Error('Clarify the measurement date.');
  if (!validateBodyRecordDraft({ id: input.request_id, localDate, ...measurements, ageYears, note: '', source: 'chat' }) || value.question !== null) throw new Error('Check measurement bounds.');
  return { status: 'draft', localDate, measurements, ageYears, note: '', question: null };
}
export function parseBodyAdviceResult(value: unknown): BodyAdviceResult {
  if (!record(value) || !exact(value, ['status', 'localDate', 'measurements', 'ageYears', 'note', 'question']) || !validBodyDate(value.localDate) || !record(value.measurements) ||
      !exact(value.measurements, BODY_MEASUREMENT_KEYS) || value.note !== '') throw new Error('The body draft could not be verified.');
  if (value.status === 'draft') {
    if (!validateBodyRecordDraft({ id: '71111111-1111-4111-8111-111111111111', localDate: value.localDate, ...value.measurements, ageYears: value.ageYears, note: '', source: 'chat' }) || value.question !== null) throw new Error('The body draft could not be verified.');
  } else if (value.status === 'clarify') {
    const measurements = value.measurements;
    if (BODY_MEASUREMENT_KEYS.some(key => measurements[key] !== null) || value.ageYears !== null || typeof value.question !== 'string' || !value.question.trim() || value.question.length > 500) throw new Error('Invalid clarification.');
  } else throw new Error('Invalid body draft.');
  return value as BodyAdviceResult;
}
