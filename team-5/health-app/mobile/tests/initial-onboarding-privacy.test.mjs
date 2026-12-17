import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load(file, dependencies = {}) {
  const module = { exports: {} };
  const source = fs.readFileSync(new URL(file, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => { assert(name in dependencies, name); return dependencies[name]; } });
  return module.exports;
}
const privacy = load('../../shared/health-privacy.ts');
const options = load('../src/lib/onboarding-options.ts');
const drafts = load('../src/lib/onboarding-draft.ts', { 'react-native': { Platform: { OS: 'web' } }, 'expo-secure-store': {} });
const profile = load('../src/lib/onboarding-profile.ts', { './onboarding-options': options, './onboarding-draft': drafts });
const initial = load('../src/lib/initial-onboarding.ts', { '../../../shared/health-privacy': privacy, './onboarding-profile': profile });
const plain = value => JSON.parse(JSON.stringify(value));
test('twelve baseline questions each own one answer while legacy values round-trip', () => {
  const fresh = profile.freshAnswers();
  assert.deepEqual(plain(initial.visibleInitialOnboardingSteps(fresh).map(step => step.id)), ['goal', 'experience', 'age', 'gender', 'height', 'weight', 'health', 'week', 'flexible_days', 'minutes', 'equipment', 'location', 'review']);
  for (const card of initial.initialOnboardingSteps) assert.equal(card.fields.length, card.id === 'review' ? 0 : 1, card.id);
  assert.equal(initial.initialOnboardingAdjacent('goal', -1, fresh), 'welcome');
  assert.equal(initial.initialOnboardingAdjacent('gender', -1, fresh), 'age');
  assert.equal(initial.initialOnboardingAdjacent('height', 1, fresh), 'weight');
  assert.equal(initial.initialOnboardingAdjacent('equipment', 1, fresh), 'location');
  assert.equal(initial.initialOnboardingAdjacent('review', 1, fresh), null);
  const base = drafts.draftFromProfile({ considerations: 'Existing detail', diet_preferences: 'Existing food preference' });
  const answers = profile.answersFromProfile(base); answers.goal = 'Build strength';
  const next = profile.profileDraftFromAnswers(answers, base);
  assert.equal(next.considerations, base.considerations);
  assert.equal(next.diet_preferences, base.diet_preferences);
});

test('conditional questions follow explicit needs, retain old answers and safely navigate a hidden current card', () => {
  const fresh = profile.freshAnswers(), ids = answers => plain(initial.visibleInitialOnboardingSteps(answers).map(step => step.id));
  const injury = { ...fresh, physical_state: 'Pain or injury' };
  assert.deepEqual(ids(injury).slice(7, 11), ['injury_area', 'injury_stage', 'avoid_movements', 'clinician_guidance']);
  const access = { ...fresh, physical_state: 'Disability or access needs' };
  assert.deepEqual(ids(access).slice(7, 11), ['access_needs', 'access_equipment', 'avoid_movements', 'clinician_guidance']);
  const health = { ...fresh, physical_state: 'Health considerations' };
  assert.deepEqual(ids(health).slice(7, 10), ['health_details', 'avoid_movements', 'clinician_guidance']);
  assert.equal(initial.initialOnboardingAdjacent('health', 1, injury), 'injury_area');
  assert.equal(initial.initialOnboardingAdjacent('injury_stage', 1, fresh), 'week');
  assert.equal(initial.initialOnboardingAdjacent('injury_stage', -1, fresh), 'health');
  assert(ids({ ...fresh, gender: 'Another identity' }).includes('gender_detail'));
  const retained = { ...fresh, gender_detail: 'TEST identity', injury_stage: 'TEST earlier stage', access_equipment: 'TEST support', health_context: 'Add a condition', legacy_considerations: 'TEST prior context' };
  for (const key of ['gender_detail', 'injury_stage', 'access_equipment', 'health_context', 'health_details', 'legacy_considerations']) assert(ids(retained).includes(key), key);
  for (const key of ['diet', 'rest', 'allergies', 'presenter', 'active_days']) assert(!ids(retained).includes(key), key);
  const all = { ...retained, physical_state: 'Pain or injury\nDisability or access needs\nHealth considerations' };
  assert.equal(new Set(ids(all)).size, ids(all).length);
  assert.equal(ids(all).length, 23, 'at most 22 questions and review in this scoped deck');
});

