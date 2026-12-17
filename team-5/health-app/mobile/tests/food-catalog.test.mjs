import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const base = new URL('../../', import.meta.url), modules = new Map();
async function load(relative, replacements = {}) {
  const file = new URL(relative, base); let source = fs.readFileSync(file, 'utf8');
  for (const [from,to] of Object.entries(replacements)) source = source.replace(from,to);
  if (file.pathname.endsWith('.json')) return 'data:text/javascript;base64,' + Buffer.from(`export default ${source}`).toString('base64');
  let output = ts.transpileModule(source,{ compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
  for (const match of [...output.matchAll(/from ['"](\.[^'"]+)['"](?: with \{ type: 'json' \})?/g)]) {
    const target = new URL(match[1],file); if (!modules.has(target.href)) modules.set(target.href,await load(target.href));
    output = output.replace(match[0],`from '${modules.get(target.href)}'`);
  }
  return 'data:text/javascript;base64,' + Buffer.from(output).toString('base64');
}
const shared = await import(await load('shared/food-catalog.ts'));
const contract = await import(await load('backend/supabase/functions/food-lookup/contract.ts'));
const adapter = await import(await load('backend/supabase/functions/food-lookup/off.ts'));
const {makeCatalog} = await import(await load('backend/supabase/functions/food-lookup/catalog.ts'));
const nutrition = await import(await load('shared/nutrition.ts'));
const snapshot = JSON.parse(fs.readFileSync(new URL('backend/supabase/functions/food-lookup/catalog.generated.json',base),'utf8'));
const catalog = makeCatalog(snapshot);
const fixture = () => ({status:'success',product:{code:'0034000470693',product_name:'Synthetic label',brands:'Synthetic',serving_size:'1 piece (20 g)',serving_quantity_unit:'g',countries_tags:['en:canada'],last_modified_t:1700000000,nutriments:{'energy-kcal_100g':400,fat_100g:12,'saturated-fat_100g':2,'trans-fat_100g':0,carbohydrates_100g:62,fiber_100g:3,sugars_100g:18,proteins_100g:8,sodium_100g:0.27,sodium_unit:'mg',calcium_100g:0.1}}});

test('GTIN check digits, UPC leading zeros and malformed codes cannot alias unrelated products',()=>{
  assert.equal(shared.normalizeFoodBarcode('034000470693'),'0034000470693');
  assert.equal(shared.normalizeFoodBarcode('0 0340-00470693'),'0034000470693');
  assert.equal(shared.normalizeFoodBarcode('00034000470693'),'0034000470693');
  for(const value of ['0034000470694','0000000000000','034000','123456789012345','https://example.test/0034000470693',null,34000470693]) assert.throws(()=>shared.normalizeFoodBarcode(value));
});
test('food lookup request bounds and action isolation reject arbitrary query and URL inputs',()=>{
  assert.deepEqual(contract.parseFoodLookupRequest({action:'search',query:'  egg raw ',locale:'fr-CA'}),{action:'search',query:'egg raw',locale:'fr-CA'});
  assert.equal(contract.parseFoodLookupRequest({action:'barcode',barcode:'034000470693'}).barcode,'0034000470693');
  for(const value of [{action:'search',query:'ab'},{action:'search',query:'x'.repeat(81)},{action:'search',query:'a b c d e f g h i'},{action:'search',query:'egg',url:'https://bad.test'},{action:'detail',id:'https://bad.test'},{action:'detail',id:'cnf:2026:1',locale:'xx'},{action:'barcode',barcode:'0034000470694'}]) assert.throws(()=>contract.parseFoodLookupRequest(value));
});
test('all 5993 CNF and 876 exact menu entries have validated null-preserving Canadian-shaped facts',()=>{
  assert.equal(snapshot.foods.length,5993);assert.equal(snapshot.chains.length,876);assert.equal(snapshot.nutrientKeys.length,13);
  for(const [id] of [...snapshot.foods.map(row=>[`cnf:2026:${row[0]}`]),...snapshot.chains.map(row=>[`chain:${row[0]}`])]) {
    const result = catalog.detail(id); assert.ok(nutrition.validateNutritionFacts(result.food),`${id}: invalid shared facts`);
    assert.equal(Object.keys(result.food.nutrients).length,13);
  }
});
test('CNF source amounts, actual zeros and unknowns are unchanged for every core observation',()=>{
  for(const row of snapshot.foods) {
    const facts = catalog.detail(`cnf:2026:${row[0]}`).food;
    snapshot.nutrientKeys.forEach((key,index)=>assert.equal(facts.nutrients[key],row[6][index]));
    assert.deepEqual(facts.serving,{amount:100,unit:'g',household:'100 g edible portion'});
  }
  assert.ok(snapshot.foods.some(row=>row[6].includes(null)));assert.ok(snapshot.foods.some(row=>row[6].includes(0)));
});
test('verified serving grams are food-specific; CNF volume is not silently treated as equal grams',()=>{
  const result = catalog.detail('cnf:2026:1700');
  const serving = result.servings.find(item=>item.id==='cnf:415');
  assert.ok(serving);assert.equal(serving.grams,257.819);assert.match(serving.label,/250/);
  assert.equal(snapshot.foods.reduce((count,row)=>count+row[7].length,0),21206);
  assert.ok(!result.servings.some(item=>item.id==='cnf:1116'));
});
test('search is bilingual, accent-insensitive, all-token and bounded with an honest total',()=>{
  const result = catalog.search('chicken');assert.equal(result.foods.length,20);assert.ok(result.total>20);
  const french = catalog.search('fromage','fr-CA');assert.ok(french.foods.length>0);assert.ok(french.foods.every(item=>item.name.toLowerCase().includes('fromage')));
  const matches = catalog.search('chicken breast');assert.ok(matches.foods.every(item=>/chicken/i.test(item.name)&&/breast/i.test(item.name)));
  assert.equal(catalog.detail('cnf:2026:99999999').food,null);
});
test('menu servings with absent or rounded-zero mass remain named servings, including Tim Hortons',()=>{
  const unknown = snapshot.chains.filter(row=>row[5]===null&&row[6]===null);assert.equal(unknown.length,348);
  for(const row of unknown) {
    const result=catalog.detail(`chain:${row[0]}`);assert.equal(result.food.serving.unit,'serving');assert.equal(result.food.serving.amount,1);assert.equal(result.food.serving.household,row[4]);assert.match(result.warnings.join(' '),/cannot be calculated/);
  }
  const tim = catalog.search('Tim Hortons');assert.ok(tim.foods.length>0);assert.equal(tim.foods[0].brand,'Tim Hortons Canada');
});
test('barcode values use normalized units and source warnings, never country verification or label rounding',()=>{
  const result=adapter.normalizeOffProduct(fixture(),'034000470693','2026-10-12T00:00:00Z');
  assert.ok(nutrition.validateNutritionFacts(result.food));assert.equal(result.food.nutrients.sodiumMg,270);assert.equal(result.food.nutrients.calciumMg,100);assert.equal(result.food.nutrients.transFatG,0);assert.equal(result.food.nutrients.ironMg,null);
  assert.equal(result.provenance.canadianMarketEvidence,'community_listed');assert.match(result.warnings.join(' '),/not a verified Canadian label/);
});
test('barcode identity mismatch is rejected and missing nutrient facts remain unavailable',()=>{
  const value=fixture();value.product.code='3017620422003';assert.throws(()=>adapter.normalizeOffProduct(value,'034000470693','2026-10-12'),error=>error.code==='PRODUCT_MISMATCH');
  const absent=fixture();delete absent.product.nutriments;assert.equal(adapter.normalizeOffProduct(absent,'034000470693','2026-10-12').food,null);
  const missingName=fixture();delete missingName.product.product_name;assert.equal(adapter.normalizeOffProduct(missingName,'034000470693','2026-10-12').food,null);
});
test('barcode liquids retain millilitres and unknown serving units never acquire fabricated grams',()=>{
  const liquid=fixture();liquid.product.serving_quantity_unit='ml';liquid.product.serving_size='1 cup (250 ml)';assert.equal(adapter.normalizeOffProduct(liquid,'034000470693','2026-10-12').food.serving.unit,'ml');
  const unknown=fixture();delete unknown.product.serving_quantity_unit;unknown.product.serving_size='1 piece';unknown.product.nutriments={'energy-kcal_serving':80,proteins_serving:2};
  const result=adapter.normalizeOffProduct(unknown,'034000470693','2026-10-12');assert.equal(result.food.serving.unit,'serving');assert.equal(result.food.nutrients.kcal,80);
  delete unknown.product.serving_size;assert.equal(adapter.normalizeOffProduct(unknown,'034000470693','2026-10-12').food,null);
  const conflicting=fixture();conflicting.product.serving_quantity_unit='ml';assert.equal(adapter.normalizeOffProduct(conflicting,'034000470693','2026-10-12').food,null);
});
test('barcode malformed nutrient values stay unknown and prepared fields are not substituted',()=>{
  const input=fixture();input.product.nutriments={'energy-kcal_100g':-1,fat_100g:NaN,proteins_100g:4,'iron_100g':'1','energy-kcal_prepared_100g':99};
  const result=adapter.normalizeOffProduct(input,'034000470693','2026-10-12');assert.equal(result.food.nutrients.kcal,null);assert.equal(result.food.nutrients.ironMg,null);assert.equal(result.food.nutrients.fatG,null);assert.equal(result.food.nutrients.proteinG,4);
});
test('barcode fetch is read-only, fixed-host, bounded and sends no user token or health payload',async()=>{
  let calls=0;await adapter.lookupBarcode('034000470693',async(url,options)=>{
    calls++;assert.equal(url.hostname,'world.openfoodfacts.org');assert.match(url.pathname,/v3\.4\/product\/0034000470693/);assert.equal(options.method,'GET');assert.equal(options.redirect,'error');assert.equal(options.body,undefined);assert.equal(options.headers.Authorization,undefined);assert.match(options.headers['User-Agent'],/Form/);return Response.json(fixture());
  });assert.equal(calls,1);
  assert.equal((await adapter.lookupBarcode('034000470693',async()=>new Response('',{status:404}))).food,null);
  await assert.rejects(adapter.lookupBarcode('034000470693',async()=>new Response('SECRET',{status:429})),error=>error.code==='BARCODE_RATE_LIMIT'&&!error.message.includes('SECRET'));
});
test('bounded JSON reader rejects oversized streams, invalid JSON and cancelled requests',async()=>{
  await assert.rejects(adapter.readSmallJson(new Response('x'.repeat(20)),10),error=>error.code==='RESPONSE_TOO_LARGE');
  await assert.rejects(adapter.readSmallJson(new Response('{oops')),error=>error.code==='INVALID_LOOKUP_JSON');
  const controller=new AbortController();let cancelled=false;const stream=new ReadableStream({cancel(){cancelled=true;}});const reading=adapter.readSmallJson(new Response(stream),100,controller.signal);controller.abort();await assert.rejects(reading,error=>error.code==='LOOKUP_TIMEOUT');assert.equal(cancelled,true);
});
test('edge enforces real-user auth, bounded request and persistent quota before any catalog or provider call',async()=>{
  const prior={Deno:globalThis.Deno,fetch:globalThis.fetch,client:globalThis.__foodClient,warn:console.warn};let handler,user={id:'synthetic',is_anonymous:false},limitError=null,providerCalls=0;const reservations=[];
  globalThis.Deno={env:{get:name=>({SUPABASE_URL:'https://synthetic.test',SUPABASE_ANON_KEY:'public',SUPABASE_SERVICE_ROLE_KEY:'secret'})[name]},serve:fn=>{handler=fn;}};
  globalThis.__foodClient=(_url,key)=>key==='public'?{auth:{getUser:async()=>({data:{user},error:null})}}:{rpc:async(name,args)=>{reservations.push({name,args});return {error:limitError};}};
  globalThis.fetch=async()=>{providerCalls++;return Response.json(fixture());};console.warn=()=>{};
  try {
    const source=await load('backend/supabase/functions/food-lookup/index.ts',{"import { createClient } from 'npm:@supabase/supabase-js@2.117.3';":'const createClient=globalThis.__foodClient;'});await import(source);
    const invoke=(body={action:'search',query:'apple'},authorization='Bearer synthetic')=>handler(new Request('https://synthetic.test',{method:'POST',headers:{'Content-Type':'application/json',Authorization:authorization},body:JSON.stringify(body)}));
    assert.equal((await invoke(undefined,'')).status,401);user={...user,is_anonymous:true};assert.equal((await invoke()).status,401);assert.equal(reservations.length,0);user={...user,is_anonymous:false};
    assert.equal((await invoke({action:'search',query:'x'})).status,400);assert.equal(reservations.length,0);
    assert.equal((await invoke()).status,200);assert.equal(reservations[0].name,'reserve_food_lookup_request');assert.deepEqual(reservations[0].args,{p_user_id:'synthetic',p_barcode:false});assert.equal(providerCalls,0);
    limitError={message:'FOOD_LOOKUP_RATE_LIMIT'};assert.equal((await invoke({action:'barcode',barcode:'034000470693'})).status,429);assert.equal(providerCalls,0);
    limitError=null;assert.equal((await invoke({action:'barcode',barcode:'034000470693'})).status,200);assert.equal(providerCalls,1);
  } finally {globalThis.Deno=prior.Deno;globalThis.fetch=prior.fetch;globalThis.__foodClient=prior.client;console.warn=prior.warn;}
});
