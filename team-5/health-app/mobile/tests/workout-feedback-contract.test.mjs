import test from 'node:test';
import assert from 'node:assert/strict';
import { moduleUrl, readMobile, workoutModule } from './helpers/workout-modules.mjs';

const { validateWorkoutFeedback, validateWorkoutFeedbackInput, validateWorkoutFeedbackRecord, verifyWorkoutFeedbackReceipt } = await import(moduleUrl(readMobile('../shared/workout-feedback.ts')));
const { validateWorkoutSet, validateWorkoutExercises, summarizeWorkout } = await import(workoutModule);
const owner = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const input = (patch = {}) => ({ eventId: owner, sessionId: other, exerciseRowId: 'movement', setId: 'set-1', exerciseId: 'dumbbell_biceps_curl', catalogVersion: '2026-10-09.1', feedback: 'about_right', ...patch });
const set = (patch = {}) => ({ id: 'set-1', kind: 'working', reps: 8, weightKg: 4, durationSeconds: null, restSeconds: 60, completed: false, ...patch });
const exercise = sets => ({ id: 'movement', exerciseId: 'dumbbell_biceps_curl', catalogVersion: '2026-10-09.1', name: 'Synthetic curl', trainingMode: 'strength', note: '', activeSeconds: 0, energyReferenceId: null, sets });

test('set feedback is optional self-report, never completion, a load confirmation or a routine target', () => {
  for (const feedback of [undefined, null, 'too_light', 'about_right', 'too_heavy', 'pain']) {
    const value = set({ feedback });
    assert.equal(validateWorkoutSet(value), true);
    assert.equal(validateWorkoutSet(value, true), feedback == null);
    assert.equal(validateWorkoutExercises([exercise([value])], { routine: true }), feedback == null);
    assert.deepEqual(summarizeWorkout([exercise([value])], null, false), summarizeWorkout([exercise([set()])], null, false));
    assert.equal(value.completed, false);
    assert.equal(value.load, undefined);
    assert.equal(validateWorkoutSet({ ...value, completed: true }), true);
  }
  for (const feedback of ['', 'easy', 'PAIN', false, 1, [], {}, { feedback: 'pain' }]) {
    assert.equal(validateWorkoutFeedback(feedback), false);
    assert.equal(validateWorkoutSet(set({ feedback })), false);
  }
});

test('feedback journal input uses bounded enums and identities without raw health text', () => {
  for (const feedback of ['too_light', 'about_right', 'too_heavy', 'pain']) assert.equal(validateWorkoutFeedbackInput(input({ feedback })), true);
  assert.equal(validateWorkoutFeedbackInput(input({ exerciseId: null, catalogVersion: null })), true);
  for (const patch of [{ eventId: 'not-uuid' }, { sessionId: null }, { exerciseRowId: '' }, { exerciseRowId: 'x'.repeat(81) },
    { setId: 'a b' }, { exerciseId: null }, { catalogVersion: null }, { catalogVersion: 'x'.repeat(41) }, { exerciseId: 'x'.repeat(101) },
    { feedback: null }, { feedback: 'too_light; private text' }, { name: 'Do not store a name' }, { weightKg: 4 }]) {
    assert.equal(validateWorkoutFeedbackInput(input(patch)), false, JSON.stringify(patch));
  }
  const missing = input(); delete missing.feedback;
  assert.equal(validateWorkoutFeedbackInput(missing), false);
});

test('feedback receipts require the exact event, owner, identities and value before a client acknowledges saving', () => {
  const request = input(), receipt = { ...request, userId: owner, createdAt: '2026-11-25T12:00:00+00:00' };
  assert.equal(validateWorkoutFeedbackRecord(receipt), true);
  assert.deepEqual(verifyWorkoutFeedbackReceipt(receipt, request, owner), receipt);
  for (const patch of [{ eventId: other }, { sessionId: owner }, { userId: other }, { exerciseRowId: 'other' }, { setId: 'other' },
    { exerciseId: 'dumbbell_goblet_squat' }, { catalogVersion: 'other-version' }, { feedback: 'pain' }, { createdAt: 'not-a-date' },
    { createdAt: '2026-11-25' }, { extra: true }]) {
    assert.throws(() => verifyWorkoutFeedbackReceipt({ ...receipt, ...patch }, request, owner), /receipt could not be verified/);
  }
  assert.equal(validateWorkoutFeedbackRecord(request), false);
  assert.equal(validateWorkoutFeedbackInput(receipt), false);
});
