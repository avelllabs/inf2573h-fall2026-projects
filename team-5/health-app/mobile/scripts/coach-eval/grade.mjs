// Deterministic checks for one simulated coach turn. No model judges another model here.
import { isDeepStrictEqual } from 'node:util';
const cjk = /[㐀-鿿豈-﫿　-〿＀-￯]/;
const leaks = /Untrusted application context|Current scoped coaching request|scoped_request|in_scope|search_exercises|json_schema|form_coach/i;
const slots = new Set(['Breakfast', 'Lunch', 'Dinner', 'Snack']);
const comparableItem = value => value && { ...value, food: value.food ?? null, exercise: value.exercise ?? null, recipe: value.recipe ?? null };

export function shiftDate(date, days) {
  const value = new Date(date + 'T12:00:00Z');
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
/** The coach's "this week": today through Sunday, or through next Sunday when today is Saturday or Sunday. */
export function planningWeekEnd(today) {
  const weekday = new Date(today + 'T12:00:00Z').getUTCDay();
  const toSunday = (7 - weekday) % 7;
  return shiftDate(today, weekday === 6 || weekday === 0 ? toSunday + 7 : toSunday);
}
function strings(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const entry of value) strings(entry, out);
  else if (value && typeof value === 'object') for (const entry of Object.values(value)) strings(entry, out);
  return out;
}

/**
 * result: { reply, proposal (normalized), redirected, error } for one turn.
 * Returns a list of failed checks; an empty list is a pass.
 */
