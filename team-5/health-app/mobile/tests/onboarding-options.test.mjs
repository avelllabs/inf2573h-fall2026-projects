import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/lib/onboarding-options.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const {
  questions, cards, chapters, cardFields, TEXT_LIMIT, selectedValues, toggleChoice, removeValue, clearChoices, isOffered, choiceLabel,
  summaryValue, cardSummary, skipCard, profilePatch, parseConsiderations, formatConsiderations, normalizeConsiderations,
  setConsiderationNotes, notesLimit,
} = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));

const empty = Object.fromEntries(Object.keys(questions).map(key => [key, '']));
const labels = key => questions[key].options.map(option => option.en);
const value = (key, en) => questions[key].options.find(option => option.en === en).value;
const now = '2026-10-15T12:00:00.000Z';

test('legacy option schema keeps twelve cards compatible with existing saved preferences', () => {
  assert.deepEqual(cards.map(card => card.key), ['goal', 'horizon', 'experience', 'time', 'equipment', 'body', 'diet', 'cuisine', 'meals', 'allergies', 'sleep_schedule', 'sleep_target']);
  assert.deepEqual(chapters.map(chapter => chapter.key), ['movement', 'food', 'recovery']);
  assert.deepEqual(chapters.map(chapter => cards.filter(card => card.chapter === chapter.key).length), [6, 4, 2]);
  assert.equal(new Set(cardFields).size, Object.keys(empty).length);
  assert.deepEqual([...cardFields].sort(), Object.keys(empty).sort());
  assert(cards.every(card => card.fields.length === 1 || card.key === 'sleep_schedule'));
  assert.deepEqual(labels('goal'), ['Move more', 'Get stronger', 'Eat better', 'Lose weight gently', 'Sleep and energy']);
  assert.deepEqual(labels('available_minutes'), ['15 minutes', '30 minutes', '45 minutes', '60 minutes']);
  assert.deepEqual(questions.available_minutes.options.map(option => option.value), ['15', '30', '45', '60']);
  assert.deepEqual(labels('considerations'), ['None', 'Knee', 'Back', 'Shoulder', 'Heart condition', 'High blood pressure', 'Diabetes', 'Pregnant or postpartum']);
  assert.deepEqual(labels('experience'), ['Rarely or never', 'Returning after a break', 'Now and then', '3 or more times a week']);
  assert.deepEqual(labels('equipment'), ['No equipment', 'Dumbbells', 'Resistance bands', 'Full gym']);
  assert.equal(questions.goal.multiple, undefined);
  assert.equal(questions.experience.multiple, undefined);
  assert.equal(questions.considerations.multiple, true);
  assert.equal(questions.equipment.multiple, true);
  for (const card of cards) for (const text of [card.eyebrow, card.title, card.hint, card.review]) {
    assert.equal(text.length, 2);
    assert.ok(text.every(item => typeof item === 'string' && item.trim()));
  }
});

test('stored values stay readable and compatible with what earlier versions saved', () => {
  // Same meaning, same stored value as before.
  assert.equal(value('goal', 'Get stronger'), 'build strength and fitness');
  assert.equal(value('equipment', 'No equipment'), 'bodyweight only, no equipment');
  assert.equal(value('equipment', 'Full gym'), 'gym access');
  // Every stored value is plain readable English, no codes or locale text.
  for (const question of Object.values(questions)) {
    for (const option of [...question.options, ...(question.legacy ?? [])]) {
      assert.match(option.value, /^[a-z0-9][a-z0-9 .,;/-]*$/i, option.value);
      assert.ok(option.value.length <= 200);
    }
  }
  // Earlier answers that are no longer offered stay visible with their old label until removed.
  for (const [key, saved, en, zh] of [
    ['goal', 'restart gently', 'Start again gently', '温和地重新开始'],
    ['goal', 'manage weight sustainably', 'Manage weight sustainably', '可持续地管理体重'],
    ['equipment', 'exercise mat', 'A mat', '瑜伽垫'],
    ['considerations', 'prefer low-impact movement', 'Prefer low impact', '希望减少冲击'],
  ]) {
    assert.deepEqual(selectedValues(questions[key], saved), [saved]);
    assert.equal(isOffered(questions[key], saved), false);
    assert.equal(summaryValue(key, saved, 'en'), en);
    assert.equal(summaryValue(key, saved, 'zh'), zh);
  }
  assert.deepEqual(selectedValues(questions.experience, 'Returning'), ['returning']);
  assert.equal(isOffered(questions.experience, 'returning'), true, 'returning users can explicitly choose their existing baseline');
  // An old 'nothing known' movement answer is not reinterpreted as "no health conditions".
  assert.deepEqual(selectedValues(questions.considerations, 'no known movement limitations'), ['no known movement limitations']);
  assert.equal(isOffered(questions.considerations, 'no known movement limitations'), false);
});