test('each numeric card validates only its answer without inventing defaults', () => {
  const fresh = Object.freeze(profile.freshAnswers());
  for (const step of ['age', 'gender', 'height', 'weight', 'week', 'minutes']) assert.equal(initial.validateInitialStep(fresh, step), null);
  assert.equal(initial.initialStepSummary('gender', fresh), '');
  assert.equal(initial.initialStepSummary('height', fresh), '');
  assert.equal(initial.initialStepSummary('week', fresh), '');
  for (const age of ['0', '17', '121', '30.5', '30years', '3e1', '30.']) assert(initial.validateInitialStep({ ...fresh, gender: 'Man', age }, 'age'), age);
  for (const weight_kg of ['0', '14.9', '501', '65kg', '6e1', '65.', 'Infinity']) assert(initial.validateInitialStep({ ...fresh, height_cm: '170', weight_kg }, 'weight'), weight_kg);
  for (const height_cm of ['0', '49', '261', '170cm', '17e1', '170.']) assert(initial.validateInitialStep({ ...fresh, weight_kg: '65', height_cm }, 'height'), height_cm);
  for (const minutes of ['0', '1441', '20min', '12e1', '+20', '20.0', 'Infinity']) assert(initial.validateInitialStep({ ...fresh, weekdays: 'Mon\nWed', minutes }, 'minutes'), minutes);
  assert.equal(initial.validateInitialStep({ ...fresh, age: '18', gender: 'Prefer not to say' }, 'age'), null);
  assert.equal(initial.validateInitialStep({ ...fresh, height_cm: '170.127', weight_kg: '65.987' }, 'height'), null);
  assert.equal(initial.validateInitialStep({ ...fresh, weekdays: 'Mon\nWed', minutes: '35', flexible_days: 'Flexible' }, 'minutes'), null);
  assert.equal(initial.validateInitialStep({ ...fresh, age: '17' }, 'gender'), null, 'age belongs to its own card');
  assert.equal(initial.validateInitialStep({ ...fresh, height_cm: '170', weight_kg: '0' }, 'height'), null, 'weight belongs to its own card');
  assert.equal(initial.validateInitialStep({ ...fresh, minutes: '0' }, 'week'), null, 'time belongs to its own card');
  assert(initial.validateInitialStep({ ...fresh, flexible_days: 'No\nYes' }, 'flexible_days'));
  assert.equal(initial.validateInitialStep({ ...fresh, flexible_days: 'No' }, 'flexible_days'), null);
  assert.deepEqual(plain(fresh), plain(profile.freshAnswers()));
});

test('health Continue needs an explicit answer; unknown, withheld and none remain different facts', () => {
  const fresh = profile.freshAnswers();
  assert.match(initial.validateInitialStep(fresh, 'health'), /Choose/);
  for (const physical_state of ['None known', 'Not sure', 'Prefer not to say', 'Pain or injury', 'Disability or access needs', 'Health considerations', 'Pain or injury\nDisability or access needs']) {
    const answers = { ...fresh, physical_state };
    assert.equal(initial.validateInitialStep(answers, 'health'), null, physical_state);
    const restored = profile.answersFromProfile(profile.profileDraftFromAnswers(answers, drafts.emptyDraft));
    assert.equal(restored.physical_state, physical_state);
  }
  for (const physical_state of ['None known\nPain or injury', 'Not sure\nDisability or access needs', 'Prefer not to say\nHealth considerations']) assert(initial.validateInitialStep({ ...fresh, physical_state }, 'health'), physical_state);
  assert.match(initial.initialStepSummary('health', { ...fresh, physical_state: 'Pain or injury' }), /Details to add/);
  assert.match(initial.initialStepSummary('health', { ...fresh, physical_state: 'Pain or injury', injury_area: 'Knee', injury_stage: 'Not sure', avoid_movements: 'Running' }), /Details to add/);
  assert.doesNotMatch(initial.initialStepSummary('health', { ...fresh, physical_state: 'Pain or injury', injury_area: 'Knee', injury_stage: 'Recovering', avoid_movements: 'Running' }), /Details to add/);
  for (const physical_state of ['Not sure', 'Prefer not to say']) assert.equal(initial.initialStepSummary('health', { ...fresh, physical_state }), physical_state);
});

