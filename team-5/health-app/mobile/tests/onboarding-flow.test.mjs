import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import ts from 'typescript';
import { PGlite } from '@electric-sql/pglite';
import { syntheticHealthConsent } from './helpers/health-consent.mjs';

// Real migrations in PGlite plus the app's onboarding modules: optional answers and partial-profile persistence.
const transpile = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const load = js => import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
const optionsJs=transpile(fs.readFileSync(new URL('../src/lib/onboarding-options.ts', import.meta.url), 'utf8'));
const draftJs=transpile(fs.readFileSync(new URL('../src/lib/onboarding-draft.ts', import.meta.url), 'utf8')
  .replace("import {Platform} from 'react-native';", "const Platform={OS:'web'};")
  .replace("import * as SecureStore from 'expo-secure-store';", 'const SecureStore={};'));
const options = await load(optionsJs),drafts=await load(draftJs);
const expanded=await load(transpile(fs.readFileSync(new URL('../src/lib/onboarding-profile.ts',import.meta.url),'utf8'))
  .replace("'./onboarding-draft'",JSON.stringify('data:text/javascript;base64,'+Buffer.from(draftJs).toString('base64')))
  .replace("'./onboarding-options'",JSON.stringify('data:text/javascript;base64,'+Buffer.from(optionsJs).toString('base64'))));
const { questions, cards, toggleChoice, setConsiderationNotes, skipCard, profilePatch, formatConsiderations, notesLimit } = options;
const { emptyDraft, draftFromProfile } = drafts;