test('English, Chinese and earlier labels resolve to one stable value across language changes', () => {
  for (const question of Object.values(questions)) {
    for (const option of [...question.options, ...(question.legacy ?? [])]) {
      for (const label of [option.value, option.en, option.zh, ...(option.aliases ?? [])]) {
        assert.deepEqual(selectedValues(question, label), [option.value]);
        assert.equal(summaryValue(question.key, label, 'en'), option.en);
        assert.equal(summaryValue(question.key, label, 'zh'), option.zh);
      }
    }
  }
  assert.deepEqual(selectedValues(questions.equipment, 'Dumbbells\n弹力带\ndumbbells'), ['dumbbells', 'resistance bands']);
});

test('single-choice cards replace earlier answers; deselecting leaves the card unanswered', () => {
  const goal = questions.goal;
  let raw = toggleChoice(goal, '', 'move more');
  assert.equal(raw, 'move more');
  raw = toggleChoice(goal, raw, 'eat better');
  assert.equal(raw, 'eat better');
  assert.equal(toggleChoice(goal, raw, 'eat better'), '');
  // An older multi-goal answer is shown line by line; a new single choice replaces it.
  const old = 'restart gently\nbuild strength and fitness';
  assert.deepEqual(selectedValues(goal, old), ['restart gently', 'build strength and fitness']);
  assert.equal(summaryValue('goal', old, 'en'), 'Start again gently, Get stronger');
  assert.equal(toggleChoice(goal, old, 'move more'), 'move more');
  assert.equal(removeValue(goal, old, 'restart gently'), 'build strength and fitness');
  assert.equal(toggleChoice(questions.experience, 'returning', 'exercises now and then'), 'exercises now and then');
  assert.equal(toggleChoice(goal, 'move more', 'not-an-option'), 'move more');
});

test('exclusive None / No equipment replace concrete choices and are dropped when one is picked', () => {
  for (const key of ['considerations', 'equipment']) {
    const question = questions[key];
    const exclusive = question.options.find(option => option.exclusive).value;
    const [a, b] = question.options.filter(option => !option.exclusive).map(option => option.value);
    const both = toggleChoice(question, toggleChoice(question, '', a), b);
    assert.deepEqual(selectedValues(question, both), [a, b]);
    assert.equal(toggleChoice(question, both, exclusive), exclusive);
    assert.equal(toggleChoice(question, exclusive, a), a);
    assert.equal(toggleChoice(question, both, a), b);
  }
  // An earlier equipment answer is kept when a new concrete option is added.
  assert.equal(toggleChoice(questions.equipment, 'exercise mat', 'dumbbells'), 'exercise mat\ndumbbells');
  assert.equal(summaryValue('equipment', 'exercise mat\ndumbbells', 'zh'), '瑜伽垫、哑铃');
  assert.equal(removeValue(questions.equipment, 'exercise mat\ndumbbells', 'exercise mat'), 'dumbbells');
  const custom = 'TEST only the small gym at my residence';
  assert.deepEqual(selectedValues(questions.equipment, custom), [custom]);
  assert.equal(summaryValue('equipment', custom, 'en'), custom);
});

