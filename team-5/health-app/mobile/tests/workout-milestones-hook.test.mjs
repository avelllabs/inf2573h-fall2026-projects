import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { catalog, mobileModule } from './helpers/workout-modules.mjs';
const milestones = await import(mobileModule('src/lib/workout-milestones.ts'));
const tick = () => new Promise(resolve => setImmediate(resolve));
const saved = (id, reps, owner = 'alice') => ({ id, activity_id: id, user_id: owner, started_at: '2020-01-01T08:00:00Z', finished_at: '2020-01-01T08:20:00Z', created_at: '2020-01-01T08:21:00Z', exercises: [{ id: 'row', exerciseId: 'bodyweight_squat', catalogVersion: catalog.catalogVersion, trainingMode: 'strength', sets: [{ id: 'set', kind: 'working', reps, weightKg: null, durationSeconds: null, restSeconds: 30, completed: true }] }] });
function harness() {
  const cells = [], effects = [], requests = []; let cursor = 0;
  const dependencies = {
    react: {
      useState(initial) { const i = cursor++; if (!(i in cells)) cells[i] = initial; return [cells[i], next => { cells[i] = typeof next === 'function' ? next(cells[i]) : next; }]; },
      useRef(initial) { const i = cursor++; if (!(i in cells)) cells[i] = { current: initial }; return cells[i]; },
      useMemo: fn => fn(), useCallback: fn => fn,
      useEffect(fn, deps) { const i = cursor++, previous = cells[i]; if (!previous || deps.some((dep, n) => dep !== previous.deps[n])) { effects.push(() => { previous?.cleanup?.(); cells[i] = { deps, cleanup: fn() }; }); } },
    },
    './journal-data': { localDate: () => '2026-12-02' }, './workout-milestones': milestones,
    './workouts-api': { loadWorkoutHistoryRange: (from, to) => new Promise((resolve, reject) => requests.push({ from, to, resolve, reject })) },
  };
  const module = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(new URL('../src/lib/use-workout-milestones.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(source, { module, exports: module.exports, require: name => { assert(name in dependencies, name); return dependencies[name]; } });
  return { requests, render(owner, receipt) { cursor = 0; const result = module.exports.useWorkoutMilestones(owner, receipt); while (effects.length) effects.shift()(); return result; } };
}
test('multiple verified saves accumulate before a history reload instead of replacing the previous receipt', async () => {
  const app = harness(); assert.equal(app.render('alice').progress, null);
  assert.equal(app.requests[0].from, '1900-01-01', 'all history, not newest 20');
  app.requests[0].resolve([]); await tick(); assert.equal(app.render('alice').progress.squatReps, 0);
  const first = saved('one', 30), second = saved('two', 20);
  assert.equal(app.render('alice', first).progress.squatReps, 30);
  assert.equal(app.render('alice', second).progress.squatReps, 50);
  assert.equal(app.render('alice', second).progress.squatReps, 50);
});
test('slow old-account responses and receipts never become another account progress', async () => {
  const app = harness(); app.render('alice', saved('one', 30)); app.render('bob');
  app.requests[0].resolve([saved('one', 30)]); await tick();
  assert.equal(app.render('bob').progress, null); assert.equal(app.render('bob').loading, true);
  app.requests[1].resolve([]); await tick(); assert.equal(app.render('bob', saved('one', 30)).progress.squatReps, 0);
});
test('failed complete history remains unknown, with explicit retry and no fabricated zero badge', async () => {
  const app = harness(); app.render('alice'); app.requests[0].reject(Error('offline')); await tick();
  const failed = app.render('alice'); assert.equal(failed.progress, null); assert.equal(failed.error, true); assert.equal(failed.loading, false);
  failed.retry(); assert.equal(app.render('alice').loading, true); app.requests[1].resolve([]); await tick();
  const recovered = app.render('alice'); assert.equal(recovered.error, false); assert.equal(recovered.progress.squatReps, 0);
});