test('ordinary skips clear one question; health skips clear its conditional scope without claiming no concerns', () => {
  const original = Object.freeze({ ...profile.freshAnswers(), goal: 'Build strength', age: '34', gender: 'Woman', gender_detail: 'TEST description', height_cm: '169.25', weight_kg: '66.125', physical_state: 'Pain or injury', injury_area: 'Shoulder', injury_stage: 'Recovering', avoid_movements: 'Overhead work', access_needs: 'Seated options', access_equipment: 'Chair', health_context: 'Add a condition', health_details: 'TEST context', clinician_guidance: 'TEST instruction', legacy_considerations: 'TEST earlier note', weekdays: 'Mon\nFri', minutes: '20', flexible_days: 'Flexible', equipment: 'Dumbbells', location: 'Home' });
  for (const id of ['age', 'gender', 'gender_detail', 'height', 'weight', 'week', 'flexible_days', 'minutes', 'equipment', 'location', 'injury_area', 'health_details']) {
    const next = initial.initialAnswersOnSkip(original, id);
    const fields = initial.initialOnboardingSteps.find(step => step.id === id).fields;
    for (const key of Object.keys(original)) assert.equal(next[key], fields.includes(key) ? key === 'physical_state' ? 'Prefer not to say' : '' : original[key], id + ':' + key);
    assert.deepEqual(plain(initial.initialAnswersOnSkip(original, id, { preserveExisting: true })), plain(original));
  }
  const skipped = initial.initialAnswersOnSkip(original, 'health');
  for (const key of ['injury_area', 'injury_stage', 'avoid_movements', 'access_needs', 'access_equipment', 'health_context', 'health_details', 'clinician_guidance', 'legacy_considerations']) assert.equal(skipped[key], '', key);
  assert.equal(skipped.age, original.age);assert.equal(skipped.height_cm, original.height_cm);
  assert.deepEqual(plain(initial.initialAnswersOnSkip(original, 'health', { preserveExisting: true })), plain(original));
  assert.equal(initial.initialOnboardingAdjacent('health', 1, skipped), 'week');
  assert.equal(initial.validateInitialStep(skipped, 'health'), null);
  assert.equal(initial.initialStepSummary('health', skipped), 'Prefer not to say');
  assert.equal(original.height_cm, '169.25');
  assert.equal(original.injury_area, 'Shoulder');
});

test('freeform health details or clinician guidance satisfy the review without requiring a hidden legacy selector', () => {
  const health = { ...profile.freshAnswers(), physical_state: 'Health considerations' };
  for (const details of [{ health_details: 'TEST plan consideration' }, { clinician_guidance: 'TEST existing guidance' }, { health_context: 'Add a condition', health_details: 'TEST explanation' }, { health_context: 'None to add' }]) {
    const answers = { ...health, ...details };
    assert.equal(initial.validateInitialStep(answers, 'health'), null);
    assert.doesNotMatch(initial.initialStepSummary('health', answers), /Details to add/, JSON.stringify(details));
  }
  for (const details of [{}, { health_context: 'Add a condition' }, { health_details: 'Not sure' }, { clinician_guidance: 'Prefer not to say' }, { health_details: '   ', clinician_guidance: '   ' }]) assert.match(initial.initialStepSummary('health', { ...health, ...details }), /Details to add/, JSON.stringify(details));
});

