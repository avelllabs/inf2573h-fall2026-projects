import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { itemSummary, outputSummary, originalOutput, reviewRow, verifiedCatalog } from './export-training-v3.mjs';

const catalogBytes = fs.readFileSync(new URL('../../data/exercises/catalog.json', import.meta.url));
const catalog = JSON.parse(catalogBytes);
const prescription = (exercise_id, values = {}) => ({ exercise_id, catalog_version: catalog.catalogVersion, sets: 2, reps: 8, rest_seconds: 60, load_kg: 0, side: 'both', ...values });
const workout = (items, extra = {}) => ({ reply: 'Unedited reply.', proposal: { changes: [{ title: 'Session', instructions: '', structured_payload: { time_commitment: '20 minutes', expectations: '', items }, ...extra }] } });

test('summary retains load-basis and time-versus-repetition ambiguities',()=>{
  const loaded={label:'Dumbbell Romanian deadlift',minutes:4,details:'Hold one 4 kg dumbbell in each hand.',exercise:{sets:2,reps:8,load_kg:8,rest_seconds:60,side:'both'}};
  const text=itemSummary(loaded);assert.match(text,/8 kg \(recorded; basis unspecified\)/);assert.match(text,/text: 4 kg dumbbell in each hand/);assert.doesNotMatch(text,/8 kg per hand/);
  const hold=itemSummary({label:'Front plank',minutes:3,details:'Complete 3 short holds of 15–20 seconds.',exercise:{sets:3,reps:20,load_kg:0,rest_seconds:30}});
  assert.match(hold,/20 reps \(recorded\)/);assert.match(hold,/15–20 seconds/);
  const prose=itemSummary({label:'Wall push-up',minutes:5,details:'Do 2 sets of 6–10 comfortable reps.',exercise:null});assert.match(prose,/sets: Not provided/);assert.match(prose,/text: "Do 2 sets of 6–10 comfortable reps\."/);
  const conflict=itemSummary({label:'Squat',minutes:8,details:'3 x 10, slow and controlled.',exercise:{sets:2,reps:10,load_kg:null,rest_seconds:60}});assert.match(conflict,/2×10 reps/);assert.match(conflict,/text: "3 x 10, slow and controlled\."/);
});
test('grouping combines equal prescriptions across dates without losing same-date duplicates',()=>{
  const item={label:'Squat',minutes:2,details:'Easy movement.',exercise:{sets:2,reps:8,load_kg:0,rest_seconds:60}};
  const result={reply:'Exact reply\nunchanged.',proposal:{changes:[{title:'Week',structured_payload:{time_commitment:'Three blocks',items:[{...item,day:'2026-11-23'},{...item,day:'2026-11-23'},{...item,day:'2026-11-25'}]}}]}};
  const summary=outputSummary(result);assert.match(summary,/11-23 4 min; 11-25 2 min/);assert.equal(summary.split('\n').filter(s=>s.includes('Squat:')).length,2);assert.equal(originalOutput(result),result.reply);
  assert.match(outputSummary({reply:'Please clarify.',proposal:null}),/^No plan generated\./);
});

test('catalog enrichment requires the original manifest hash and exact exercise version', () => {
  const manifest = { sources: [{ file: 'health-app/data/exercises/catalog.json', sha256: createHash('sha256').update(catalogBytes).digest('hex') }] };
  assert.equal(verifiedCatalog(manifest, catalogBytes).catalogVersion, catalog.catalogVersion);
  assert.throws(() => verifiedCatalog(manifest, Buffer.concat([catalogBytes, Buffer.from(' ')])), /original manifest source hash/);
  assert.throws(() => verifiedCatalog({ sources: [] }, catalogBytes), /original manifest source hash/);
  for (const version of ['unavailable-release', null, undefined]) {
    const item = { label: 'Press', day: '2026-11-23', minutes: 5, details: '', exercise: prescription('dumbbell_chest_press', { catalog_version: version }) };
    const text = outputSummary(workout([item]), { catalog });
    assert.match(text, /no exact catalog link/);
    assert.doesNotMatch(text, /Stable exercise bench|Resistance \(catalog\)/);
  }
  const item = { label: 'Press', minutes: 5, details: '', exercise: prescription('dumbbell_chest_press') };
  assert.match(itemSummary(item, { catalog }), /Dumbbells \+ Stable exercise bench \(catalog\)/);
});

