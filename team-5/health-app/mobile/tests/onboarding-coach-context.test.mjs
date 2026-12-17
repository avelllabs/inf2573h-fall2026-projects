import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import { randomUUID } from 'node:crypto';
import ts from 'typescript';
import { loadTrainingCandidate } from '../../ai/evaluation/load-training-candidate.mjs';

function evaluate(path, dependencies = {}, globals = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, ...globals, require: name => {
    assert(name in dependencies, `Unexpected dependency ${name}`); return dependencies[name];
  } });
  return module.exports;
}

const drafts = evaluate('../src/lib/onboarding-draft.ts', { 'react-native': { Platform: { OS: 'web' } }, 'expo-secure-store': {} });
const options = evaluate('../src/lib/onboarding-options.ts');
const profile = evaluate('../src/lib/onboarding-profile.ts', { './onboarding-draft': drafts, './onboarding-options': options });
const privacy = evaluate('../../shared/health-privacy.ts');
const initial = evaluate('../src/lib/initial-onboarding.ts', { '../../../shared/health-privacy': privacy, './onboarding-profile': profile });
const candidate = await loadTrainingCandidate();
after(candidate.cleanup);
const plain = value => JSON.parse(JSON.stringify(value));

/** Run the real edge handler with the real saved-profile serializer and context
 * filtering. Only database transport and the model response are synthetic. */
