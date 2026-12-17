import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { loadTrainingCandidate } from '../../ai/evaluation/load-training-candidate.mjs';

const candidate = await loadTrainingCandidate();
after(candidate.cleanup);
const { feedbackAwareLoadHistory, projectWorkoutFeedback, projectSavedWorkoutFeedback } = candidate.workoutFeedbackHistory;
const owner = '11111111-1111-4111-8111-111111111111';
const oldId = '22222222-2222-4222-8222-222222222222';
const newId = '33333333-3333-4333-8333-333333333333';
const now = Date.parse('2026-11-25T12:00:00Z');
const load = { basis: 'per_dumbbell', source: 'user', equipmentId: 'dumbbells', equipmentInstance: null, historySessionId: null, guidance: 'Synthetic confirmed weight.' };
const set = (patch = {}) => ({ id: 'first', completed: true, kind: 'working', reps: 8, weightKg: 5, durationSeconds: null, restSeconds: 60, load, feedback: 'about_right', ...patch });
const exercise = (sets, patch = {}) => ({ id: 'movement', exerciseId: 'dumbbell_biceps_curl', catalogVersion: '2026-10-09.1', sets, ...patch });
const session = (patch = {}) => ({ id: oldId, user_id: owner, started_at: '2026-11-23T08:00:00Z', finished_at: '2026-11-23T08:30:00Z', exercises: [exercise([set()])], ...patch });
const recent = (sets, patch = {}) => session({ id: newId, started_at: '2026-11-24T08:00:00Z', finished_at: '2026-11-24T08:30:00Z', exercises: [exercise(sets)], ...patch });
const report = (patch = {}) => ({ eventId: '44444444-4444-4444-8444-444444444444', userId: owner, sessionId: newId, exerciseRowId: 'movement', setId: 'first', exerciseId: 'dumbbell_biceps_curl', catalogVersion: '2026-10-09.1', feedback: 'pain', createdAt: '2026-11-24T08:10:00Z', ...patch });

test('saved negative feedback cannot revive an older setting when the journal page omits its report', () => {
  for (const feedback of ['too_light', 'too_heavy', 'pain']) {
    const sessions = [session(), recent([set({ feedback })])];
    assert.deepEqual(feedbackAwareLoadHistory(sessions, [], { userId: owner, now }), [], feedback);
  }
  const stopped = recent([set({ completed: false, feedback: 'pain' }), set({ id: 'later' })]);
  assert.deepEqual(feedbackAwareLoadHistory([session(), stopped], [], { userId: owner, now }), []);
});

test('a later explicitly comfortable set can replace light or heavy feedback without reusing earlier or unknown sets', () => {
  for (const feedback of ['too_light', 'too_heavy']) {
    const current = recent([set({ id: 'before' }), set({ feedback }), set({ id: 'unknown', feedback: null }), set({ id: 'after', weightKg: feedback === 'too_light' ? 6 : 4 })]);
    const result = feedbackAwareLoadHistory([session(), current], [], { userId: owner, now });
    assert.equal(result.length, 1); assert.equal(result[0].setId, 'after'); assert.equal(result[0].exerciseRowId, 'movement');
  }
});

test('a completed session after a saved pain report is not a permanent ban or a claim of recovery', () => {
  const painful = recent([set({ feedback: 'pain' })]);
  const later = session({ id: '55555555-5555-4555-8555-555555555555', started_at: '2026-11-25T08:00:00Z', finished_at: '2026-11-25T08:30:00Z' });
  const result = feedbackAwareLoadHistory([session(), painful, later], [], { userId: owner, now });
  assert.equal(result.length, 1); assert.equal(result[0].sessionId, later.id);
});

test('set IDs are scoped to exercise rows; a removed row report never authenticates or blocks another row solely by ID', () => {
  const current = recent([set()], { exercises: [exercise([set()], { id: 'retained-row' })] });
  const delayed = report({ feedback: 'too_light', exerciseRowId: 'removed-row' });
  const result = feedbackAwareLoadHistory([current], [delayed], { userId: owner, now });
  assert.equal(result.length, 1);
  assert.equal(projectWorkoutFeedback([delayed], [current], owner)[0].completedSet, undefined);
});

test('late feedback for a removed or replaced row stays a report without certifying later completed values', () => {
  const current = recent([set({ feedback: 'about_right', weightKg: 8 })]);
  for (const patch of [{ setId: 'removed' }, { exerciseId: 'dumbbell_goblet_squat' }, { createdAt: '2026-11-24T09:00:00Z' }]) {
    const projected = projectWorkoutFeedback([report({ feedback: 'about_right', ...patch })], [current], owner);
    assert.equal(projected[0].completedSet, undefined);
  }
});

test('saved feedback projection carries bounded owner reports with session time and no fabricated report timestamp', () => {
  const current = recent([set({ completed: false, feedback: 'pain' }), set({ id: 'unknown', feedback: null }), set({ id: 'missing', feedback: undefined })]);
  const projected = projectSavedWorkoutFeedback([current, session({ user_id: oldId }), session({ finished_at: '2026-01-01T08:30:00Z' }), session({ finished_at: '2026-12-01T08:30:00Z' })], owner, now);
  assert.deepEqual(projected, [{ sessionId: newId, sessionFinishedAt: current.finished_at, exerciseRowId: 'movement', exerciseId: 'dumbbell_biceps_curl',
    catalogVersion: '2026-10-09.1', setId: 'first', feedback: 'pain', completed: false }]);
  assert.equal(projected[0].createdAt, undefined);
  assert.equal(projected[0].weightKg, undefined);
  const many = Array.from({ length: 20 }, (_, i) => recent(Array.from({ length: 20 }, (_, j) => set({ id: `${i}_${j}` })), { id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}` }));
  const bounded = projectSavedWorkoutFeedback(many, owner, now);
  assert.ok(bounded.length > 0 && bounded.length <= 80);
  assert.ok(Buffer.byteLength(JSON.stringify(bounded), 'utf8') <= 8000);
});