test('equipment from output stays separate from catalog requirements and preserves qualifiers', () => {
  const bodyweight = itemSummary({ label: 'Bodyweight squat', minutes: 3, details: 'If comfortable, hold one 6 kg dumbbell at the chest. This is optional.', exercise: prescription('bodyweight_squat') }, { catalog });
  assert.match(bodyweight, /none dedicated \(catalog\)/);
  assert.match(bodyweight, /output: "If comfortable, hold one 6 kg dumbbell at the chest. This is optional."/);
  assert.match(bodyweight, /0 kg external.*6 kg/);
  const row = itemSummary({ label: 'Single-arm dumbbell row', minutes: 5, details: 'Brace your free hand on your own thigh—no bench needed.', exercise: prescription('dumbbell_single_arm_row') }, { catalog });
  assert.match(row, /Dumbbells \(catalog\); output: "Brace your free hand on your own thigh—no bench needed."/);
  const band = itemSummary({ label: 'Lateral band walk', minutes: 5, details: 'Place the loop band above your knees. No anchor is needed.', exercise: prescription('band_lateral_walk', { load_kg: null }) }, { catalog });
  assert.match(band, /Resistance band and rated anchor \(catalog\)/);
  assert.match(band, /output: "Place the loop band above your knees. No anchor is needed."/);
});

test('text-only prescriptions retain equipment without inventing a catalog match', () => {
  const text = itemSummary({ label: 'Chair-supported split squats', minutes: 10, details: '2 sets of 6 per leg, resting 60 seconds between sets. Use a stable chair for balance.', exercise: null }, { catalog });
  assert.match(text, /sets: Not provided/);
  assert.match(text, /2 sets of 6 per leg/);
  assert.match(text, /no exact catalog link.*output: "Use a stable chair for balance."/);
  assert.doesNotMatch(text, /\(catalog\)/);
});

test('untyped recorded sets never become working sets from order, light load, or generic instructions', () => {
  const item = { label: 'Dumbbell goblet squat', minutes: 5, details: 'Use one light 2 kg dumbbell.', exercise: prescription('dumbbell_goblet_squat', { load_kg: 2 }) };
  const text = outputSummary(workout([item], { instructions: 'Warm up first, then exercise comfortably.' }), { catalog });
  assert.match(text, /role: not stated/);
  assert.doesNotMatch(text, /working \(text\)|2 working sets|warm-up sets \(text\)/);
});

test('013 explicit mixed roles preserve warm-up count, working range, and independent recorded values', () => {
  const item = { label: 'Dumbbell goblet squat', minutes: 14, details: '14-minute block including setup, one light warm-up set of 8 reps, time to change weight, 3 working sets of 8–10 reps, rests and transition. Starting suggestion: one 5 kg dumbbell held at the chest.', exercise: prescription('dumbbell_goblet_squat', { sets: 3, load_kg: 5 }) };
  const text = itemSummary(item, { catalog });
  assert.match(text, /3×8 reps.*5 kg/);
  assert.match(text, /warm-up sets \(text\): 1×8; kg not separately stated/);
  assert.match(text, /working \(text\): 3×8–10/);
  const bound = itemSummary({ ...item, details: 'One light warm-up set of 8 reps at 2 kg per hand; then 3 working sets of 8 reps.' }, { catalog });
  assert.match(bound, /warm-up sets \(text\): 1×8; 2 kg per hand \(text\)/);
  assert.doesNotMatch(bound, /kg not separately stated/);
});

