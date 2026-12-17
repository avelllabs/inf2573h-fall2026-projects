import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function compile(file, dependencies = {}) {
  const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  new Function('exports', 'require', code)(exports, name => {
    if (!(name in dependencies)) throw new Error(`Unexpected dependency: ${name}`);
    return dependencies[name];
  });
  return exports;
}
const shared = compile(new URL('../../shared/food-photo.ts', import.meta.url));
class HttpError extends Error { constructor(body) { super('HTTP error'); this.context = { json: async () => body }; } }
function client(result, changeAccount = false) {
  const calls = [];
  let userId = 'synthetic-owner'; const headers = [];
  const db = { auth: { getSession: async () => ({ data: { session: { user: { id: userId }, access_token: 'synthetic-token' } }, error: null }) },
    functions: { invoke: async (...args) => { calls.push(args); if(changeAccount)userId='another-owner'; return result; } },
    rpc: (...args) => { calls.push(args); return { setHeader(name,value) { headers.push([name,value]); if(changeAccount)userId='another-owner'; return Promise.resolve(result); } }; } };
  const account = compile(new URL('../src/lib/account-request.ts', import.meta.url), { './supabase': { supabase: db } });
  return { calls, headers, ...compile(new URL('../src/lib/food-photo.ts', import.meta.url), {
    '@supabase/supabase-js': { FunctionsHttpError: HttpError }, '../../../shared/food-photo': shared, './account-request': account,
  }) };
}
const request = { request_id: '00000000-0000-4000-8000-000000000001', image_base64: '/9j/AAAA/9k=', mime_type: 'image/jpeg', locale: 'zh', context: 'one bowl', consent: true };
const estimate = { status: 'estimated', meal_name: 'Rice', items: [{ name: 'Rice', portion: 'one bowl', kcal: 220, protein_g: 4, carbs_g: 45, fat_g: 1 }], kcal_low: 180, kcal_high: 280, notes: ['Approximate portion.'] };

test('photo invocation sends one explicit request with consent and the caller cancellation signal', async () => {
  const api = client({ data: { request_id: request.request_id, result: estimate }, error: null });
  const signal = new AbortController().signal;
  assert.deepEqual(await api.analyzeFoodPhoto(request, signal), { request_id: request.request_id, result: estimate });
  assert.equal(api.calls.length, 1);
  assert.equal(api.calls[0][0], 'food-photo');
  assert.deepEqual(api.calls[0][1], { body: request, signal, timeout: 75000, headers: { Authorization: 'Bearer synthetic-token' } });
});
test('sign-in and quota errors map to useful messages while transport failures never retry silently', async () => {
  for (const [code, kind] of [['SIGN_IN_REQUIRED', 'auth'], ['PHOTO_RATE_LIMIT', 'limit'], ['PHOTO_ALREADY_COMPLETED', 'unknown']]) {
    const api = client({ data: null, error: new HttpError({ error: { code } }) });
    await assert.rejects(api.analyzeFoodPhoto(request, new AbortController().signal), error => error.code === code && api.photoAnalysisErrorKind(error) === kind);
    assert.equal(api.calls.length, 1);
  }
  const api = client({ data: null, error: new Error('connection lost') });
  await assert.rejects(api.analyzeFoodPhoto(request, new AbortController().signal), { code: 'CONNECTION_UNKNOWN' });
  assert.equal(api.calls.length, 1);
});
test('already cancelled analysis never sends a request', async () => {
  const api = client({}); const abort = new AbortController(); abort.abort();
  await assert.rejects(api.analyzeFoodPhoto(request, abort.signal), { code: 'CANCELLED' });
  assert.equal(api.calls.length, 0);
});
test('mismatched receipts and malformed or uncertain numeric results cannot become usable estimates', async () => {
  for (const data of [null, { request_id: '00000000-0000-4000-8000-000000000002', result: estimate }, { request_id: request.request_id, result: { ...estimate, status: 'uncertain' } }, { request_id: request.request_id, result: { ...estimate, items: [] } }]) {
    const api = client({ data, error: null });
    await assert.rejects(api.analyzeFoodPhoto(request, new AbortController().signal), { code: 'INVALID_PHOTO_RESULT' });
  }
  const result = { status: 'uncertain', meal_name: '', items: [], kcal_low: 0, kcal_high: 0, notes: ['Try a clearer photo.'] };
  const api = client({ data: { request_id: request.request_id, result }, error: null });
  assert.equal(shared.sumPhotoNutrients((await api.analyzeFoodPhoto(request, new AbortController().signal)).result), null);
});
test('confirmed meal save carries provenance, edited nutrients and the stable retry id without the photo', async () => {
  const api = client({ error: null });
  const meal = { id: '00000000-0000-4000-8000-000000000003', requestId: request.request_id, name: ' Rice ', kcal: 240, protein_g: 5, carbs_g: 48, fat_g: 2, kcalLow: 180, kcalHigh: 280, portionNote: 'one bowl' };
  await api.logPhotoMeal(meal); await api.logPhotoMeal(meal);
  assert.deepEqual(api.calls[0], ['log_photo_meal', { p_id: meal.id, p_request_id: request.request_id, p_name: 'Rice', p_kcal: 240, p_protein_g: 5, p_carbs_g: 48, p_fat_g: 2, p_kcal_low: 180, p_kcal_high: 280, p_portion_note: 'one bowl', p_confirmed: true }]);
  assert.deepEqual(api.calls[1], api.calls[0]);
  assert.equal(JSON.stringify(api.calls).includes('image_base64'), false);
  assert.deepEqual(api.headers, [['Authorization','Bearer synthetic-token'],['Authorization','Bearer synthetic-token']]);
  const failed = client({ error: new Error('receipt lost') });
  await assert.rejects(failed.logPhotoMeal(meal), /Keep this form open/);
  assert.equal(failed.calls.length, 1);
});

test('a photo response or confirmed save cannot be acknowledged after switching accounts', async () => {
  const api = client({data:{request_id:request.request_id,result:estimate},error:null},true);
  await assert.rejects(api.analyzeFoodPhoto(request,new AbortController().signal),error=>error.code==='ACCOUNT_CHANGED'&&api.photoAnalysisErrorKind(error)==='auth');
  const save = client({error:null},true);
  await assert.rejects(save.logPhotoMeal({id:'photo-meal',requestId:request.request_id,name:'Rice',kcal:220,protein_g:4,carbs_g:45,fat_g:1,kcalLow:180,kcalHigh:280,portionNote:'one bowl'}),{code:'ACCOUNT_CHANGED'});
  assert.equal(save.calls.length,1);
});