async function deliveredContext(savedProfile) {
  const owner = randomUUID(), sessionId = randomUUID(), calls = [], modelCalls = [];
  let handler, turn;
  const createClient = (_url, _key, settings) => ({
    auth: { getUser: async () => ({ data: { user: { id: owner, is_anonymous: false } }, error: null }) },
    from(table) {
      const filters = []; let single = false;
      const query = {
        select() { return query; }, order() { return query; }, limit() { return query; },
        eq(field, value) { filters.push([field, value]); return query; }, gte() { return query; },
        maybeSingle() { single = true; return query; },
        then(resolve, reject) {
          assert.equal(settings.global.headers?.Authorization, 'Bearer synthetic-onboarding', 'profile context uses the authenticated client');
          calls.push({ table, filters });
          let data;
          if (table === 'wellness_profiles') {
            assert(filters.some(([field, value]) => field === 'user_id' && value === owner)); data = savedProfile;
          } else if (table === 'coach_sessions') data = { id: sessionId };
          else if (table === 'coach_turns' && single) data = turn;
          else if (['coach_turns', 'plans', 'coach_proposals', 'workout_sessions', 'workout_feedback'].includes(table)) data = [];
          else if (table === 'nutrition_targets') data = null;
          else assert.fail(`Unexpected context read ${table}`);
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        },
      };
      return query;
    },
    async rpc(name, args) {
      assert.equal(args.p_user_id, owner);
      if (name === 'reserve_coach_turn_v3') {
        turn = { id: args.p_id, user_id: owner, session_id: sessionId, status: 'processing', user_message: args.p_message, created_at: new Date().toISOString() };
        return { data: { created: true, turn }, error: null };
      }
      assert.equal(name, 'complete_coach_turn');
      return { data: { turn: { ...turn, status: 'completed', assistant_message: args.p_reply }, proposal: null }, error: null };
    },
  });
  evaluate('../../backend/supabase/functions/coach/index.ts', {
    'npm:@supabase/supabase-js@2.117.3': { createClient },
    './contract.ts': candidate.contract, './scope.ts': candidate.scope,
    './provider.ts': { generateScopedReply: async (_key, message, context, history) => {
      modelCalls.push(plain({ message, context, history }));
      return { reply: 'Synthetic context-bound response.', proposal: null };
    } },
    '../_shared/ai-usage.ts': { withAiUsage: async (scope, send, operation) => { await scope.beforeSend(); return operation(send); } },
    '../../../../shared/workout-load.ts': candidate.workoutLoad,
    '../../../../shared/workout-feedback-history.ts': candidate.workoutFeedbackHistory,
    '../../../../shared/health-privacy.ts': privacy,
  }, {
    Request, Response, AbortSignal, TextDecoder, Uint8Array, Date, crypto: { randomUUID },
    fetch: () => { throw Error('No network is permitted in this test'); }, console: { info() {}, warn() {} },
    Deno: { env: { get: name => ({ SUPABASE_URL: 'https://synthetic.test', SUPABASE_ANON_KEY: 'synthetic-public', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service', OPENAI_API_KEY: 'synthetic-provider' })[name] }, serve: callback => { handler = callback; } },
  });
  const response = await handler(new Request('https://synthetic.test', {
    method: 'POST', headers: { Authorization: 'Bearer synthetic-onboarding', 'Content-Type': 'application/json' },
    body: JSON.stringify({ request_id: randomUUID(), message: 'Create a plan using my saved preferences.', local_date: '2026-12-03' }),
  }));
  assert.equal(response.status, 200, await response.text());
  assert.equal(modelCalls.length, 1);
  return { ...modelCalls[0], calls };
}

const enteredAnswers = changes => ({ ...profile.freshAnswers(), adult_confirmed: 'Yes', consent: 'Yes', terms_version: privacy.HEALTH_PRIVACY_VERSION,
  goal: 'Build strength', training: 'New to training', weekdays: 'Mon\nThu', minutes: '30', equipment: 'Dumbbells',
  age: '34', gender: 'Another identity', gender_detail: 'SYNTHETIC_IDENTITY', height_cm: '172', weight_kg: '68',
  physical_state: 'Pain or injury\nDisability or access needs\nHealth considerations', injury_area: 'SYNTHETIC_KNEE', injury_stage: 'Currently painful',
  avoid_movements: 'SYNTHETIC_AVOID', access_needs: 'SYNTHETIC_ACCESS', access_equipment: 'SYNTHETIC_SUPPORT',
  health_context: 'Add a condition', health_details: 'SYNTHETIC_CONDITION', clinician_guidance: 'SYNTHETIC_GUIDANCE', ...changes });
function savedAnswers(answers, base = drafts.emptyDraft) {
  return { ...base, ...profile.onboardingProfilePatch(initial.initialAnswersForSave(answers, base), base, '2026-12-03T12:00:00Z') };
}

for (const permissions of [{ storage: '', ai: '' }, { storage: '', ai: 'Yes' }, { storage: 'Yes', ai: '' }, { storage: 'Yes', ai: 'Yes' }]) {
  test(`onboarding answers reach Coach only under both consents (storage=${permissions.storage || 'off'}, AI=${permissions.ai || 'off'})`, async () => {
    const saved = savedAnswers(enteredAnswers({ health_storage_consent: permissions.storage, health_ai_consent: permissions.ai }));
    const decoded = profile.answersFromProfile(saved), sent = await deliveredContext(saved), context = sent.context.wellness_profile;
    assert.equal(context.goal, 'Build strength'); assert.equal(context.experience, 'New to training');
    assert.equal(context.available_minutes, 30); assert.match(context.equipment, /Dumbbells/);
    assert.match(context.equipment, /Preferred training days: "Mon\\nThu"/);
    assert.equal(decoded.height_cm, permissions.storage ? '172' : '');
    assert.equal(decoded.injury_area, permissions.storage ? 'SYNTHETIC_KNEE' : '');
    const shared = permissions.storage === 'Yes' && permissions.ai === 'Yes';
    assert.equal(privacy.healthPrivacy(saved).healthAI, shared);
    if (shared) {
      for (const key of ['age', 'gender', 'gender_detail', 'height_cm', 'weight_kg', 'physical_state', 'injury_area', 'injury_stage', 'avoid_movements', 'access_needs', 'access_equipment', 'health_context', 'health_details', 'clinician_guidance']) {
        assert(context.considerations.includes(`${profile.answerLabels[key]}: ${JSON.stringify(decoded[key])}`), key);
      }
      assert.doesNotMatch(context.considerations, /Optional health storage|Optional health AI context|Terms version/);
    } else {
      assert.equal(context.considerations, null);
      assert.doesNotMatch(JSON.stringify(sent.context), /SYNTHETIC_|Age in years|Gender identity|Height in cm|Weight in kg|Movement considerations status/);
    }
    assert(!sent.calls.some(call => call.table === 'body_records'), 'Coach uses profile measurements rather than independently reading Body journal history');
  });
}

test('unknown, withheld, and none-known movement answers stay distinct at the actual Coach boundary', async () => {
  for (const status of ['', 'Not sure', 'Prefer not to say', 'None known']) {
    const answers = { ...profile.freshAnswers(), adult_confirmed: 'Yes', consent: 'Yes', terms_version: privacy.HEALTH_PRIVACY_VERSION,
      health_storage_consent: 'Yes', health_ai_consent: 'Yes', physical_state: status };
    const sent = await deliveredContext(savedAnswers(answers)), context = sent.context.wellness_profile.considerations;
    if (status) assert(context.includes(`Movement considerations status: ${JSON.stringify(status)}`));
    else assert.doesNotMatch(context, /Movement considerations status|None known/);
    assert.doesNotMatch(context, /Age in years|Gender identity|Height in cm|Weight in kg|Pain or injury area/);
  }
});

test('declining storage preserves saved account history but does not send it to Coach', async () => {
  const base = drafts.draftFromProfile(savedAnswers(enteredAnswers({ health_storage_consent: 'Yes', health_ai_consent: 'Yes' })));
  const saved = savedAnswers(enteredAnswers({ health_storage_consent: '', health_ai_consent: '', height_cm: '180', injury_area: 'NEW_UNSAVED_DETAIL' }), base);
  const decoded = profile.answersFromProfile(saved), sent = await deliveredContext(saved);
  assert.equal(decoded.height_cm, '172'); assert.equal(decoded.injury_area, 'SYNTHETIC_KNEE');
  assert.equal(privacy.healthPrivacy(saved).healthStorage, false); assert.equal(privacy.healthPrivacy(saved).healthAI, false);
  assert.equal(sent.context.wellness_profile.considerations, null);
  assert.doesNotMatch(JSON.stringify(sent.context), /SYNTHETIC_|NEW_UNSAVED_DETAIL/);
});

test('multiple chosen goals reach the actual Coach context intact without enabling health sharing', async () => {
  const answers = { ...profile.freshAnswers(), adult_confirmed: 'Yes', consent: 'Yes', terms_version: privacy.HEALTH_PRIVACY_VERSION,
    goal: 'Build strength\nImprove fitness\nFeel more energetic', training: 'New to training', weekdays: 'Mon\nThu', minutes: '30', equipment: 'Bodyweight only' };
  const saved = savedAnswers(answers), sent = await deliveredContext(saved);
  assert.equal(profile.answersFromProfile(saved).goal, answers.goal);
  assert.equal(sent.context.wellness_profile.goal, answers.goal);
  assert.equal(privacy.healthPrivacy(saved).healthAI, false);
  assert.equal(sent.context.wellness_profile.considerations, null);
  assert.equal(sent.context.wellness_profile.available_minutes, 30);
  assert.match(sent.context.wellness_profile.equipment, /Preferred training days: "Mon\\nThu"/);
});
