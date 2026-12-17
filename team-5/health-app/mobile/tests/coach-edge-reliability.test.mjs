import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import { randomUUID } from 'node:crypto';
import ts from 'typescript';
import { loadTrainingCandidate } from '../../ai/evaluation/load-training-candidate.mjs';
import { moduleUrl, readMobile } from './helpers/workout-modules.mjs';
const privacy=await import(moduleUrl(readMobile('../shared/health-privacy.ts')));
const usage=await import(moduleUrl(readMobile('../backend/supabase/functions/_shared/ai-usage.ts')));

const coach = await loadTrainingCandidate();
after(coach.cleanup);
const source = fs.readFileSync(new URL('../../backend/supabase/functions/coach/index.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

/** Actual edge handler; synthetic user-scoped database transport and model boundary. */
function harness({ fail = false, completeError = null, modelOutput = null, workoutRows = null, feedbackRows = null, feedbackError = null, healthConsent = false, revokeBeforeSend = false, revokeAfterScope = false, deleteAfterScope = false, finishTurnAfterScope = false, draftRows = null } = {}) {
  const startedAt = Date.parse('2026-10-21T12:00:00Z');
  let now = startedAt, handler, revoked = false, conversationDeleted = false;
  const transportCalls = [];
  const calls = [], modelCalls = [], diagnostics = [], turns = new Map(), profileReads = new Map();
  const userA = randomUUID(), userB = randomUUID();
  const users = { 'Bearer synthetic-a': userA, 'Bearer synthetic-b': userB };
  class FakeDate extends Date { static now() { return now; } }
  const createClient = (_url, key, options) => {
    const userId = users[options.global.headers?.Authorization];
    const client = {
      auth: { getUser: async () => ({ data: { user: userId ? { id: userId, is_anonymous: false } : null }, error: null }) },
      from(table) {
        const filters = []; let update, single = false;
        const query = {
          select() { return query; }, order() { return query; }, limit(value) { filters.push(['limit', value]); return query; }, maybeSingle() { single = true; return query; },
          eq(field, value) { filters.push([field, value]); return query; },
          gte(field, value) { filters.push(['gte', field, value]); return query; },
          update(value) { update = value; return query; },
          then(resolve, reject) {
            calls.push({ table, userId, filters, update });
            if (!update && single && (table === 'coach_sessions' || table === 'coach_turns')) {
              const id = filters.find(([field]) => field === 'id')?.[1];
              const ownedTurn = table === 'coach_sessions' ? [...turns.values()].find(turn => turn.session_id === id && turn.user_id === userId) : turns.get(id);
              const matching = ownedTurn?.user_id === userId && filters.every(([field, value]) => field === 'id' ? (table === 'coach_sessions' ? ownedTurn.session_id : ownedTurn.id) === value : ownedTurn[field] === value);
              return Promise.resolve({ data: !conversationDeleted && matching ? (table === 'coach_sessions' ? { id: ownedTurn.session_id } : ownedTurn) : null, error: null }).then(resolve, reject);
            }
            if(table==='wellness_profiles')profileReads.set(userId,(profileReads.get(userId)??0)+1);
            const consent=healthConsent&&!revoked&&(!revokeBeforeSend||(profileReads.get(userId)??0)<2);
            const data = update ? null : table === 'wellness_profiles' ? { goal: userId,experience:'Beginner\n--- Forme onboarding v1 ---\nRecent active days per week: "2"\nUsual sleep hours: "SLEEP_SECRET"\nSleep quality: "QUALITY_SECRET"\nUsual energy: "ENERGY_SECRET"\nUsual stress: "STRESS_SECRET"\n--- End Forme onboarding ---',allergies:'Synthetic private allergy',considerations:consent?'--- Forme onboarding v1 ---\nOptional health storage: "Yes"\nOptional health AI context: "Yes"\nTerms version: "2026-12-02"\n--- End Forme onboarding ---':'Synthetic private limitation' } : table === 'nutrition_targets' ? null : table === 'workout_sessions' && workoutRows ? workoutRows(userId) : table === 'workout_feedback' && feedbackRows ? feedbackRows(userId) : [];
            const source=draftRows&&table==='coach_proposals'?draftRows(userId):null;
            const ownedSource=source&&source.user_id===userId?source:null;
            const sourceQuery=filters.find(([key])=>key==='id');
            return Promise.resolve({ data:source?(sourceQuery?(ownedSource?.id===sourceQuery[1]?ownedSource:null):(ownedSource?[ownedSource]:[])):data, error: table === 'workout_feedback' ? feedbackError : null }).then(resolve, reject);
          },
        };
        return query;
      },
      async rpc(name, args) {
        calls.push({ name, args, remaining: 85000 - (now - startedAt) });
        if (name === 'reserve_coach_turn_v2' || name === 'reserve_coach_turn_v3') {
          const turn = { id: args.p_id, user_id: args.p_user_id, session_id: args.p_session_id ?? randomUUID(), user_message: args.p_message, created_at: new Date(startedAt).toISOString(), status: 'processing' };
          turns.set(turn.id, turn); return { data: { created: true, turn }, error: null };
        }
        assert.equal(name, 'complete_coach_turn');
        const turn = { ...turns.get(args.p_id), status: 'completed', assistant_message: args.p_reply, proposal_id: null };
        assert.equal(turn.user_id, args.p_user_id);
        return { data: { turn, proposal: null }, error: completeError };
      },
    };
    return client;
  };
  const provider = { async generateScopedReply(_key, message, context, history, _fetch, timeoutMs) {
    modelCalls.push({ message, context, history, timeoutMs });
    assert(timeoutMs > 0 && timeoutMs <= 77000, 'generation cannot consume receipt persistence time');
    await Promise.resolve();
    if (fail) {
      now = startedAt + timeoutMs;
      throw new coach.contract.CoachError('PROVIDER_TIMEOUT', 504, 'Synthetic timeout');
    }
    return modelOutput ?? { reply: 'Synthetic reply for ' + context.wellness_profile.goal, proposal: null };
  } };
  const module = { exports: {} };
  vm.runInNewContext(code, {
    module, exports: module.exports, Request, Response, AbortSignal, TextDecoder, Uint8Array,
    Date: FakeDate, crypto: { randomUUID }, fetch: async (_url,options) => {
      if(!revokeAfterScope && !deleteAfterScope && !finishTurnAfterScope)throw new Error('Unexpected real transport');
      const body=JSON.parse(options.body);transportCalls.push(body);assert.equal(body.text.format.name,'form_scope','a revoked or deleted conversation must never reach the answer stage');
      if (revokeAfterScope) revoked=true;
      if (deleteAfterScope) conversationDeleted=true;
      if (finishTurnAfterScope) for (const turn of turns.values()) turn.status='failed';
      return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({in_scope:true,scoped_request:'Plan a short workout'})}]}]});
    },
    console: { info: (...values) => diagnostics.push(values), warn: (...values) => diagnostics.push(values) },
    Deno: { env: { get: name => ({ SUPABASE_URL: 'https://synthetic.test', SUPABASE_ANON_KEY: 'public', SUPABASE_SERVICE_ROLE_KEY: 'private', OPENAI_API_KEY: 'synthetic-key' })[name] }, serve: callback => { handler = callback; } },
    require: name => {
      if (name.startsWith('npm:')) return { createClient };
      if (name === './contract.ts') return coach.contract;
      if (name === './scope.ts') return coach.scope;
      if (name === './provider.ts') return revokeAfterScope || deleteAfterScope || finishTurnAfterScope ? coach.provider : provider;
      if (name === '../../../../shared/workout-load.ts') return coach.workoutLoad;
      if (name === '../../../../shared/workout-feedback-history.ts') return coach.workoutFeedbackHistory;
      if (name === '../../../../shared/health-privacy.ts') return privacy;
      if (name === '../_shared/ai-usage.ts') return { withAiUsage: (context,send,operation) => usage.withAiUsage(context,send,operation,async()=>new Response(null,{status:204})) };
      throw new Error('Unexpected dependency ' + name);
    },
  });
  return { calls, modelCalls, transportCalls, diagnostics, userA, userB, invoke: (token = 'a', message = 'Synthetic coaching question', currentDraft) => handler(new Request('https://synthetic.test', {
    method: 'POST', headers: { Authorization: 'Bearer synthetic-' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ request_id: randomUUID(), message, local_date: '2026-10-21',...(currentDraft?{current_draft:currentDraft}:{}) }),
  })) };
}

