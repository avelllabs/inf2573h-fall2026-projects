import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog, mobileModule } from './helpers/workout-modules.mjs';
const { selectWorkoutMilestones, mergeMilestoneReceipts, workoutMilestones } = await import(mobileModule('src/lib/workout-milestones.ts'));
const now = Date.UTC(2026, 11, 2, 12);
const set = patch => ({ id: 'set-1', kind: 'working', reps: 30, weightKg: null, durationSeconds: null, restSeconds: 60, completed: true, ...patch });
const exercise = patch => ({ id: 'row-1', exerciseId: 'bodyweight_squat', catalogVersion: catalog.catalogVersion, name: 'Synthetic squat', trainingMode: 'strength', note: '', activeSeconds: 60, energyReferenceId: null, sets: [set()], ...patch });
const session = patch => ({ id: 'session-1', activity_id: 'session-1', user_id: 'alice', started_at: '2026-12-01T08:00:00Z', finished_at: '2026-12-01T08:20:00Z', created_at: '2026-12-01T08:21:00Z', exercises: [exercise()], ...patch });
test('empty saved history starts at actual zero and awards nothing', () => {
  const progress = selectWorkoutMilestones([], 'alice', now);
  assert.equal(progress.squatReps, 0); assert.equal(progress.sessions, 0); assert.equal(progress.next.goal, 30);
  assert.ok(progress.badges.every(badge => badge.earnedAt === null));
});
test('only owned saved working repetitions count; draft, unfinished, warmup and unknown identities do not', () => {
  const cases = [
    session({ user_id: 'bob' }), session({ activity_id: null }), session({ activity_id: 'another' }),
    session({ exercises: [exercise({ sets: [set({ completed: false })] })] }),
    session({ exercises: [exercise({ sets: [set({ kind: 'warmup' })] })] }),
    session({ exercises: [exercise({ exerciseId: null, catalogVersion: null, name: 'Squat' })] }),
    session({ exercises: [exercise({ catalogVersion: 'unresolved-future-release' })] }),
    session({ exercises: [exercise({ trainingMode: 'cardio' })] }),
    session({ finished_at: '2027-01-01T08:00:00Z' }), session({ created_at: 'invalid' }),
  ];
  for (const row of cases) assert.equal(selectWorkoutMilestones([row], 'alice', now).squatReps, 0);
});
test('catalog squat identities count by exact catalog version, never by display name', () => {
  for (const exerciseId of ['bodyweight_squat', 'dumbbell_goblet_squat', 'barbell_back_squat']) {
    assert.equal(selectWorkoutMilestones([session({ exercises: [exercise({ exerciseId, name: 'Unrelated edited label' })] })], 'alice', now).squatReps, 30);
  }
  assert.equal(selectWorkoutMilestones([session({ exercises: [exercise({ exerciseId: 'push_up', name: 'Squat' })] })], 'alice', now).squatReps, 0);
});
test('duplicate receipts, exercise rows and set identities cannot multiply progress', () => {
  const row = session({ exercises: [exercise({ sets: [set(), set()] }), exercise()] });
  const progress = selectWorkoutMilestones([row, row, row], 'alice', now);
  assert.equal(progress.squatReps, 30); assert.equal(progress.sessions, 1);
});
test('milestones use chronological saved evidence and retain exact unlock date', () => {
  const first = session(), second = session({ id: 'session-2', activity_id: 'session-2', finished_at: '2026-12-01T09:20:00Z', exercises: [exercise({ sets: [set({ reps: 20 })] })] });
  const third = session({ id: 'session-3', activity_id: 'session-3', finished_at: '2026-12-02T08:20:00Z', created_at: '2026-12-02T08:21:00Z', exercises: [exercise({ sets: [set({ reps: 50 })] })] });
  const progress = selectWorkoutMilestones([third, second, first], 'alice', now);
  assert.equal(progress.squatReps, 100); assert.equal(progress.sessions, 3); assert.equal(progress.next.goal, 200);
  assert.deepEqual(progress.badges.slice(0,4).map(badge => badge.earnedAt), [first.finished_at, first.finished_at, second.finished_at, third.finished_at]);
  assert.equal(progress.badges.find(badge=>badge.id==='session_3').earnedAt,third.finished_at);
});
test('completed valid sets in a saved partial session count without granting unfinished reps', () => {
  const row = session({ exercises: [exercise({ sets: [set({ reps: 8 }), set({ id: 'pending', reps: 50, completed: false })] })] });
  const progress = selectWorkoutMilestones([row], 'alice', now);
  assert.equal(progress.squatReps, 8); assert.equal(progress.sessions, 1); assert.equal(progress.next.goal, 30);
});
test('invalid reps and timed sets cannot become squat repetition counts', () => {
  for (const patch of [{ reps: -30 }, { reps: 101 }, { reps: 2.5 }, { reps: null, durationSeconds: 30 }, { reps: 30, durationSeconds: 30 }]) {
    assert.equal(selectWorkoutMilestones([session({ exercises: [exercise({ sets: [set(patch)] })] })], 'alice', now).squatReps, 0);
  }
});
test('a new verified receipt wins over stale hydration but another owner never merges', () => {
  const saved = session(), stale = session({ exercises: [] });
  assert.deepEqual(mergeMilestoneReceipts('alice', [stale], saved), [saved]);
  assert.deepEqual(mergeMilestoneReceipts('alice', [], session({ user_id: 'bob' })), []);
});

test('thirty unique designs retain the four original criteria and four distinct series', () => {
  assert.equal(workoutMilestones.length,30);
  assert.equal(new Set(workoutMilestones.map(b=>b.id)).size,30);
  assert.deepEqual(workoutMilestones.slice(0,4).map(b=>b.id),['first_session','squat_30','squat_50','squat_100']);
  assert.deepEqual([...new Set(workoutMilestones.map(b=>b.metric))].sort(),['distinctMovements','sessions','squats','workingSets']);
});

test('exploration counts known movement identities once, sets count only validated completed working rows', () => {
  const row=session({exercises:[
    exercise({sets:[set(),set({id:'unfinished',completed:false}),set({id:'warmup',kind:'warmup'}),set({id:'invalid',reps:-1})]}),
    exercise({id:'again',sets:[set({id:'again-set'})]}),
    exercise({id:'push',exerciseId:'push_up',sets:[set({id:'push-set'})]}),
    exercise({id:'unknown',exerciseId:'unresolved',sets:[set({id:'unknown-set'})]}),
    exercise({id:'wrong-mode',trainingMode:'cardio',sets:[set({id:'wrong-set'})]}),
  ]});
  const progress=selectWorkoutMilestones([row,row], 'alice', now);
  assert.equal(progress.workingSets,5);
  assert.equal(progress.distinctMovements,2);
  assert.equal(progress.sessions,1);
  assert.equal(progress.badges.find(b=>b.id==='movement_3').earnedAt,null);
  assert.equal(selectWorkoutMilestones([row],'bob',now).workingSets,0);
});

test('working-set unlocks use saved chronological receipts and do not multiply on replay', () => {
  const first=session({exercises:[exercise({sets:Array.from({length:8},(_,i)=>set({id:`set-${i}`,reps:1}))})]});
  const second=session({id:'second',activity_id:'second',finished_at:'2026-12-01T09:00:00Z',exercises:[exercise({sets:[set(),set({id:'set-2'})]})]});
  const progress=selectWorkoutMilestones([second,first,second],'alice',now);
  assert.equal(progress.workingSets,10);
  assert.equal(progress.badges.find(b=>b.id==='sets_10').earnedAt,second.finished_at);
});