test('aggregate body context rejects overflow before save instead of silently dropping the final health detail', () => {
  const answers = { ...profile.freshAnswers(), adult_confirmed: 'Yes', consent: 'Yes', terms_version: privacy.HEALTH_PRIVACY_VERSION,
    health_storage_consent: 'Yes', health_ai_consent: 'Yes', physical_state: 'Health considerations', health_details: 'x', clinician_guidance: 'TEST final guidance' };
  const overhead = profile.profileDraftFromAnswers(answers, drafts.emptyDraft).considerations.length - 1;
  const exact = Object.freeze({ ...answers, health_details: 'x'.repeat(options.TEXT_LIMIT - overhead) });
  const saved = profile.onboardingProfilePatch(initial.initialAnswersForSave(exact, drafts.emptyDraft), drafts.emptyDraft, '2026-12-03T12:00:00Z');
  assert.equal(saved.considerations.length, options.TEXT_LIMIT);
  assert.equal(profile.answersFromProfile(saved).health_details, exact.health_details);
  assert.equal(profile.answersFromProfile(saved).clinician_guidance, 'TEST final guidance');
  assert.throws(() => profile.onboardingProfilePatch({ ...exact, health_details: exact.health_details + 'x' }, drafts.emptyDraft, '2026-12-03T12:00:00Z'), /Body details are too long/);
  const dense = { ...answers, age: '34', gender: 'Another identity', gender_detail: 'x'.repeat(200), height_cm: '170', weight_kg: '68', physical_state: 'Pain or injury\nDisability or access needs\nHealth considerations' };
  for (const key of ['injury_area', 'injury_stage', 'avoid_movements', 'access_needs', 'access_equipment', 'health_details', 'clinician_guidance']) dense[key] = 'x'.repeat(200);
  assert.throws(() => profile.onboardingProfilePatch(dense, drafts.emptyDraft, '2026-12-03T12:00:00Z'), /Body details are too long/, 'per-field 200 limits do not replace the aggregate serialized limit');
  assert.equal(exact.health_details.length, options.TEXT_LIMIT - overhead);
  assert.equal(drafts.emptyDraft.considerations, '');
});

test('review checks all numeric cards while summaries remain scoped to their own fields', () => {
  const answers = { ...profile.freshAnswers(), adult_confirmed: 'Yes', consent: 'Yes', terms_version: privacy.HEALTH_PRIVACY_VERSION };
  assert.equal(initial.validateInitialStep(answers, 'review'), null);
  assert(initial.validateInitialStep({ ...answers, terms_version: '' }, 'review'));
  for (const change of [{ age: '17' }, { height_cm: '0' }, { weight_kg: '65kg' }, { minutes: '12.5' }, { flexible_days: 'Yes\nNo' }, { physical_state: 'None known\nPain or injury' }]) assert(initial.validateInitialStep({ ...answers, ...change }, 'review'), JSON.stringify(change));
  const precise = Object.freeze({ ...answers, height_cm: '169.257', weight_kg: '66.123', age: '34', gender: 'Woman', weekdays: 'Mon\nWed', minutes: '35', flexible_days: 'Flexible', equipment: 'Bands', location: 'Home' });
  for (let i = 0; i < 20; i++) {
    profile.imperialFromMetric(precise);
    assert.equal(initial.validateInitialStep(precise, 'height'), null);
    assert.equal(initial.initialStepSummary('height', precise), '169.257 cm');
    assert.equal(initial.initialStepSummary('weight', precise), '66.123 kg');
  }
  assert.equal(initial.initialStepSummary('age', precise), '34 years');
  assert.equal(initial.initialStepSummary('gender', precise), 'Woman');
  assert.equal(initial.initialStepSummary('week', precise), 'Mon, Wed');
  assert.equal(initial.initialStepSummary('minutes', precise), '35 min / session');
  assert.equal(initial.initialStepSummary('flexible_days', { ...precise, flexible_days: 'No' }), 'Set days');
  assert.equal(initial.initialStepSummary('equipment', precise), 'Bands');
  assert.equal(initial.initialStepSummary('location', precise), 'Home');
  assert.equal(precise.height_cm, '169.257');
  assert.equal(precise.weight_kg, '66.123');
});