test('optional health context defaults off, removes nested health metadata, and keeps explicit chat text', async () => {
  const app=harness({feedbackRows:userId=>[{event_id:randomUUID(),user_id:userId,session_id:randomUUID(),exercise_row_id:'row',set_id:'set',exercise_id:'dumbbell_biceps_curl',catalog_version:'2026-10-09.1',feedback:'pain',created_at:'2026-10-20T12:00:00Z'}]});
  assert.equal((await app.invoke('a','I explicitly ask about my sore arm.')).status,200);
  const sent=app.modelCalls[0];
  assert.match(sent.context.wellness_profile.experience,/Beginner/);
  assert.match(sent.context.wellness_profile.experience,/Recent active days/);
  assert.doesNotMatch(JSON.stringify(sent.context),/SLEEP_SECRET|QUALITY_SECRET|ENERGY_SECRET|STRESS_SECRET|Synthetic private allergy|Synthetic private limitation/);
  assert.equal(sent.context.completed_working_loads.length,0);assert.equal(sent.context.recent_workout_feedback.length,0);
  assert.match(sent.message,/sore arm/);
  const allowed=harness({healthConsent:true});assert.equal((await allowed.invoke()).status,200);
  const allowedContext=JSON.stringify(allowed.modelCalls[0].context);
  assert.match(allowedContext,/SLEEP_SECRET/);assert.match(allowedContext,/Synthetic private allergy/);
  assert.doesNotMatch(allowedContext,/Optional health storage|Optional health AI context|Terms version/);
});