test('considerations keep one condition per line, then one Notes line, and round trip', () => {
  const question = questions.considerations;
  let raw = toggleChoice(question, '', 'careful with knees');
  raw = toggleChoice(question, raw, 'heart condition');
  raw = setConsiderationNotes(raw, 'TEST old ankle sprain');
  assert.equal(raw, 'careful with knees\nheart condition\nNotes: TEST old ankle sprain');
  assert.deepEqual(parseConsiderations(raw), { choices: 'careful with knees\nheart condition', notes: 'TEST old ankle sprain' });
  assert.deepEqual(selectedValues(question, raw), ['careful with knees', 'heart condition']);
  assert.equal(summaryValue('considerations', raw, 'en'), 'Knee, Heart condition · Notes: TEST old ankle sprain');
  assert.equal(summaryValue('considerations', raw, 'zh'), '膝盖、心脏疾病 · 补充：TEST old ankle sprain');
  // Choosing conditions keeps the note; clearing the choices keeps the note; None is exclusive but keeps the note.
  assert.equal(toggleChoice(question, raw, 'careful with knees'), 'heart condition\nNotes: TEST old ankle sprain');
  assert.equal(clearChoices(question, raw), 'Notes: TEST old ankle sprain');
  assert.equal(toggleChoice(question, raw, 'no known injuries or health conditions'), 'no known injuries or health conditions\nNotes: TEST old ankle sprain');
  assert.equal(summaryValue('considerations', 'Notes: TEST asthma', 'en'), 'Notes: TEST asthma');
  // Typing keeps spaces as typed; line breaks become spaces; saving trims; a blank note disappears.
  assert.equal(parseConsiderations(setConsiderationNotes('diabetes', 'TEST left ')).notes, 'TEST left ');
  assert.equal(setConsiderationNotes('diabetes', 'TEST one\ntwo'), 'diabetes\nNotes: TEST one two');
  assert.equal(normalizeConsiderations('diabetes\nNotes:   TEST note  '), 'diabetes\nNotes: TEST note');
  assert.equal(normalizeConsiderations('Notes:    '), '');
  assert.equal(setConsiderationNotes('diabetes\nNotes: TEST x', ''), 'diabetes');
  assert.equal(formatConsiderations('', ''), '');
  // Free text written in Personal details is kept line by line as earlier answers, never rewritten.
  const typed = 'TEST asthma, mild\nTEST prefers walking';
  assert.deepEqual(selectedValues(question, typed), ['TEST asthma, mild', 'TEST prefers walking']);
  assert.equal(toggleChoice(question, typed, 'diabetes'), typed + '\ndiabetes');
  assert.deepEqual(parseConsiderations('diabetes\nNotes: TEST a\nTEST b'), { choices: 'diabetes', notes: 'TEST a TEST b' });
});

test('considerations never exceed the 2,000-character column limit', () => {
  assert.equal(TEXT_LIMIT, 2000);
  const choices = 'careful with knees\nheart condition';
  const room = notesLimit(choices);
  assert.equal(room, 2000 - choices.length - 1 - 'Notes: '.length);
  const long = formatConsiderations(choices, 'x'.repeat(5000));
  assert.equal(long.length, 2000);
  assert.equal(parseConsiderations(long).notes.length, room);
  assert.equal(notesLimit(''), 2000 - 'Notes: '.length);
  assert.equal(formatConsiderations('', 'y'.repeat(3000)).length, 2000);
  // A cut never leaves half of an emoji (a lone surrogate would be rejected by the database).
  const emoji = formatConsiderations(choices, 'x'.repeat(room - 1) + '😀');
  assert.equal(emoji.length, 1999);
  assert.ok(emoji.endsWith('x'));
  assert.doesNotMatch(emoji, /[\uD800-\uDBFF]$/);
  assert.ok(formatConsiderations(choices, 'x'.repeat(room - 2) + '😀').endsWith('😀'));
  // Saving refuses anything over the limit instead of truncating silently.
  const over = { ...empty, considerations: 'TEST ' + 'z'.repeat(1990) + '\ndiabetes' };
  assert.throws(() => profilePatch(over, empty, now), RangeError);
  const exact = { ...empty, considerations: 'TEST ' + 'z'.repeat(1995) };
  assert.equal(profilePatch(exact, empty, now).considerations.length, 2000);
  assert.throws(() => profilePatch({ ...empty, considerations: 'Notes: ' + 'x'.repeat(1994) }, empty, now), RangeError);
  assert.equal(profilePatch({ ...empty, considerations: 'Notes: ' + 'x'.repeat(1993) }, empty, now).considerations.length, 2000);
  assert.throws(() => profilePatch({ ...empty, goal: 'x'.repeat(2001) }, empty, now), RangeError);
});

