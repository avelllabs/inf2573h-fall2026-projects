import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import crypto from 'node:crypto';
import ts from 'typescript';

const catalog = JSON.parse(fs.readFileSync(new URL('../src/data/meal-inspiration.json', import.meta.url), 'utf8'));
const source = fs.readFileSync(new URL('../src/lib/dish-images.ts', import.meta.url), 'utf8');
const output = ts.transpileModule(source.replace("import inspiration from '../data/meal-inspiration.json';", 'const inspiration = ' + JSON.stringify(catalog) + ';'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const { getDishImageId, dishImageCatalog } = await import('data:text/javascript;base64,' + Buffer.from(output).toString('base64'));
const provenance = JSON.parse(fs.readFileSync(new URL('../assets/food/provenance.json', import.meta.url), 'utf8'));

test('each reviewed bilingual name resolves to its own illustration', () => {
  assert.equal(dishImageCatalog.length, 19);
  for (const dish of catalog.items) {
    assert.equal(getDishImageId(dish.titleEn), dish.id);
    assert.equal(getDishImageId(dish.titleZh), dish.id);
    assert.equal(getDishImageId('  ' + dish.titleEn.toUpperCase().replace(/ /g, '   ') + '\n'), dish.id);
  }
  assert.equal(getDishImageId('Ｖｅｇｅｔａｂｌｅ ｆｒｉｅｄ ｒｉｃｅ'), 'vegetable-fried-rice');
});

test('generic dishes, modified meals and ingredient words do not borrow a misleading image', () => {
  for (const name of ['', 'rice', 'bibimbap', 'chana masala', 'Mushroom', 'Vegetable fried rice with chicken', 'Chicken fried rice', '时蔬炒饭加鸡肉', 'Potato filled dosa', 'vegetable-fried-rice']) assert.equal(getDishImageId(name), null, name);
});

test('bundled image bytes and static Metro references exactly cover the reviewed manifest', () => {
  const imageSource = fs.readFileSync(new URL('../src/components/DishImage.tsx', import.meta.url), 'utf8');
  const references = [...imageSource.matchAll(/require\('\.\.\/\.\.\/assets\/food\/([^']+)\.png'\)/g)].map(match => match[1]);
  assert.deepEqual(new Set(references), new Set(catalog.items.map(dish => dish.id)));
  assert.equal(references.length, 19);
  assert.deepEqual(new Set(provenance.images.map(image => image.id)), new Set(references));
  let total = 0;
  for (const image of provenance.images) {
    const bytes = fs.readFileSync(new URL('../assets/food/' + image.file, import.meta.url));
    total += bytes.length;
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), image.sha256);
    assert.equal(bytes.length, image.bytes);
    assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(bytes.readUInt32BE(16), image.width);
    assert.equal(bytes.readUInt32BE(20), image.height);
    assert.ok(image.prompt.length > 100);
  }
  assert.equal(total, provenance.totalBytes);
  assert.equal(provenance.originalBytesPreserved, true);
});