test('revocation during context assembly prevents external inference with previously permitted health data',async()=>{
 const app=harness({healthConsent:true,revokeBeforeSend:true});
 const response=await app.invoke();assert.equal(response.status,409);
 assert.equal((await response.json()).error.code,'COACH_CONTEXT_CHANGED');
 assert.equal(app.modelCalls.length,0);assert(!app.calls.some(call=>call.name==='complete_coach_turn'));
 const failed=app.calls.find(call=>call.update);assert.equal(failed.update.status,'failed');
 assert(failed.filters.some(([field,value])=>field==='user_id'&&value===app.userA));
});

test('revocation after real scope classification blocks the later health-bearing answer request',async()=>{
 const app=harness({healthConsent:true,revokeAfterScope:true});const response=await app.invoke();
 assert.equal(response.status,409);assert.equal((await response.json()).error.code,'COACH_CONTEXT_CHANGED');
 assert.equal(app.transportCalls.length,1);assert.doesNotMatch(JSON.stringify(app.transportCalls[0]),/SLEEP_SECRET|Synthetic private allergy/);
 assert(!app.calls.some(call=>call.name==='complete_coach_turn'));
});

for (const interruption of ['deleteAfterScope', 'finishTurnAfterScope']) test(`${interruption} blocks the later answer request and completion`, async () => {
  const app = harness({ [interruption]: true });
  const response = await app.invoke();
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error.code, 'CONVERSATION_DELETED');
  assert.equal(app.transportCalls.length, 1);
  assert(!app.calls.some(call => call.name === 'complete_coach_turn'));
  const checks = app.calls.filter(call => call.table === 'coach_sessions' || (call.table === 'coach_turns' && !call.update && call.filters.some(([field]) => field === 'id')));
  assert(checks.length >= 4);
  assert(checks.every(call => call.filters.some(([field, value]) => field === 'user_id' && value === app.userA)));
});

