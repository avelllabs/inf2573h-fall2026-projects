import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../src/lib/meal-inspiration.ts', import.meta.url), 'utf8');
const {outputText} = ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022}});
const {selectMealIdeas} = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));
const item = (id, cuisine, status = 'editorial_reviewed', base = id) => ({id, baseDishId: base, titleEn:id, titleZh:id, cuisineTags:[cuisine], illustrationKind:'bowl', sourceUrl:'https://www.wikidata.org/wiki/Q648352', reviewStatus:status});
const rows = [item('k1','korean'), item('k2','korean'), item('j1','japanese'), item('raw','chinese','needs_review'), item('j-duplicate','japanese','editorial_reviewed','j1')];
test('unknown allergies and unsupported dietary needs never produce named meal suggestions', () => {
  for(const allergy of ['', 'peanuts', 'none known\npeanuts']) assert.deepEqual(selectMealIdeas(rows,'korean','vegan',allergy),[]);
  for(const diet of ['', 'halal', 'vegan\ncustom']) assert.deepEqual(selectMealIdeas(rows,'korean',diet,'none known'),[]);
});
test('multiple cuisines are represented, source candidates and duplicate bases are excluded', () => {
  assert.deepEqual(selectMealIdeas(rows,'korean\njapanese','vegan','none known').map(x=>x.id),['k1','j1']);
  assert.deepEqual(selectMealIdeas(rows,'japanese','vegan','none known').map(x=>x.id),['j1','k1']);
  assert.deepEqual(selectMealIdeas(rows,'日式','素食','没有已知过敏').map(x=>x.id),['j1','k1']);
  assert(!selectMealIdeas(rows,'chinese','vegan','none known').some(x=>x.id==='raw'));
});
test('the shipped catalog is the reviewed database export and covers every cuisine without repeating a base', () => {
  const bundled = JSON.parse(readFileSync(new URL('../src/data/meal-inspiration.json', import.meta.url), 'utf8'));
  const databaseExport = JSON.parse(readFileSync(new URL('../../data/dishes/curated-mobile.json', import.meta.url), 'utf8'));
  assert.deepEqual(bundled, databaseExport);
  assert.equal(new Set(bundled.items.map(x => x.baseDishId)).size, bundled.items.length);
  for(const row of bundled.items) {
    assert.equal(row.reviewStatus,'editorial_reviewed');
    assert.match(row.sourceUrl,/^https:\/\/www\.wikidata\.org\/wiki\/Q\d+$/);
    assert(['bowl','soup','roast','noodles'].includes(row.illustrationKind));
  }
  for(const cuisine of ['chinese','japanese','korean','mediterranean','south asian','western']) {
    const ideas=selectMealIdeas(bundled.items,cuisine==='western'?'Western / simple meals':cuisine,'vegan','no known food allergies');
    assert.equal(ideas.length,2);
    assert(ideas.every(row=>row.cuisineTags.includes(cuisine)));
  }
});
