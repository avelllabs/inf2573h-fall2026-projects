import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { loadTrainingCandidate } from '../../ai/evaluation/load-training-candidate.mjs';

const candidate = await loadTrainingCandidate();
after(candidate.cleanup);
const { recentWorkoutFeedback, projectWorkoutFeedback, feedbackAwareLoadHistory } = candidate.workoutFeedbackHistory;
const owner = '11111111-1111-4111-8111-111111111111', other = '22222222-2222-4222-8222-222222222222';
const sessionId = '33333333-3333-4333-8333-333333333333';
const now = Date.parse('2026-11-25T12:00:00Z');
const load = { basis: 'per_dumbbell', source: 'user', equipmentId: 'dumbbells', equipmentInstance: null, historySessionId: null, guidance: 'Synthetic confirmed setting.' };
const set = (patch = {}) => ({ id: 'first', kind: 'working', reps: 8, weightKg: 5, durationSeconds: null, restSeconds: 60, completed: true, load, ...patch });
const session = (patch = {}) => ({ id: sessionId, user_id: owner, started_at: '2026-11-24T08:00:00Z', finished_at: '2026-11-24T08:30:00Z',
  exercises: [{ id: 'row', exerciseId: 'dumbbell_biceps_curl', catalogVersion: '2026-10-09.1', sets: [set({ feedback: 'too_light' }), set({ id: 'next', weightKg: 6, feedback: 'about_right' })] }], ...patch });
const feedback = (patch = {}) => ({ eventId: '44444444-4444-4444-8444-444444444444', userId: owner, sessionId, exerciseRowId: 'row', setId: 'first',
  exerciseId: 'dumbbell_biceps_curl', catalogVersion: '2026-10-09.1', feedback: 'too_light', createdAt: '2026-11-24T08:10:00Z', ...patch });

test('5 kg too light then completed confirmed 6 kg feeds next plan with 6, retaining private feedback facts', () => {
  const sessions = [session()], records = recentWorkoutFeedback([feedback()], owner, now);
  const original = JSON.stringify(sessions);
  const loads = feedbackAwareLoadHistory(sessions, records, { userId: owner, now });
  assert.equal(loads.length, 1); assert.equal(loads[0].weightKg, 6); assert.equal(loads[0].setId, 'next');
  assert.equal(loads[0].feedback, 'about_right');
  const projected = projectWorkoutFeedback(records, sessions, owner);
  assert.equal(projected[0].feedback, 'too_light'); assert.equal(projected[0].completedSet.weightKg, 5);
  assert.equal(projected[0].completedSet.basis, 'per_dumbbell');
  assert.equal(JSON.stringify(sessions), original);
  const context = candidate.contract.buildLoadRecommendationContext({ completed_working_loads: loads }, 'Plan my next session', []);
  assert.equal(context.completedWorkingLoads[0].weightKg, 6);
  const response = { reply: 'Review this next session.', proposal: { summary: 'Repeat the confirmed setting', rationale: 'The later saved working set was reported about right.', scope: 'One session',
    changes: [{ plan_id: null, expected_version: 0, title: 'Synthetic session', kind: 'workout', instructions: 'Use the same equipment if still appropriate today.',
      structured_payload: { schema_version: 1, period: 'One session', time_commitment: '10 minutes', expectations: 'An editable draft', items: [{
        label: 'Dumbbell curl', day: '2026-11-25', minutes: 10, details: 'Two dumbbells; 6 kg per dumbbell. Reassess if uncomfortable.', recipe: null, food: null,
        exercise: { exercise_id: 'dumbbell_biceps_curl', catalog_version: '2026-10-09.1', sets: 2, reps: 8, rest_seconds: 60, load_kg: 6, side: 'both',
          load: { ...load, source: 'completed_history', historySessionId: sessionId } } }] } }] } };
  assert.doesNotThrow(() => candidate.contract.normalizeResponse(response, [], () => other, '2026-11-25', context));
  response.proposal.changes[0].structured_payload.items[0].exercise.load_kg = 5;
  assert.throws(() => candidate.contract.normalizeResponse(response, [], () => other, '2026-11-25', context), { code: 'INVALID_MODEL_OUTPUT' });
  response.proposal.changes[0].structured_payload.items[0].exercise.load_kg = 6;
  for (const field of ['recent_workout_feedback', 'workout_feedback_from_saved_sessions']) {
    const privateContext = { completed_working_loads: loads, [field]: [{ exerciseId: 'dumbbell_biceps_curl', catalogVersion: '2026-10-09.1', feedback: 'pain' }] };
    for (const message of ['Plan my next session', 'If my pain has resolved, should I repeat this?', 'I am not pain-free', 'I am pain-free, but my knee still hurts', 'My pain has resolved, but I have new pain today']) {
      const guarded = candidate.contract.buildLoadRecommendationContext(privateContext, message, []);
      assert.throws(() => candidate.contract.normalizeResponse(response, [], () => other, '2026-11-25', guarded), { code: 'INVALID_MODEL_OUTPUT' });
      assert.doesNotThrow(() => candidate.contract.normalizeResponse({ reply: 'How does that movement feel now?', proposal: null }, [], () => other, '2026-11-25', guarded));
    }
    const resolved = candidate.contract.buildLoadRecommendationContext(privateContext, 'I am pain-free now. Plan my next session.', []);
    assert.doesNotThrow(() => candidate.contract.normalizeResponse(response, [], () => other, '2026-11-25', resolved));
    privateContext[field][0].createdAt = '2026-11-23T12:00:00Z';
    const laterHistory = [{ role: 'user', content: 'I am pain-free now.', createdAt: '2026-11-24T12:00:00Z' }];
    const remembered = candidate.contract.buildLoadRecommendationContext(privateContext, 'Plan the next session.', laterHistory);
    assert.doesNotThrow(() => candidate.contract.normalizeResponse(response, [], () => other, '2026-11-25', remembered));
    for (const history of [[{ ...laterHistory[0], role: 'assistant' }], [{ ...laterHistory[0], createdAt: undefined }], [{ ...laterHistory[0], createdAt: '2026-11-22T12:00:00Z' }]]) {
      assert.throws(() => candidate.contract.normalizeResponse(response, [], () => other, '2026-11-25', candidate.contract.buildLoadRecommendationContext(privateContext, 'Plan the next session.', history)), { code: 'INVALID_MODEL_OUTPUT' });
    }
    privateContext[field][0].createdAt = '2026-11-25T08:00:00Z';
    assert.throws(() => candidate.contract.normalizeResponse(response, [], () => other, '2026-11-25', candidate.contract.buildLoadRecommendationContext(privateContext, 'Plan the next session.', laterHistory)), { code: 'INVALID_MODEL_OUTPUT' });
  }
});

