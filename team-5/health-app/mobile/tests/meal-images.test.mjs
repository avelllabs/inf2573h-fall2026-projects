import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import ts from 'typescript';

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const identities = JSON.parse(read('../../data/meals/recipe-identities.json'));
const atlas = JSON.parse(read('../assets/forme/meal-atlas-provenance.json'));
const catalog = JSON.parse(read('../../data/meals/catalog.json'));
const source = read('../src/lib/meal-images.ts')
  .replace("import identities from '../../../data/meals/recipe-identities.json';", `const identities = ${JSON.stringify(identities)};`)
  .replace("import atlas from '../../assets/forme/meal-atlas-provenance.json';", `const atlas = ${JSON.stringify(atlas)};`);
const js = ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.ES2022,target:ts.ScriptTarget.ES2022}}).outputText;
const {mealImageId,mealImageCell,recipeImageId,mealAtlasFrame,legacyMealImageIds} = await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));

test('all100 released recipes have exact identity and one bundled visual source',()=>{
  assert.equal(identities.items.length,100);
  assert.deepEqual(catalog.items.map(item=>[item.id,item.name]),identities.items.map(item=>[item.id,item.name]));
  const legacy=JSON.parse(read('../assets/food/provenance.json'));
  assert.deepEqual(legacyMealImageIds,new Set(legacy.images.map(item=>item.id)));
  const photoIds=new Set(['lemon-chicken-bowl','yogurt-berries','salmon-greens','overnight-oats','chicken-rice-bowl','tofu-rice-bowl','eggs-toast']);
  for(const item of identities.items){
    assert.equal(mealImageId(item.name.toUpperCase()),item.id);
    assert.equal(recipeImageId({notes:`Forme library: forme-meals-v1/${item.id}.\nRecipe notes.`}),item.id);
    assert.equal(Number(legacyMealImageIds.has(item.id))+Number(photoIds.has(item.id))+Number(Boolean(mealImageCell(item.id))),1,item.id);
  }
  assert.equal(atlas.images.length,74);
  assert.equal(new Set(atlas.images.map(cell=>`${cell.atlas}/${cell.row}/${cell.column}`)).size,74);
  for(const cell of atlas.images){assert(cell.atlas>=1&&cell.atlas<=5);assert(cell.row>=0&&cell.row<4);assert(cell.column>=0&&cell.column<4);if(cell.atlas===5)assert(cell.row*4+cell.column<10);}
});
test('unknown or similar names and malformed identity markers cannot borrow recipe imagery',()=>{
  for(const name of ['banana','chicken','Banana milk smoothie with chocolate','Unknown meal'])assert.equal(mealImageId(name),null);
  for(const notes of ['Forme library: forme-meals-v1/unknown.','Forme library: forme-meals-v2/banana-milk-smoothie.','Forme library: forme-meals-v1/banana-milk-smoothie','Forme library: forme-meals-v1/banana-milk-smoothie.\nForme library: forme-meals-v1/banana-milk-smoothie.'])assert.equal(recipeImageId({notes}),null);
  assert.equal(recipeImageId(null),null);
});
test('all five original atlas files match provenance and are reachable by literal Metro requires',()=>{
  const component=read('../src/components/PlanFoodImage.tsx');
  for(const image of atlas.atlases){
    const bytes=fs.readFileSync(new URL('../assets/forme/'+image.file,import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),image.sha256);
    assert.equal(bytes.length,image.bytes);assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(bytes.readUInt32BE(16),image.width);assert.equal(bytes.readUInt32BE(20),image.height);
    assert(component.includes(`require('../../assets/forme/${image.file}')`));
    assert(atlas.prompts[image.promptIndex].length>100);assert.equal(image.reviewed,true);
  }
});
test('square, portrait and wide crops stay within their selected cell',()=>{
  for(const [width,height] of [[80,80],[64,100],[349,180]])for(const row of [0,3])for(const column of [0,3]){
    const frame=mealAtlasFrame(width,height,row,column),side=Math.max(width,height);
    const left=frame.left+column*side,top=frame.top+row*side;
    assert(left<=0&&top<=0);assert(left+side>=width&&top+side>=height);
    assert.equal(frame.width,side*4);assert.equal(frame.height,side*4);
  }
});