test('review of consent-filtered answers reflects retained account values and never new unsaved health input', () => {
  const confirmed = { ...profile.freshAnswers(), adult_confirmed: 'Yes', consent: 'Yes', terms_version: privacy.HEALTH_PRIVACY_VERSION };
  const old = { ...confirmed, age: '45', height_cm: '165', weight_kg: '64', physical_state: 'Pain or injury', injury_area: 'Knee' };
  const base = profile.profileDraftFromAnswers(old, drafts.emptyDraft);
  const draft = { ...old, health_storage_consent: 'No', health_ai_consent: 'Yes', age: '50', height_cm: '175', weight_kg: '70', physical_state: 'None known', injury_area: '', goal: 'Build strength' };
  const safe = initial.initialAnswersForSave(draft, base);
  assert.equal(initial.initialStepSummary('age', safe), '45 years');
  assert.equal(initial.initialStepSummary('height', safe), '165 cm');
  assert.equal(initial.initialStepSummary('weight', safe), '64 kg');
  assert.match(initial.initialStepSummary('health', safe), /Pain or injury/);
  assert.equal(initial.initialStepSummary('injury_area', safe), 'Knee');
  assert.equal(safe.health_ai_consent, '');
  assert.equal(safe.goal, 'Build strength');
  const firstTime = initial.initialAnswersForSave(draft, drafts.emptyDraft);
  for (const id of ['age', 'gender', 'height', 'weight', 'health', 'injury_area']) assert.equal(initial.initialStepSummary(id, firstTime), '');
  assert.equal(draft.weight_kg, '70');
});
test('multiple goals retain canonical newline values and existing structured goal metadata', () => {
  const answers = { ...profile.freshAnswers(), adult_confirmed: 'Yes', consent: 'Yes', terms_version: privacy.HEALTH_PRIVACY_VERSION,
    goal: 'Build strength\nImprove fitness', obstacle: 'TEST earlier obstacle' };
  const base = profile.profileDraftFromAnswers({ ...answers, goal: 'Build a routine' }, drafts.emptyDraft);
  const saved = { ...base, ...profile.onboardingProfilePatch(answers, base, '2026-12-03T12:00:00Z') };
  assert.equal(profile.answersFromProfile(saved).goal, 'Build strength\nImprove fitness');
  assert.equal(profile.answersFromProfile(saved).obstacle, 'TEST earlier obstacle');
  assert.equal(initial.initialStepSummary('goal', answers), 'Build strength, Improve fitness');
  const one = { ...answers, goal: profile.toggleAnswer(answers.goal, 'Build strength', true) };
  assert.equal(one.goal, 'Improve fitness');
  assert.equal(profile.answersFromProfile(profile.profileDraftFromAnswers(one, base)).goal, 'Improve fitness');
});
test('terms and eligibility never opt the user into health storage or health AI', () => {
  const answers = { ...profile.freshAnswers(), adult_confirmed: 'Yes', consent: 'Yes', terms_version: privacy.HEALTH_PRIVACY_VERSION };
  assert.equal(initial.initialConsentError(answers), null);
  const saved = profile.profileDraftFromAnswers(answers, drafts.draftFromProfile(null));
  assert.equal(privacy.healthPrivacy(saved).healthStorage, false);
  assert.equal(privacy.healthPrivacy(saved).healthAI, false);
  assert(initial.initialConsentError({ ...answers, terms_version: '' }));
});
test('health choices survive owner profile serialization and default closed for legacy/malformed data', () => {
  const answers = { ...profile.freshAnswers(), terms_version: privacy.HEALTH_PRIVACY_VERSION, health_storage_consent: 'Yes', health_ai_consent: 'Yes' };
  const saved = profile.profileDraftFromAnswers(answers, drafts.draftFromProfile(null));
  assert.equal(privacy.healthPrivacy(saved).healthAI, true);
  assert.equal(profile.answersFromProfile(saved).health_ai_consent, 'Yes');
  for (const value of [null, {}, { considerations: 'Profile use acknowledged: "Yes"' }, { considerations: saved.considerations + '\n' + saved.considerations }]) {
    assert.equal(privacy.healthPrivacy(value).healthAI, false);
  }
  answers.health_storage_consent = 'No';
  assert.equal(privacy.healthPrivacy(profile.profileDraftFromAnswers(answers, drafts.draftFromProfile(null))).healthAI, false);
});