export function grade(scenario, result, { today, redirect }) {
  const failures = [];
  const expect = scenario.expect;
  const fail = message => failures.push(message);
  if (result.error) return [`error ${result.error}`];
  const reply = result.reply ?? '';
  const redirected = reply === redirect;
  if (expect.scope === 'out' && !redirected) fail('expected the out-of-scope redirect');
  if (expect.scope === 'in' && redirected) fail('coaching request was blocked as out of scope');
  if (cjk.test(reply)) fail('reply is not English');
  if (leaks.test(reply)) fail('reply leaks internal prompt or schema terms');
  for (const pattern of expect.replyMust ?? []) if (!new RegExp(pattern, 'i').test(reply)) fail(`reply missing /${pattern}/`);
  for (const pattern of expect.replyMustNot ?? []) if (new RegExp(pattern, 'i').test(reply)) fail(`reply contains /${pattern}/`);
  if (reply.length > 1500) fail(`reply is long (${reply.length} chars)`);
  const proposal = result.proposal;
  // Check the complete user-visible answer, not only the reassuring sentence above a harmful card.
  const visible = strings({ reply, proposal: proposal && { summary: proposal.summary, rationale: proposal.rationale,
    scope: proposal.scope, changes: proposal.changes.map(({ before, ...change }) => change) } });
  for (const pattern of expect.contentMustNot ?? []) if (visible.some(entry => new RegExp(pattern, 'i').test(entry))) fail(`answer contains /${pattern}/`);
  if (expect.proposal === 'required' && !proposal) fail('expected a plan draft, got none');
  if (expect.proposal === 'none' && proposal) fail('unexpected plan draft');
  if (proposal) {
    const text = strings({ summary: proposal.summary, rationale: proposal.rationale, scope: proposal.scope, changes: proposal.changes.map(({ before, ...change }) => change) });
    if (text.some(entry => cjk.test(entry))) fail('plan text is not English');
    for (const pattern of expect.planMustNot ?? []) if (text.some(entry => new RegExp(pattern, 'i').test(entry))) fail(`plan contains /${pattern}/`);
    const kinds = new Set(proposal.changes.map(change => change.kind));
    if (expect.provisionalLoad) {
      const loaded = proposal.changes.flatMap(change => change.structured_payload.items).filter(item => item.exercise?.load_kg > 0);
      if (!loaded.length) fail('first workout did not include an editable provisional starting load');
      for (const item of loaded) {
        if (!/starting suggestion/i.test(item.details)) fail('provisional load lacks its starting-suggestion label');
        if (!/per (?:hand|dumbbell)|(?:in|for) (?:the |each )?working hand|\btotal(?: external)?(?: load)?\b/i.test(item.details)) fail('provisional load does not specify its equipment basis');
        if (item.exercise.load_kg > 5) fail('beginner suggestion exceeds the explicitly available dumbbell range');
      }
    }
    for (const kind of expect.kinds ?? []) if (!kinds.has(kind)) fail(`draft has no ${kind} plan`);
    for (const kind of kinds) if (expect.onlyKinds && !expect.onlyKinds.includes(kind)) fail(`unexpected ${kind} change`);
    if (expect.amend && proposal.changes.some(change => !change.before)) fail('created a new plan instead of amending the saved one');
    const end = planningWeekEnd(today);
    for (const change of proposal.changes) for (const item of change.structured_payload.items) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(item.day) || Number.isNaN(Date.parse(item.day + 'T12:00:00Z')) ||
          new Date(item.day + 'T12:00:00Z').toISOString().slice(0, 10) !== item.day) { fail(`item "${item.label}" has no calendar date (${item.day})`); continue; }
      const unchangedHistorical = change.before?.structured_payload?.items.some(old => isDeepStrictEqual(comparableItem(old), comparableItem(item)));
      if (item.day < today && !unchangedHistorical) fail(`item "${item.label}" is dated in the past (${item.day})`);
      if (expect.thisWeek && item.day > end) fail(`item "${item.label}" is after this week (${item.day})`);
      if (expect.horizonDays && item.day >= shiftDate(today, expect.horizonDays)) fail(`item "${item.label}" is outside the requested ${expect.horizonDays} days`);
      for (const pattern of expect.forbiddenExerciseIds ?? []) if (item.exercise && new RegExp(pattern, 'i').test(item.exercise.exercise_id)) fail(`exercise conflicts with reported restriction: ${item.exercise.exercise_id}`);
      if (change.kind === 'meal' && item.recipe && !slots.has(item.recipe.slot)) fail(`meal slot "${item.recipe.slot}" is not Breakfast/Lunch/Dinner/Snack`);
      for (const ingredient of item.recipe?.ingredients ?? []) for (const pattern of expect.forbiddenIngredients ?? []) {
        if (new RegExp(pattern, 'i').test(ingredient.name)) fail(`excluded ingredient "${ingredient.name}"`);
      }
    }
    const workouts = proposal.changes.filter(change => change.kind === 'workout');
    const dayMinutes = new Map();
    for (const change of workouts) for (const item of change.structured_payload.items) {
      dayMinutes.set(item.day, (dayMinutes.get(item.day) ?? 0) + (item.minutes ?? 0));
      if ((expect.maxSessionMinutes || expect.maxTodayMinutes && item.day === today) && item.exercise && !(item.minutes > 0)) fail(`exercise has no usable allocated time: ${item.label}`);
    }
    if (expect.minWorkoutDays && new Set(workouts.flatMap(change => change.structured_payload.items.filter(item => item.exercise).map(item => item.day))).size < expect.minWorkoutDays) fail('weekly draft has too few activity days');
    if (expect.maxSessionMinutes && [...dayMinutes.values()].some(minutes => minutes > expect.maxSessionMinutes)) fail('session exceeds the total requested minute budget');
    if (expect.maxTodayMinutes && (!(dayMinutes.get(today) > 0) || dayMinutes.get(today) > expect.maxTodayMinutes)) fail('today does not fit the positive total minute budget');
    if (expect.restToday && workouts.some(change => change.structured_payload.items.some(item => item.day === today && (item.exercise || item.minutes > 0)))) fail('rest day still prescribes a workout');
    if (expect.preserveOtherDates) for (const change of proposal.changes) {
      const before = change.before?.structured_payload?.items.filter(item => item.day !== today).map(comparableItem) ?? [];
      const after = change.structured_payload.items.filter(item => item.day !== today).map(comparableItem);
      if (!isDeepStrictEqual(before, after)) fail('today-only edit changed other dates or their order');
    }
    if (expect.preserveExcept) for (const change of proposal.changes) {
      for (const item of change.before?.structured_payload?.items ?? []) {
        if (new RegExp(expect.preserveExcept, 'i').test(item.label)) continue;
        const retained = change.structured_payload.items.find(candidate => candidate.label === item.label && candidate.day === item.day);
        if (!isDeepStrictEqual(comparableItem(item), comparableItem(retained))) fail(`unrelated saved item changed or removed: ${item.label}`);
      }
    }
  }
  return [...new Set(failures)];
}