test('current manual draft reaches the real handler provider boundary with server-owned identity',async()=>{
 const id=randomUUID(),planId=randomUUID();
 const original={plan_id:planId,expected_version:0,before:null,title:'Synthetic walk',kind:'workout',instructions:'Walk comfortably',structured_payload:{schema_version:1,period:'Today',time_commitment:'15 min',expectations:'Review',items:[{label:'Walk',day:'2026-10-21',details:'Comfortable pace',minutes:15}]}};
 const edit={plan_id:planId,title:'Manually shortened walk',instructions:'Walk comfortably for 10 minutes',structured_payload:{...original.structured_payload,items:[{...original.structured_payload.items[0],minutes:10}]}};
 const app=harness({draftRows:userId=>({id,user_id:userId,status:'pending',summary:'Review',changes:[original]})});
 assert.equal((await app.invoke('a','Keep my edits and add a rest day',{proposal_id:id,changes:[edit]})).status,200);
 const sent=app.modelCalls[0].context.pending_draft.changes[0];assert.equal(sent.title,edit.title);assert.equal(sent.structured_payload.items[0].minutes,10);assert.equal(sent.expected_version,0);assert.equal(sent.plan_id,null);
 assert.deepEqual(JSON.parse(JSON.stringify(app.calls.find(call=>/^reserve_coach_turn_v[23]$/.test(call.name)).args.p_current_draft.changes[0].structured_payload)),edit.structured_payload);
 const forged={proposal_id:id,changes:[{...edit,expected_version:99,before:{}}]};
 assert.equal((await app.invoke('a','Forged identity',forged)).status,400);assert.equal(app.modelCalls.length,1);
});

test('provider timeout leaves a persistence reserve and fails only the exact owned processing turn', async () => {
  const app = harness({ fail: true });
  const response = await app.invoke();
  assert.equal(response.status, 504);
  assert.equal((await response.json()).error.code, 'PROVIDER_TIMEOUT');
  const reservation = app.calls.find(call => /^reserve_coach_turn_v[23]$/.test(call.name));
  const failed = app.calls.find(call => call.update);
  assert.equal(app.modelCalls[0].timeoutMs, 77000);
  assert.equal(failed.update.status, 'failed');
  assert.equal(failed.update.error_code, 'PROVIDER_TIMEOUT');
  assert.deepEqual(failed.filters, [['id', reservation.args.p_id], ['user_id', app.userA], ['status', 'processing']]);
  assert(!app.calls.some(call => call.name === 'complete_coach_turn'));
  assert.equal(app.diagnostics[0][1].stage, 'generate');
  assert.equal(app.diagnostics[0][1].elapsed_ms, 77000);
});

test('simultaneous owners retain independent context, reservation and completion receipts', async () => {
  const app = harness();
  const responses = await Promise.all([app.invoke('a', 'Synthetic request A'), app.invoke('b', 'Synthetic request B')]);
  const results = await Promise.all(responses.map(async response => { assert.equal(response.status, 200); return response.json(); }));
  assert.deepEqual(results.map(result => result.turn.user_id), [app.userA, app.userB]);
  assert.deepEqual(results.map(result => result.turn.assistant_message), ['Synthetic reply for ' + app.userA, 'Synthetic reply for ' + app.userB]);
  assert.equal(app.calls.filter(call => /^reserve_coach_turn_v[23]$/.test(call.name)).length, 2);
  assert.equal(app.calls.filter(call => call.name === 'complete_coach_turn').length, 2);
  assert(app.calls.filter(call => call.name === 'complete_coach_turn').every(call => call.remaining >= 8000));
  assert(!JSON.stringify(app.diagnostics).includes('Synthetic request'));
});

test('handler loads bounded owner-scoped completed working evidence under the user client', async () => {
  const load = { basis: 'per_dumbbell', source: 'user', equipmentId: 'dumbbells', equipmentInstance: null, historySessionId: null, guidance: 'Confirmed 4 kg per dumbbell.' };
  const app = harness({ healthConsent:true,workoutRows: userId => [{ id: randomUUID(), user_id: userId, finished_at: '2026-10-20T12:00:00Z',
    exercises: [{ exerciseId: 'dumbbell_biceps_curl', catalogVersion: '2026-10-09.1', sets: [
      { id: 'work', kind: 'working', reps: 8, weightKg: 4, durationSeconds: null, completed: true, load },
      { id: 'warm', kind: 'warmup', reps: 8, weightKg: 4, durationSeconds: null, completed: true, load },
      { id: 'unfinished', kind: 'working', reps: 8, weightKg: 4, durationSeconds: null, completed: false, load },
    ] }] }] });
  assert.equal((await app.invoke()).status, 200);
  const query = app.calls.find(call => call.table === 'workout_sessions');
  assert.equal(query.userId, app.userA);
  assert.ok(query.filters.some(([key, value]) => key === 'user_id' && value === app.userA));
  assert.ok(query.filters.some(([key, value]) => key === 'limit' && value === 20));
  assert.ok(query.filters.some(([key, value]) => key === 'gte' && value === 'finished_at'));
  const history = app.modelCalls[0].context.completed_working_loads;
  assert.equal(history.length, 1); assert.equal(history[0].setId, 'work'); assert.equal(history[0].weightKg, 4);
});