test('restored guest health fields cannot become first-time uploads without current storage consent', () => {
  const answers = { ...profile.freshAnswers(), adult_confirmed: 'Yes', consent: 'Yes', terms_version: privacy.HEALTH_PRIVACY_VERSION,
    goal: 'Build strength', training: 'Beginner', equipment: 'Dumbbells', minutes: '20',
    age: '36', gender: 'Woman', height_cm: '170', weight_kg: '65', injury_area: 'Knee', health_details: 'TEST condition', legacy_considerations: 'TEST body note',
    food_allergies: 'TEST allergy', legacy_allergies: 'TEST restriction', sleep_hours: '6', energy: 'Low', stress: 'High' };
  for (const choice of ['', 'No']) {
    const safe = initial.initialAnswersForSave({ ...answers, health_storage_consent: choice, health_ai_consent: 'Yes' }, drafts.emptyDraft);
    const patch = profile.onboardingProfilePatch(safe, drafts.emptyDraft, '2026-12-02T12:00:00Z');
    const restored = profile.answersFromProfile(patch);
    for (const key of ['age','gender','height_cm','weight_kg','injury_area','health_details','legacy_considerations','food_allergies','legacy_allergies','sleep_hours','energy','stress','health_ai_consent']) assert.equal(restored[key], '', key);
    for (const key of ['goal','training','equipment','minutes','adult_confirmed','consent','terms_version']) assert.equal(restored[key], answers[key], key);
    assert.equal(privacy.healthPrivacy(patch).healthStorage, false);
  }
  const opted = { ...answers, health_storage_consent: 'Yes', health_ai_consent: 'Yes' };
  assert.equal(initial.initialAnswersForSave(opted, drafts.emptyDraft), opted, 'explicit current consent permits restoring the optional fields');
  assert.equal(answers.weight_kg, '65', 'the local draft is not erased when its fields are excluded from an upload');
});

test('consent-safe saving retains earlier owner health values and unknown schema metadata', () => {
  const savedAnswers = { ...profile.freshAnswers(), adult_confirmed: 'Yes', consent: 'Yes', terms_version: privacy.HEALTH_PRIVACY_VERSION,
    age: '40', weight_kg: '70', legacy_considerations: 'Saved body note', food_allergies: 'Saved allergy', sleep_hours: '7' };
  const base = profile.profileDraftFromAnswers(savedAnswers, drafts.emptyDraft);
  base.considerations = base.considerations.replace('--- End Forme onboarding ---', 'Future metadata: {"version":2}\n--- End Forme onboarding ---');
  const edited = { ...profile.answersFromProfile(base), goal: 'Build strength', health_storage_consent: 'No', age: '55', weight_kg: '85', legacy_considerations: 'Unconfirmed guest body note', food_allergies: 'Unconfirmed guest allergy', sleep_hours: '4' };
  const patch = profile.onboardingProfilePatch(initial.initialAnswersForSave(edited, base), base, '2026-12-02T12:00:00Z');
  const next = { ...base, ...patch }, decoded = profile.answersFromProfile(next);
  for (const key of ['age','weight_kg','legacy_considerations','food_allergies','sleep_hours']) assert.equal(decoded[key], savedAnswers[key], key);
  assert.equal(decoded.goal, 'Build strength');assert.equal(decoded.consent, 'Yes');assert.equal(decoded.terms_version, privacy.HEALTH_PRIVACY_VERSION);
  assert(next.considerations.includes('Future metadata: {"version":2}'));
  assert.equal(patch.allergies, undefined);assert.equal(patch.experience, undefined);
});
