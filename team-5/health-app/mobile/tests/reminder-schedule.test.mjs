import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function evaluate(path) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, Date });
  return module.exports;
}
const r = evaluate('../src/lib/reminder-schedule.ts');
// Values cross a vm realm; compare their plain JSON shape.
const plain = value => JSON.parse(JSON.stringify(value));
const on = { ...r.DEFAULT_REMINDERS, enabled: true };
const at = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
const local = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

test('nothing is scheduled until reminders are turned on', () => {
  assert.equal(r.planReminders(r.DEFAULT_REMINDERS, { now: at(2026, 10, 21, 9), workoutDates: ['2026-10-21'], checkedInToday: false }).length, 0);
});

test('daily check-ins cover the horizon, skip today once checked in, and never land in the past', () => {
  const morning = r.planReminders(on, { now: at(2026, 10, 21, 9), workoutDates: [], checkedInToday: false }).filter(x => x.kind === 'check-in');
  assert.equal(morning.length, r.REMINDER_HORIZON_DAYS);
  assert.equal(morning[0].at.getHours(), 20);
  assert.equal(local(morning[0].at), '2026-10-21');
  const done = r.planReminders(on, { now: at(2026, 10, 21, 9), workoutDates: [], checkedInToday: true }).filter(x => x.kind === 'check-in');
  assert.equal(local(done[0].at), '2026-10-22');
  const late = r.planReminders(on, { now: at(2026, 10, 21, 21), workoutDates: [], checkedInToday: false }).filter(x => x.kind === 'check-in');
  assert.equal(late.length, r.REMINDER_HORIZON_DAYS - 1);
  assert(late.every(x => x.at > at(2026, 10, 21, 21)));
});

test('training-day reminders only fire on planned workout days inside the horizon', () => {
  const plan = r.planReminders(on, { now: at(2026, 10, 21, 7), workoutDates: ['2026-10-21', '2026-10-23', '2026-11-30'], checkedInToday: false }).filter(x => x.kind === 'workout');
  assert.deepEqual(plain(plan.map(x => local(x.at))), ['2026-10-21', '2026-10-23']);
  assert(plan.every(x => x.at.getHours() === 8));
  const off = r.planReminders({ ...on, workout: { on: false, minutes: 480 } }, { now: at(2026, 10, 21, 7), workoutDates: ['2026-10-21'], checkedInToday: false });
  assert(!off.some(x => x.kind === 'workout'));
});

test('the comeback nudge sits two days out and moves with every open; it can be switched off', () => {
  const first = r.planReminders(on, { now: at(2026, 10, 21, 9), workoutDates: [], checkedInToday: false }).find(x => x.kind === 'comeback');
  assert.equal(local(first.at), '2026-10-23');
  assert.equal(first.id, 'comeback');
  const later = r.planReminders(on, { now: at(2026, 10, 22, 9), workoutDates: [], checkedInToday: false }).find(x => x.kind === 'comeback');
  assert.equal(local(later.at), '2026-10-24');
  assert(!r.planReminders({ ...on, comeback: false }, { now: at(2026, 10, 21, 9), workoutDates: [], checkedInToday: false }).some(x => x.kind === 'comeback'));
});

test('copy is English and carries no health details; ids are unique and the total stays under the iOS limit', () => {
  const all = r.planReminders(on, { now: at(2026, 10, 21, 0, 1), workoutDates: Array.from({ length: 7 }, (_, i) => local(at(2026, 10, 21 + i))), checkedInToday: false });
  assert(all.length <= 64);
  assert.equal(new Set(all.map(x => x.id)).size, all.length);
  for (const x of all) {
    assert.match(x.title + x.body, /^[\x20-\x7E]+$/);
    assert.doesNotMatch(x.title + x.body, /kcal|calorie|weight|kg|lb|BMI|sleep|squat|protein/i);
  }
});