test('new people start empty; skipped cards stay unknown and show as not answered', () => {
  for (const card of cards) assert.equal(cardSummary(card, empty, 'en'), '');
  // Nothing answered: only the completion time is saved; no field is guessed or set to an empty string.
  assert.deepEqual(profilePatch(empty, empty, now), { onboarding_completed_at: now });
  let draft = { ...empty, goal: 'move more', available_minutes: '30', considerations: 'diabetes\nNotes: TEST x', experience: 'exercises now and then', equipment: 'dumbbells' };
  const summaries = value => Object.fromEntries(cards.map(card => [card.key, cardSummary(card, value, 'en')]));
  assert.equal(summaries(draft).body, 'Diabetes · Notes: TEST x');
  assert.equal(summaries(draft).equipment, 'Dumbbells');
  draft = skipCard(draft, 'body');
  draft = skipCard(draft, 'equipment');
  draft = skipCard(draft, 'experience');
  assert.equal(summaries(draft).body, '');
  assert.equal(summaries(draft).equipment, '');
  assert.equal(summaries(draft).goal, 'Move more');
  assert.deepEqual(profilePatch(draft, empty, now), { goal: 'move more', available_minutes: 30, onboarding_completed_at: now });
  assert.equal(skipCard(draft, 'unknown-card'), draft);
  // A note of only spaces is still not an answer.
  assert.equal(cardSummary(cards.find(card => card.key === 'body'), { ...empty, considerations: 'Notes:    ' }, 'en'), '');
  assert.deepEqual(profilePatch({ ...empty, considerations: 'Notes:    ' }, empty, now), { considerations: null, onboarding_completed_at: now });
});

test('editing sends only the card fields that changed, so other saved answers are untouched', () => {
  const saved = { ...empty, goal: 'restart gently', available_minutes: '35', considerations: 'TEST free text from Personal details', experience: 'regular', equipment: 'exercise mat\ngym access' };
  assert.deepEqual(profilePatch({ ...saved }, saved, now), { onboarding_completed_at: now });
  const body = { ...saved, considerations: toggleChoice(questions.considerations, saved.considerations, 'careful with back') };
  assert.deepEqual(profilePatch(body, saved, now), {
    considerations: 'TEST free text from Personal details\ncareful with back', onboarding_completed_at: now,
  });
  const time = { ...saved, available_minutes: toggleChoice(questions.available_minutes, saved.available_minutes, '45') };
  assert.deepEqual(profilePatch(time, saved, now), { available_minutes: 45, onboarding_completed_at: now });
  // Clearing an answer while editing is sent as null (unknown), never as an empty string.
  const cleared = { ...saved, equipment: clearChoices(questions.equipment, saved.equipment), goal: '' };
  assert.deepEqual(profilePatch(cleared, saved, now), { goal: null, equipment: null, onboarding_completed_at: now });
  // A change made and undone is not sent.
  const undone = toggleChoice(questions.equipment, toggleChoice(questions.equipment, saved.equipment, 'dumbbells'), 'dumbbells');
  assert.equal(undone, saved.equipment);
  assert.deepEqual(profilePatch({ ...saved, equipment: undone }, saved, now), { onboarding_completed_at: now });
  for (const bad of ['0', '1441', '2.5', '30 min', 'NaN']) {
    assert.throws(() => profilePatch({ ...saved, available_minutes: bad }, saved, now), RangeError);
  }
});