test('an accepted but unfinished next prescription, warmup or unconfirmed suggestion is never reusable', () => {
  for (const patch of [{ completed: false }, { kind: 'warmup' }, { load: { ...load, source: 'coach_estimate' } }]) {
    const current = session(); Object.assign(current.exercises[0].sets[1], patch);
    assert.equal(feedbackAwareLoadHistory([current], [feedback()], { userId: owner, now }).length, 0);
  }
});

test('interrupted first-set pain has no completed weight and supersedes older exercise defaults', () => {
  const report = feedback({ sessionId: other, feedback: 'pain', createdAt: '2026-11-25T08:10:00Z' });
  const records = recentWorkoutFeedback([report], owner, now);
  const projected = projectWorkoutFeedback(records, [], owner);
  assert.equal(projected[0].feedback, 'pain'); assert.equal(projected[0].completedSet, undefined);
  assert.equal(feedbackAwareLoadHistory([session()], records, { userId: owner, now }).length, 0);
});

test('pain excludes the same session, but does not invent a permanent restriction on a later completed session', () => {
  const report = feedback({ feedback: 'pain' });
  assert.equal(feedbackAwareLoadHistory([session()], [report], { userId: owner, now }).length, 0);
  const later = session({ id: other, started_at: '2026-11-25T08:00:00Z', finished_at: '2026-11-25T08:30:00Z' });
  const loads = feedbackAwareLoadHistory([later], [report], { userId: owner, now });
  assert.equal(loads.length, 1); assert.equal(loads[0].weightKg, 6);
  assert.equal(projectWorkoutFeedback([report], [later], owner)[0].feedback, 'pain', 'historical pain stays available for current-context discussion');
});

test('positive journal feedback never certifies later edited actuals without matching saved feedback', () => {
  const current = session(); current.exercises[0].sets = [set({ weightKg: 8 })];
  const report = feedback({ feedback: 'about_right' });
  const facts = projectWorkoutFeedback([report], [current], owner);
  assert.equal(facts[0].completedSet, undefined);
  const loads = feedbackAwareLoadHistory([current], [report], { userId: owner, now });
  assert.equal(loads[0].feedback, undefined, 'unknown stays unknown instead of becoming about_right');
});

test('missing and null feedback are unknown while light/heavy/painful sets cannot supply reusable settings', () => {
  for (const rating of [undefined, null, 'about_right']) assert.equal(candidate.workoutLoad.eligibleWorkingLoad(set({ feedback: rating })), true);
  for (const rating of ['too_light', 'too_heavy', 'pain', 'invented']) assert.equal(candidate.workoutLoad.eligibleWorkingLoad(set({ feedback: rating })), false);
});

test('journal projection enforces owner, time, catalog, strict shape and latest corrected report per set', () => {
  const rows = [feedback(), feedback({ eventId: other, feedback: 'about_right', createdAt: '2026-11-24T08:11:00Z' }),
    feedback({ userId: other }), feedback({ createdAt: '2026-01-01T08:00:00Z' }), feedback({ createdAt: '2026-12-01T08:00:00Z' }),
    feedback({ exerciseId: 'invented' }), { ...feedback(), secret: 'extra' }];
  const result = recentWorkoutFeedback(rows, owner, now);
  assert.equal(result.length, 1); assert.equal(result[0].feedback, 'about_right');
  assert.deepEqual(projectWorkoutFeedback(result, [session({ user_id: other })], other), []);
});

test('bounded whole-record projection never includes user ID, event ID or free-text guidance', () => {
  const records = Array.from({ length: 100 }, (_, i) => feedback({ eventId: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, setId: `set_${i}` }));
  const projected = projectWorkoutFeedback(records, [session()], owner, 1000);
  assert(projected.length > 0 && projected.length < 100);
  assert(Buffer.byteLength(JSON.stringify(projected)) <= 1000);
  for (const value of projected) { assert(!('userId' in value)); assert(!('eventId' in value)); assert(!('guidance' in value)); }
  assert.deepEqual(projectWorkoutFeedback(records, [], owner, 0), []);
});

test('latest feedback preserves PostgreSQL sub-millisecond order instead of ordering random event IDs', () => {
  const rows = [feedback({ feedback: 'pain', createdAt: '2026-11-24T08:10:00.123001+00:00' }),
    feedback({ eventId: '00000000-0000-4000-8000-000000000001', feedback: 'about_right', createdAt: '2026-11-24T08:10:00.123009+00:00' })];
  assert.equal(recentWorkoutFeedback(rows, owner, now)[0].feedback, 'about_right');
});