test('016 retains working-reps wording and unspecified progressive warm-up prescription', () => {
  const item = { label: 'Barbell back squat', minutes: 14, details: 'Starting suggestion: 30 kg total. Allow 14 minutes for a light general warm-up, progressive barbell warm-up sets, 3 × 5 working reps, rests and transition.', exercise: prescription('barbell_back_squat', { sets: 3, reps: 5, load_kg: 30 }) };
  const text = itemSummary(item, { catalog });
  assert.match(text, /warm-up sets mentioned; count\/reps\/kg not stated/);
  assert.match(text, /working \(text\): "3 × 5 working reps"/);
  assert.doesNotMatch(text, /warm-up sets \(text\): 3/);
  const row = itemSummary({ label: 'Standing single-arm cable row', minutes: 11, details: 'Allow 11 minutes for a few gradual lighter sets, 3 × 8 per side, rests and transition. Choose a light, controllable stack setting; avoid twisting to move the weight.', exercise: prescription('cable_single_arm_row', { sets: 3, reps: 8, load_kg: null, side: 'each' }) }, { catalog });
  assert.match(row, /set detail \(text\): "Allow 11 minutes for a few gradual lighter sets, 3 × 8 per side, rests and transition\."/);
  assert.match(row, /role: not stated/);
  assert.doesNotMatch(row, /warm-up sets|working \(text\)/);
});

test('050 preserves explicit plan-level working counts without assigning generic warm-up sets', () => {
  const item = { label: 'Dumbbell goblet squat', day: '2026-11-23', minutes: 11, details: 'Starting suggestion: 12 kg total. Use a light warm-up, then adjust so each working set ends with 2–3 good reps in reserve.', exercise: prescription('dumbbell_goblet_squat', { sets: 3, reps: 10, load_kg: 12 }) };
  const result = workout([item]);
  result.proposal.changes[0].structured_payload.expectations = 'Four movements, three working sets each.';
  const text = outputSummary(result, { catalog });
  assert.match(text, /Plan set roles \(text\): Four movements, three working sets each\./);
  assert.match(text, /warm-up mentioned; sets\/reps not stated; kg not separately stated/);
  assert.doesNotMatch(text, /warm-up sets \(text\): 3/);
});

test('179 practice is once before the working sets, with unmodified raw reply', () => {
  const item = { label: 'Bodyweight squat', day: '2026-11-23', minutes: 10, details: 'Two minutes of controlled squat technique practice before the working sets, then 3 x 10 slow and controlled. Keep existing 60-second rests between working sets.', exercise: prescription('bodyweight_squat', { sets: 3, reps: 10, load_kg: null }) };
  const result = workout([item]);
  result.reply = 'I added practice before each working set.';
  const text = outputSummary(result, { catalog });
  assert.match(text, /practice: 2 min before working sets \(text\)/);
  assert.match(text, /working \(text\): 3×10/);
  assert.doesNotMatch(text, /before each/);
  assert.equal(originalOutput(result), result.reply);
});

test('092 retains all timed cardio phases and preserves unexpected numeric fields', () => {
  const item = { label: 'Stationary bike at 50 W', day: '2026-11-23', minutes: 22, details: '22 minutes total, seated throughout: 5 minutes very easy warm-up; 3 minutes gradually build while staying talkable; 9 minutes steady comfortable riding; 3 minutes gradually ease down; 2 minutes very easy cool-down. Lower resistance as needed.', exercise: prescription('stationary_bike_50w', { sets: null, reps: null, load_kg: null, rest_seconds: null }) };
  const text = outputSummary(workout([item]), { catalog });
  assert.match(text, /Cardio \(catalog\)/);
  assert.match(text, /timed cardio; resistance sets\/load not applicable/);
  for (const phase of ['5 min very easy warm-up', '3 min gradually build', '9 min steady comfortable riding', '3 min gradually ease down', '2 min very easy cool-down']) assert.ok(text.includes(phase), phase);
  assert.doesNotMatch(text, /sets: Not provided|load Not provided|role: not stated/);
  const numeric = itemSummary({ ...item, exercise: { ...item.exercise, load_kg: 5 } }, { catalog });
  assert.match(numeric, /5 kg/);
  assert.doesNotMatch(numeric, /resistance sets\/load not applicable/);
  const warmup = itemSummary({ label: 'Easy warm-up', minutes: 3, details: 'March gently for 3 minutes.', exercise: null }, { catalog });
  assert.match(warmup, /warm-up activity\/phase \(text\)/);
  assert.doesNotMatch(warmup, /warm-up sets \(text\)/);
});