test('non-preset minutes from earlier versions are kept and labelled, not rounded', () => {
  for (const minutes of ['10', '20', '35', '300']) {
    assert.deepEqual(selectedValues(questions.available_minutes, minutes), [minutes]);
    assert.equal(isOffered(questions.available_minutes, minutes), false);
    assert.equal(summaryValue('available_minutes', minutes, 'en'), minutes + ' minutes');
    assert.equal(summaryValue('available_minutes', minutes, 'zh'), minutes + ' 分钟');
  }
  assert.equal(choiceLabel(questions.available_minutes, '30', 'zh'), '30 分钟');
  assert.equal(toggleChoice(questions.available_minutes, '35', '30'), '30');
  assert.equal(toggleChoice(questions.available_minutes, '30', '30'), '');
  assert.equal(toggleChoice(questions.available_minutes, '35', ''), '');
});

test('food answers preserve unknowns and exclusive choices without claiming allergy safety', () => {
  for (const key of ['cuisine_preferences', 'allergies']) {
    const question = questions[key];
    const exclusive = question.options.filter(option => option.exclusive);
    const specific = question.options.filter(option => !option.exclusive).slice(0, 2);
    for (const choice of exclusive) {
      const both = specific.reduce((raw, option) => toggleChoice(question, raw, option.value), '');
      assert.equal(toggleChoice(question, both, choice.value), choice.value);
      assert.equal(toggleChoice(question, choice.value, specific[0].value), specific[0].value);
    }
  }
  const unknown = skipCard({ ...empty, allergies: 'peanut allergy' }, 'allergies');
  assert.equal(unknown.allergies, '');
  assert.deepEqual(profilePatch(unknown, empty, now), { onboarding_completed_at: now });
  assert.equal(profilePatch({ ...empty, allergies: 'food allergies unknown; clarify before meal suggestions' }, empty, now).allergies, 'food allergies unknown; clarify before meal suggestions');
  assert.equal(summaryValue('cuisine_preferences', 'Chinese\nJapanese', 'zh'), '中餐、日式');
});

test('meal count, sleep goal and local clock values are exact and validated independently', () => {
  const draft = { ...empty, meals_per_day: '4', sleep_target_hours: '7.25', usual_bedtime: '23:47', usual_wake_time: '07:12', plan_period: '2 weeks' };
  assert.deepEqual(profilePatch(draft, empty, now), { plan_period: '2 weeks', meals_per_day: 4, usual_bedtime: '23:47', usual_wake_time: '07:12', sleep_target_hours: 7.25, onboarding_completed_at: now });
  assert.equal(summaryValue('sleep_target_hours', '7.25', 'zh'), '7.25 小时');
  assert.equal(cardSummary(cards.find(card => card.key === 'sleep_schedule'), draft, 'en'), 'Bedtime 23:47 · Wake-up 07:12');
  assert.deepEqual(profilePatch({ ...draft, usual_bedtime: '' }, draft, now), { usual_bedtime: null, onboarding_completed_at: now });
  assert.deepEqual(profilePatch({ ...empty, usual_bedtime: '00:00' }, empty, now), { usual_bedtime: '00:00', onboarding_completed_at: now });
  for (const meals of ['0', '7', '3.5', '5+', '03', 'variable']) assert.throws(() => profilePatch({ ...empty, meals_per_day: meals }, empty, now), RangeError);
  for (const hours of ['-1', '24.1', 'Infinity', 'NaN', '8h']) assert.throws(() => profilePatch({ ...empty, sleep_target_hours: hours }, empty, now), RangeError);
  for (const clock of ['24:00', '7:00', '07:60', '12:3', '2026-10-20T23:00']) assert.throws(() => profilePatch({ ...empty, usual_bedtime: clock }, empty, now), RangeError);
});

test('unchanged custom food and sleep preferences survive review without normalization writes', () => {
  const initial = { ...empty, diet_preferences: 'TEST custom diet', cuisine_preferences: 'TEST regional cuisine', meals_per_day: '5', allergies: 'TEST unlisted allergy', sleep_target_hours: '7.25', usual_bedtime: '00:17', usual_wake_time: '08:04' };
  assert.deepEqual(profilePatch({ ...initial }, initial, now), { onboarding_completed_at: now });
  const updated = { ...initial, goal: 'move more' };
  assert.deepEqual(profilePatch(updated, initial, now), { goal: 'move more', onboarding_completed_at: now });
  assert.equal(summaryValue('allergies', initial.allergies, 'en'), initial.allergies);
});