test('onboarding cards save through save_wellness_profile without touching other preferences', async t => {
  const db = new PGlite();
  const alice = randomUUID(), bob = randomUUID(), carol=randomUUID();
  async function as(user, fn) {
    await db.exec('set role authenticated');
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
    try { return await fn(); } finally { await db.exec('reset role'); }
  }
  const save = (user, patch) => as(user, async () =>
    (await db.query('select to_jsonb(public.save_wellness_profile($1::jsonb)) as row', [JSON.stringify(patch)])).rows[0].row);
  const without = (row, ...keys) => Object.fromEntries(Object.entries(row).filter(([key]) => ![...keys, 'updated_at'].includes(key)));
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema auth to authenticated,anon,service_role; grant execute on function auth.uid() to authenticated,anon,service_role;");
    for (const user of [alice, bob, carol]) await db.query('insert into auth.users values($1)', [user]);
    const migrations = new URL('../../backend/supabase/migrations/', import.meta.url);
    for (const filename of fs.readdirSync(migrations).filter(f => f.endsWith('.sql')).sort()) {
      await db.exec(fs.readFileSync(new URL(filename, migrations), 'utf8'));
    }

    await t.test('editing changes only the edited cards; unchanged food and sleep preferences keep their saved values', async () => {
      const saved = await save(alice, {
        goal: 'restart gently', experience: 'regular', available_minutes: 35, equipment: 'exercise mat\ngym access',
        considerations: syntheticHealthConsent + '\nTEST synthetic free text', diet_preferences: 'vegetarian', cuisine_preferences: 'Chinese\nJapanese',
        meals_per_day: 3, allergies: 'peanut allergy', plan_period: '2 weeks', assistant_name: 'TEST Coach', sleep_target_hours: 7.5,
        usual_bedtime: '23:30', usual_wake_time: '07:15', onboarding_completed_at: '2026-10-09T15:00:00Z',
      });
      const initial = draftFromProfile(saved);
      let draft = { ...initial };
      draft.considerations = toggleChoice(questions.considerations, draft.considerations, 'careful with back');
      draft.considerations = setConsiderationNotes(draft.considerations, 'TEST synthetic note ');
      draft.equipment = toggleChoice(questions.equipment, draft.equipment, 'dumbbells');
      draft = skipCard(draft, 'unknown-card');
      const patch = profilePatch(draft, initial, '2026-10-15T12:00:00.000Z');
      assert.deepEqual(Object.keys(patch).sort(), ['considerations', 'equipment', 'onboarding_completed_at']);
      const after = await save(alice, patch);
      assert.equal(after.considerations, syntheticHealthConsent + '\nTEST synthetic free text\ncareful with back\nNotes: TEST synthetic note');
      assert.equal(after.equipment, 'exercise mat\ngym access\ndumbbells');
      assert.equal(Date.parse(after.onboarding_completed_at), Date.parse('2026-10-15T12:00:00.000Z'));
      assert.deepEqual(without(after, 'considerations', 'equipment', 'onboarding_completed_at'), without(saved, 'considerations', 'equipment', 'onboarding_completed_at'));
      // Reopening the cards shows exactly what was saved; saving again without changes keeps every answer.
      const reopened = draftFromProfile(after);
      assert.deepEqual(reopened, { ...draft, considerations: syntheticHealthConsent + '\nTEST synthetic free text\ncareful with back\nNotes: TEST synthetic note' });
      const again = await save(alice, profilePatch(reopened, reopened, '2026-10-15T12:05:00.000Z'));
      assert.deepEqual(without(again, 'onboarding_completed_at'), without(after, 'onboarding_completed_at'));
    });

    await t.test('a new person starts empty and skipped cards are stored as unknown (null), never guessed', async () => {
      let draft = { ...emptyDraft };
      draft.goal = toggleChoice(questions.goal, draft.goal, 'move more');
      draft.considerations = toggleChoice(questions.considerations, draft.considerations, 'diabetes');
      draft = skipCard(draft, 'body');
      draft.experience = toggleChoice(questions.experience, draft.experience, 'exercises now and then');
      const row = await save(bob, profilePatch(draft, emptyDraft, '2026-10-15T12:00:00.000Z'));
      assert.equal(row.goal, 'move more');
      assert.equal(row.experience, 'exercises now and then');
      for (const key of ['available_minutes', 'considerations', 'equipment', 'diet_preferences', 'cuisine_preferences', 'meals_per_day',
        'allergies', 'plan_period', 'assistant_name', 'sleep_target_hours', 'usual_bedtime', 'usual_wake_time']) {
        assert.equal(row[key], null, key);
      }
      assert.ok(row.onboarding_completed_at);
      assert.equal(cards.length, 12);
    });

    await t.test('food, horizon and sleep answers round trip through the existing RPC without actual records', async () => {
      await save(bob, { considerations: syntheticHealthConsent });
      const initial = draftFromProfile(await save(bob, {}));
      const draft = { ...initial, diet_preferences: 'vegetarian', cuisine_preferences: 'Chinese\nJapanese', meals_per_day: '3', allergies: 'peanut allergy', plan_period: '2 weeks', sleep_target_hours: '7.25', usual_bedtime: '23:47', usual_wake_time: '07:12' };
      const row = await save(bob, profilePatch(draft, initial, '2026-10-20T12:00:00.000Z'));
      assert.equal(row.diet_preferences, 'vegetarian');
      assert.equal(row.cuisine_preferences, 'Chinese\nJapanese');
      assert.equal(row.meals_per_day, 3);
      assert.equal(row.allergies, 'peanut allergy');
      assert.equal(row.plan_period, '2 weeks');
      assert.equal(Number(row.sleep_target_hours), 7.25);
      assert.equal(row.usual_bedtime, '23:47');
      assert.equal(row.usual_wake_time, '07:12');
      assert.deepEqual(draftFromProfile(row), draft);
      const cleared = await save(bob, profilePatch({ ...draft, allergies: '' }, draft, '2026-10-20T12:05:00.000Z'));
      assert.equal(cleared.allergies, null);
      assert.equal(cleared.usual_bedtime, '23:47');
      const sleep = await db.query('select count(*)::int as count from public.sleep_records');
      assert.equal(sleep.rows[0].count, 0);
    });

    await t.test('the considerations format fits the column limit the database enforces', async () => {
      const choices = syntheticHealthConsent + '\ncareful with knees\nheart condition\npregnant or postpartum';
      const longest = formatConsiderations(choices, 'n'.repeat(notesLimit(choices) + 50));
      assert.equal(longest.length, 2000);
      const draft = { ...draftFromProfile(await save(bob, {})), considerations: longest };
      const row = await save(bob, profilePatch(draft, draftFromProfile(await save(bob, {})), '2026-10-15T12:10:00.000Z'));
      assert.equal(row.considerations, longest);
      await assert.rejects(save(bob, { considerations: longest + 'n' }), { code: '23514' });
      assert.throws(() => profilePatch({ ...draft, considerations: longest + 'n' }, emptyDraft, '2026-10-15T12:10:00.000Z'), RangeError);
    });

    await t.test('expanded Forme baseline round trips through deployed RPC columns without a migration',async()=>{
      const answers={...expanded.freshAnswers(),adult_confirmed:'Yes',consent:'Yes',terms_version:'2026-12-02',health_storage_consent:'Yes',health_ai_consent:'No',age:'28',gender:'Woman',height_cm:'168',weight_kg:'64',goal:'Build strength',training:'Getting back into it',weekdays:'Mon\nWed\nFri',minutes:'20',equipment:'Dumbbells\nBench',location:'Home',physical_state:'Not sure',diet:'Vegetarian',allergy_state:'Add a restriction',food_allergies:'Peanuts',intolerances:'Lactose',likes:'Tofu',dislikes:'Mushrooms',meals:'3',sleep_quality:'Mixed',presenter:'Man'};
      const row=await save(carol,expanded.onboardingProfilePatch(answers,emptyDraft,'2026-10-21T12:00:00.000Z'));
      assert.deepEqual(expanded.answersFromProfile(row),answers);
      assert.equal(expanded.onboardingBmi(expanded.answersFromProfile(row)),22.7);
      assert.equal(row.user_id,carol);assert.equal(row.available_minutes,20);assert.equal(row.meals_per_day,3);
      assert.equal(expanded.presenterFromProfile(row),'man');
      const reopened=draftFromProfile(row);
      assert.deepEqual(expanded.onboardingProfilePatch(expanded.answersFromProfile(row),reopened,'2026-10-21T12:05:00.000Z'),{onboarding_completed_at:'2026-10-21T12:05:00.000Z'});
    });
  } finally {
    await db.close();
  }
});