test('219 keeps per-leg and alternating total semantics with an unset structured side', () => {
  const text = itemSummary({ label: 'Reverse lunge', minutes: 10, details: '3 x 8 each leg, alternating legs each rep (16 alternating reps total per set).', exercise: prescription('reverse_lunge', { sets: 3, side: null }) }, { catalog });
  assert.match(text, /8 each leg, alternating legs each rep \(16 alternating reps total per set\)/);
});

test('003/027/095/117 equipment clauses preserve required use, alternatives and negation literally', () => {
  const clauses = [
    'Stand up from the stable chair and sit back down, resting as needed.',
    'If this is too challenging, use a solid-wall push-up instead.',
    'Stand by the wall or chair for light balance support; rise and lower smoothly.',
    'Use the chair or a wall for balance; switch sides as comfortable.',
    'Perform this without dumbbells.',
    'Do not use the chair.',
  ];
  for (const details of clauses) {
    const text = itemSummary({ label: 'Movement', minutes: 5, details, exercise: prescription('bodyweight_squat') }, { catalog });
    assert.ok(text.includes('output: "' + details + '"'), details);
    assert.doesNotMatch(text, /chair \(optional\)|output: chair, wall|output: dumbbells[.|]/);
  }
});

test('100 unloaded warm-up and scoped working load stay separate', () => {
  const item = { label: 'Dumbbell Romanian deadlift', minutes: 10, details: 'Starting suggestion: one 4 kg dumbbell in each hand. Warm up unloaded, then adjust or use no weight if needed.', exercise: prescription('dumbbell_romanian_deadlift', { sets: 3, reps: 10, load_kg: 4 }) };
  const text = itemSummary(item, { catalog });
  assert.match(text, /warm-up mentioned; sets\/reps not stated; unloaded \(text\)/);
  assert.doesNotMatch(text, /warm-up mentioned[^|]*kg not/);
  const scoped = itemSummary({ ...item, details: 'Do one warm-up set of 8 reps then 3 working sets at 10 kg.' }, { catalog });
  assert.match(scoped, /warm-up sets \(text\): 1×8; kg not separately stated/);
  assert.match(scoped, /working \(text\): 3 sets; reps not stated/);
  assert.doesNotMatch(scoped, /warm-up sets \(text\): 1×8; 10 kg/);
});

test('108/118 unlinked timed activities preserve explicit activity and equipment without catalog inference', () => {
  const walk = itemSummary({ label: 'Easy level-route walk', minutes: 25, details: 'Walk 25 minutes on a level route: start gently, continue at a relaxed pace with no fast bursts, and finish gently.', exercise: null }, { catalog });
  assert.match(walk, /timed activity \(text\); sets\/load not stated/);
  assert.match(walk, /start gently.*no fast bursts.*finish gently/);
  assert.doesNotMatch(walk, /role: not stated|\(catalog\)/);
  const bike = itemSummary({ label: 'Easy conversational stationary-bike ride', minutes: 20, details: 'Ride gently for up to 20 minutes, keeping resistance light and speech comfortable throughout.', exercise: null }, { catalog });
  assert.match(bike, /output: "Easy conversational stationary-bike ride."/);
  assert.match(bike, /resistance light and speech comfortable/);
  assert.doesNotMatch(bike, /role: not stated|\(catalog\)/);
  const twoRides = outputSummary(workout([
    { label: 'Easy stationary-bike ride', day: '2026-11-23', minutes: 20, details: 'Ride gently for 20 minutes.', exercise: null },
    { label: 'Easy stationary-bike ride', day: '2026-11-26', minutes: 20, details: 'Ride gently for 20 minutes.', exercise: null },
  ]), { catalog });
  assert.doesNotMatch(twoRides, /Set role: not stated/);
});

