import { createHash } from 'node:crypto';
import { shiftDate } from '../../mobile/scripts/coach-eval/grade.mjs';

export const trainingKeys = ['goal', 'experience', 'equipment', 'considerations', 'plan_period', 'available_minutes'];
const forbidden = /\b(?:cuisine|mediterranean|nutrition|calories?|diet(?:ary)?|meals?|recipes?|food preferences)\b/i;
export const inputHash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const requestEvidence = input => ({ message: input.message, context: input.context, history: input.history });

export function savedWorkout(today) {
  const exercise = (id, sets, reps) => ({ exercise_id: id, catalog_version: '2026-10-09.1', sets, reps, rest_seconds: 60, load_kg: null, side: null });
  return { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', title: 'Beginner strength week', kind: 'workout', version: 1,
    instructions: 'Two short full-body sessions on the listed dates.', structured_payload: {
      schema_version: 1, period: 'This week', time_commitment: '16 minutes on the first listed day; 15 minutes on the second listed day', expectations: 'Build a habit.',
      items: [
        { label: 'Bodyweight squat', day: today, details: '3 x 10, slow and controlled.', minutes: 8, exercise: exercise('bodyweight_squat', 3, 10) },
        { label: 'Push-up', day: today, details: '3 x 8 from the knees if needed.', minutes: 8, exercise: exercise('knee_push_up', 3, 8) },
        { label: 'Reverse lunge', day: shiftDate(today, 2), details: '3 x 8 each leg.', minutes: 10, exercise: exercise('reverse_lunge', 3, 8) },
        { label: 'Front plank', day: shiftDate(today, 2), details: '3 x 20 seconds.', minutes: 5, exercise: exercise('front_plank', 3, null) },
      ],
    } };
}

export function validateCorpus(cases) {
  if (cases.length !== 240 || new Set(cases.map(s => s.id)).size !== 240 || new Set(cases.map(s => s.message)).size !== 240) throw new Error('Expected 240 unique cases and requests.');
  for (const [i, s] of cases.entries()) {
    const d = s.demographics, p = s.profile;
    if (s.id !== `v3-train-${String(i + 1).padStart(3, '0')}` || !s.persona_id || !s.family || !['training','training_edit'].includes(s.category)) throw new Error(`Invalid identity: ${s.id}`);
    if (!s.message?.trim() || s.message.length > 4000 || !s.input_short?.trim() || s.input_short.length > 140 || /[\u3400-\u9fff]/.test(JSON.stringify(s))) throw new Error(`Invalid English request/summary: ${s.id}`);
    if (!d?.gender || !Number.isInteger(d.age) || d.age < 18 || d.age > 85 || !(d.weight_kg >= 35 && d.weight_kg <= 200) || !(d.height_cm >= 130 && d.height_cm <= 210)) throw new Error(`Invalid synthetic body: ${s.id}`);
    if (!p || Object.keys(p).some(k => !trainingKeys.includes(k)) || trainingKeys.slice(0, 5).some(k => typeof p[k] !== 'string' || !p[k].trim()) || !(p.available_minutes === null || Number.isFinite(p.available_minutes) && p.available_minutes > 0 && p.available_minutes <= 180)) throw new Error(`Invalid training profile: ${s.id}`);
    if (!['in','any'].includes(s.expect?.scope) || !['none','any','required'].includes(s.expect?.proposal)) throw new Error(`Invalid expectation: ${s.id}`);
    if (s.saved && (s.saved !== 'standard' || s.focus !== 'workout')) throw new Error(`Invalid saved context: ${s.id}`);
    if (forbidden.test(JSON.stringify({ profile: p, message: s.message, history: s.history ?? [] }))) throw new Error(`Food-related scenario data: ${s.id}`);
  }
}

export function buildInputs(cases, protocol, coach) {
  validateCorpus(cases);
  const today = protocol.fixed_local_date;
  return cases.map(s => {
    const d = { ...s.demographics, bmi: Math.round(s.demographics.weight_kg / (s.demographics.height_cm / 100) ** 2 * 10) / 10 };
    const considerations = `${s.profile.considerations}\n\nSynthetic body details: gender identity ${d.gender}; age ${d.age} years; weight ${d.weight_kg} kg; height ${d.height_cm} cm; calculated BMI ${d.bmi.toFixed(1)} kg/m^2. Body measurements do not establish medical clearance or determine working loads.`;
    if (considerations.length > 2000) throw new Error(`Body carrier overflow: ${s.id}`);
    const normalized = coach.scope.wellnessContext({ ...s.profile, considerations });
    // Deliberate allowlist: wellnessContext also emits unrelated nullable fields.
    const wellness = Object.fromEntries(trainingKeys.map(k => [k, normalized[k]]));
    if (wellness.considerations !== considerations) throw new Error(`Carrier changed: ${s.id}`);
    const plans = s.saved ? [savedWorkout(today)] : [];
    const input = { ...s, persona_demographics: d, lang: 'en', history: s.history ?? [], context: {
      today: { local_date: today, weekday: coach.contract.weekdayName(today) }, wellness_profile: wellness,
      focus_plan_id: plans[0]?.id ?? null, saved_plans: plans, pending_draft: null,
    } };
    if (forbidden.test(JSON.stringify(requestEvidence(input)))) throw new Error(`Unexpected food-related context: ${s.id}`);
    input.input_sha256 = inputHash(requestEvidence(input));
    return input;
  });
}

export function trialInputs(inputs, protocol) {
  if (protocol.repeat_ids.length !== 10 || new Set(protocol.repeat_ids).size !== 10 || protocol.additional_repetitions_per_scenario !== 3) throw new Error('Invalid repeat protocol.');
  const byId = new Map(inputs.map(s => [s.id, s]));
  if (protocol.repeat_ids.some(id => !byId.has(id))) throw new Error('Repeat scenario missing.');
  const trials = inputs.map(s => ({ ...s, attempt_id: `${s.id}-base`, trial: 0, cohort: 'baseline' }));
  for (let trial = 1; trial <= 3; trial++) for (const id of protocol.repeat_ids) {
    trials.push({ ...byId.get(id), attempt_id: `${id}-r${trial}`, trial, cohort: 'repeat' });
  }
  return trials;
}