test('stored settings are normalized and times are validated', () => {
  assert.deepEqual(plain(r.normalizeReminders(null)), plain(r.DEFAULT_REMINDERS));
  const value = r.normalizeReminders({ enabled: true, checkIn: { on: false, minutes: 9999 }, workout: { minutes: 390 }, comeback: 'yes' });
  assert.equal(value.enabled, true);
  assert.deepEqual(plain(value.checkIn), { on: false, minutes: 20 * 60 });
  assert.deepEqual(plain(value.workout), { on: true, minutes: 390 });
  assert.equal(value.comeback, true);
  assert.equal(r.formatReminderTime(0), '12:00 AM');
  assert.equal(r.formatReminderTime(20 * 60 + 30), '8:30 PM');
  assert.equal(r.REMINDER_TIMES.length, 48);
});

test('upcoming workout dates ignore meals, done items and dates outside the horizon', () => {
  const now = at(2026, 10, 21, 9);
  const items = [
    { plan: { kind: 'workout' }, date: '2026-10-21' },
    { plan: { kind: 'workout' }, date: '2026-10-22', progress: { status: 'done', local_date: '2026-10-22' } },
    { plan: { kind: 'meal' }, date: '2026-10-23' },
    { plan: { kind: 'workout' }, date: '2026-10-20' },
    { plan: { kind: 'workout' }, date: '2026-10-28' },
    { plan: { kind: 'workout' }, date: '2026-10-24' },
    { plan: { kind: 'workout' }, date: '2026-10-24' },
    { plan: { kind: 'workout' }, date: null },
    { plan: { kind: 'workout' }, date: '2026-10-25', progress: { status: 'skipped', local_date: '2026-10-25' } },
  ];
  assert.deepEqual(plain(r.upcomingWorkoutDates(items, now)), ['2026-10-21', '2026-10-24']);
});

test('check-in suppression uses the notification instant UTC date while keeping the chosen local time', () => {
  const now=at(2026,10,21,7),firing=at(2026,10,21,20),utc=firing.toISOString().slice(0,10);
  const result=r.planReminders(on,{now,workoutDates:[],checkedInToday:false,checkedInUtcDays:[utc]}).filter(row=>row.kind==='check-in');
  assert(!result.some(row=>row.at.toISOString().slice(0,10)===utc));assert(result.every(row=>row.at.getHours()===20));
  const different=r.planReminders(on,{now,workoutDates:[],checkedInToday:true,checkedInUtcDays:['2026-10-01']});
  assert(different.some(row=>row.kind==='check-in'&&local(row.at)===local(now)), 'a prior UTC reward day cannot hide a new one');
});

test('local calendar scheduling keeps the chosen clock across both Toronto DST transitions', () => {
  const previous=process.env.TZ;process.env.TZ='America/Toronto';
  try{
    for(const [month,day,elapsedHours] of [[3,7,23],[10,31,25]]){
      const now=at(2026,month,day,7);
      const result=r.planReminders({...on,checkIn:{on:true,minutes:20*60+30}}, {now,workoutDates:[],checkedInToday:false}).filter(row=>row.kind==='check-in');
      assert.equal(result.length,7);assert(result.every(row=>row.at.getHours()===20&&row.at.getMinutes()===30));
      assert.equal((result[1].at-result[0].at)/3600000,elapsedHours);
      const utc=result[1].at.toISOString().slice(0,10);
      const suppressed=r.planReminders(on,{now,workoutDates:[],checkedInToday:false,checkedInUtcDays:[utc]});
      assert(!suppressed.some(row=>row.kind==='check-in'&&row.at.toISOString().slice(0,10)===utc));
    }
    const gap=r.planReminders({...on,checkIn:{on:true,minutes:150}},{now:at(2026,3,8),workoutDates:[],checkedInToday:false}).find(row=>row.kind==='check-in');
    assert.equal(gap.at.getHours(),3);assert.equal(gap.at.getMinutes(),30,'nonexistent 02:30 advances to the next valid wall time');
    const repeated=r.planReminders({...on,checkIn:{on:true,minutes:90}},{now:at(2026,11,1),workoutDates:[],checkedInToday:false}).filter(row=>row.kind==='check-in'&&local(row.at)==='2026-11-01');
    assert.equal(repeated.length,1,'repeated fall-back hour schedules once');
  }finally{if(previous===undefined)delete process.env.TZ;else process.env.TZ=previous;}
});