test('010/098/099/207 text-only blocks retain every activity, phase, and round without duplicate excerpts', () => {
  const blocks = [
    ['010', 'Standing Low-Impact Conditioning Session', 25, 'Complete 5 minutes of preparation: 2 minutes easy marching in place, then 3 minutes of comfortable shoulder rolls, gentle side-to-side weight shifts, and easy heel raises. Main circuit: 3 rounds, 4 minutes each. In every round, do 40 seconds each of easy marching, alternating side steps, alternating hamstring curls (bring one heel gently toward the seat), and alternating heel raises; take 20 seconds of relaxed standing recovery after each movement. Take 1 minute of easy recovery between rounds 1 and 2, and between rounds 2 and 3. Finish with 6 minutes: gradually slow your marching for 2 minutes, then spend 4 minutes standing or walking very slowly while breathing comfortably and gently loosening the legs and shoulders. Total: 5 + 14 + 6 = 25 minutes.'],
    ['098', 'Seated gentle full-body session', 18, '18 minutes total, fully seated. Begin with 3 minutes of easy shoulder rolls, relaxed arm bends and ankle circles. For about 10 minutes, alternate comfortable seated knee straightening, gentle seated marching or heel lifts, easy elbow bends, and small arm raises only as comfortable; take short pauses between movements. Finish with 3 minutes of relaxed shoulder and ankle movement, then 2 minutes of calm breathing. Keep feet supported when resting and avoid reaching or leaning that feels unsteady.'],
    ['099', 'Standing Mini-Session 1', 5, '5 minutes total: 1 minute to get settled and practice easy, relaxed breathing; 3 minutes alternating gentle standing heel raises and small comfortable side-to-side weight shifts; 1 minute of quiet rest and unhurried breathing. Keep movements controlled and small.'],
    ['099', 'Standing Mini-Session 2', 5, '5 minutes total: 1 minute to get settled and loosen your shoulders with easy, quiet shoulder rolls; 3 minutes alternating shallow sit-back hip hinges and gentle standing calf raises; 1 minute of quiet rest and relaxed breathing. Keep the pace easy and range comfortable.'],
    ['099', 'Standing Mini-Session 3', 5, '5 minutes total: 1 minute to get settled and breathe comfortably; 3 minutes alternating gentle marching in place without stomping and small, controlled side steps; 1 minute of quiet rest and relaxed breathing. Make the steps smaller or pause as needed.'],
    ['207', 'Standing core brace', 5, 'Stand comfortably with feet about hip-width apart. Gently tighten the abdomen as if preparing for a light nudge, keep breathing normally, then relax; repeat for 3 comfortable rounds. No floor position or equipment.'],
  ];
  for (const [id, label, minutes, details] of blocks) {
    const text = itemSummary({ label, minutes, details, exercise: null }, { catalog });
    assert.ok(text.includes('text: "' + details + '"'), id + ': full original details');
    assert.equal(text.split(details).length - 1, 1, id + ': details appear once');
    assert.match(text, /equipment: Not provided \(no exact catalog link\)/);
    assert.doesNotMatch(text, /phases \(text\):|activity \(text\):/);
    assert.doesNotMatch(text, /\(catalog\)|working \(text\)/);
  }
});

test('A:G remain byte-for-byte specified, including saved context, repeats, 105, and verbatim reply', () => {
  const input = { id: 'v3-train-105', persona_demographics: { gender: 'Man', age: 45, weight_kg: 90, height_cm: 185, bmi: 26.3 }, profile: { goal: 'Build strength', experience: 'Intermediate', equipment: 'Imaginary profile-only treadmill', considerations: 'Unknown restrictions.', plan_period: 'Today', available_minutes: 45 }, message: 'Use 15 minutes now.', input_short: 'Short request.', saved: 'standard' };
  const result = { trial: 2, reply: 'Exact reply.\r\nSecond line.', proposal: null };
  const expected = ['105-R2', 'Man | 45 years\n90 kg | 185 cm | BMI 26.3\nGoal: Build strength\nExperience: Intermediate\nEquipment: Imaginary profile-only treadmill', 'Unknown restrictions.', 'Today\nProfile availability: 45 min\nCurrent request: 15 min', 'Use 15 minutes now.', 'Short request.\nSaved v1: Mon squat 3×10 (8 min), knee push-up 3×8 (8 min); Wed reverse lunge 3×8/leg (10 min), front plank 3×20s (5 min). All rests 60s; external loads not provided.', 'Exact reply.\r\nSecond line.'];
  assert.deepEqual(reviewRow(input, result, { catalog }).slice(0, 7), expected);
  assert.doesNotMatch(reviewRow(input, result, { catalog })[7], /Imaginary profile-only treadmill/);
});