test('stale personal context is a safe conflict, not a connection failure or saved plan', async () => {
  const app = harness({ completeError: { message: 'COACH_CONTEXT_CHANGED private detail' } });
  const response = await app.invoke();
  assert.equal(response.status, 409);
  const text = await response.text();
  assert(text.includes('COACH_CONTEXT_CHANGED')); assert(!text.includes('private detail'));
  assert.equal(app.diagnostics[0][1].stage, 'complete');
});

test('handler supplies private interrupted-set feedback without inventing completed work and scopes its query', async () => {
  const app = harness({ healthConsent:true,feedbackRows: userId => [{ event_id: randomUUID(), user_id: userId, session_id: randomUUID(), exercise_row_id: 'row', set_id: 'set',
    exercise_id: 'dumbbell_biceps_curl', catalog_version: '2026-10-09.1', feedback: 'pain', created_at: '2026-10-20T12:00:00Z' }] });
  assert.equal((await app.invoke()).status, 200);
  const query = app.calls.find(call => call.table === 'workout_feedback');
  assert.equal(query.userId, app.userA);
  assert.ok(query.filters.some(([key, value]) => key === 'user_id' && value === app.userA));
  assert.ok(query.filters.some(([key, value]) => key === 'limit' && value === 100));
  assert.ok(query.filters.some(([key, value]) => key === 'gte' && value === 'created_at'));
  const context = app.modelCalls[0].context;
  assert.equal(context.recent_workout_feedback.length, 1);
  assert.equal(context.recent_workout_feedback[0].feedback, 'pain');
  assert.equal(context.recent_workout_feedback[0].completedSet, undefined);
  assert.equal(context.completed_working_loads.length, 0);
  assert(!JSON.stringify(app.diagnostics).includes('pain'));
});

test('missing feedback data fails context assembly instead of silently ignoring reported restrictions', async () => {
  const app = harness({ feedbackError: { message: 'synthetic unavailable' } });
  assert.equal((await app.invoke()).status, 503);
  assert.equal(app.modelCalls.length, 0);
});

test('edge completion persists only a materialized library recipe and never model selector fields', async () => {
  const output = { reply: 'Review this lunch.', proposal: { summary: 'Lunch', rationale: 'A library meal', scope: 'Today', changes: [{
    plan_id: null, expected_version: 0, title: 'Lunch', kind: 'meal', instructions: 'Check ingredient labels.',
    structured_payload: { schema_version: 1, period: 'Today', time_commitment: 'One meal', expectations: 'An editable draft', items: [{
      label: 'Untrusted model title', day: '2026-10-21', details: 'Lunch', minutes: 15, exercise: null, recipe: null, food: null,
      meal_template_id: coach.meals.mealCatalog[0].id, meal_portion_servings: 1, meal_slot: 'Lunch',
    }] },
  }] } };
  const valid = harness({ modelOutput: output });
  assert.equal((await valid.invoke()).status, 200);
  const proposal = valid.calls.find(call => call.name === 'complete_coach_turn').args.p_proposal;
  const item = proposal.changes[0].structured_payload.items[0];
  assert.equal(item.label, coach.meals.mealCatalog[0].name);
  assert(coach.meals.mealTemplateFacts(item.recipe));
  assert(!('meal_template_id' in item));
  const fabricated = structuredClone(output);
  fabricated.proposal.changes[0].structured_payload.items[0].meal_template_id = 'not-in-the-library';
  const invalid = harness({ modelOutput: fabricated });
  const response = await invalid.invoke();
  assert.equal(response.status, 502);
  assert.equal((await response.json()).error.code, 'INVALID_MODEL_OUTPUT');
  assert(!invalid.calls.some(call => call.name === 'complete_coach_turn'));
  assert.equal(invalid.diagnostics[0][1].stage, 'validate');
});
