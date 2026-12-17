import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { mealCatalogApi as api, mealCatalogData as data } from './helpers/meal-catalog.mjs';

const plain = value => JSON.parse(JSON.stringify(value));
test('100 distinct immutable recipes bind to exact CNF source values and known calories/macros', () => {
  const packedBytes = fs.readFileSync(new URL('../../backend/supabase/functions/food-lookup/catalog.generated.json', import.meta.url));
  const packed = JSON.parse(packedBytes);
  assert.equal(createHash('sha256').update(packedBytes).digest('hex'), data.packedSourceSha256);
  const sourceRows = new Map(packed.foods.map(row => [`cnf:2026:${row[0]}`, row]));
  for (const source of data.ingredientSources) {
    const row = sourceRows.get(source.foodId);
    assert(row, source.foodId);
    assert.equal(source.name, row[1]);
    assert.deepEqual(plain(source.nutrients), Object.fromEntries(packed.nutrientKeys.map((key, index) => [key, row[6][index]])));
    assert.equal(source.serving.amount, 100); assert.equal(source.serving.unit, 'g');
  }
  assert.equal(api.mealCatalog.length, 100);
  assert.equal(new Set(api.mealCatalog.map(entry => entry.id)).size, 100);
  assert.equal(new Set(api.mealCatalog.map(entry => JSON.stringify(entry.ingredients))).size, 100);
  for (const entry of api.mealCatalog) {
    const recipe = api.mealTemplateRecipe(entry.id, entry.slots[0], 1);
    assert.equal(api.getMealTemplate(recipe), entry);
    const facts = api.mealTemplateFacts(recipe);
    for (const key of ['kcal', 'proteinG', 'carbsG', 'fatG']) assert(Number.isFinite(facts.nutrients[key]), `${entry.id}: ${key}`);
    assert(facts.nutrients.kcal > 0);
    assert.equal(facts.name, entry.name); assert.equal(facts.serving.unit, 'serving'); assert.equal(facts.serving.amount, 1);
    assert.equal(facts.source.kind, 'recipe_estimate');
    assert(Object.isFrozen(entry) && Object.isFrozen(entry.ingredients[0]));
  }
});
test('portion and slot changes retain binding; any ingredient, step, note or batch edit invalidates it', () => {
  const original = api.mealTemplateRecipe('chicken-rice-bowl', 'Lunch', 1);
  const single = api.mealTemplateFacts(original);
  const double = api.mealTemplateFacts(api.mealTemplateRecipe('chicken-rice-bowl', 'Dinner', 2));
  assert(Math.abs(double.nutrients.kcal - single.nutrients.kcal * 2) <= 0.01);
  assert.equal(api.getMealTemplate({...original, source: 'ai', slot: 'Dinner'}).id, 'chicken-rice-bowl');
  for (const edit of [r => {r.ingredients[0].amount += 1;}, r => {r.ingredients[0].food_id = 'cnf:2026:999';}, r => {r.ingredients[0].state = 'raw';}, r => {r.ingredients[0].name = 'Different chicken';}, r => {r.ingredients.reverse();}, r => {r.steps[0] += ' Add butter.';}, r => {r.notes += ' Modified.';}, r => {r.servings = 3;}]) {
    const changed = plain(original); edit(changed);
    assert.equal(api.getMealTemplate(changed), null); assert.equal(api.mealTemplateFacts(changed), null);
  }
  original.ingredients[0].amount = 1;
  assert.notEqual(api.mealTemplateRecipe('chicken-rice-bowl', 'Lunch').ingredients[0].amount, 1);
  assert.throws(() => api.mealTemplateRecipe('not-a-recipe', 'Lunch'));
  assert.throws(() => api.mealTemplateRecipe('chicken-rice-bowl', 'Lunch', 3));
});
test('a missing micronutrient never becomes a zero; portions use all recipe sources', () => {
  const sources = new Map(data.ingredientSources.map(source => [source.foodId, source]));
  let gaps = 0;
  for (const entry of api.mealCatalog) {
    const facts = api.mealTemplateFacts(api.mealTemplateRecipe(entry.id, entry.slots[0]));
    for (const key of Object.keys(facts.nutrients)) {
      if (entry.ingredients.some(ingredient => sources.get(ingredient.food_id).nutrients[key] === null)) {
        assert.equal(facts.nutrients[key], null, `${entry.id}: ${key}`); gaps++;
      }
    }
  }
  assert(gaps > 0, 'real source gaps are exercised');
});
test('display copy removes only the known bookkeeping marker, without granting edited recipes facts', () => {
  const recipe = api.mealTemplateRecipe('overnight-oats', 'Breakfast');
  assert(!api.mealDisplayNotes(recipe).includes('Forme library:'));
  recipe.ingredients[0].amount++;
  assert.equal(api.getMealTemplate(recipe), null);
  assert(!api.mealDisplayNotes(recipe).includes('Forme library:'));
  assert.equal(api.mealDisplayNotes({notes: 'My own note.'}), 'My own note.');
  assert.equal(api.mealDisplayNotes({notes: 'Forme library: forme-meals-v1/unknown.\nUser prose.'}), 'Forme library: forme-meals-v1/unknown.\nUser prose.');
});

test('reviewed CNF preparation bases stay explicit, including dry flour/noodles, raw meat and cooked grain weights', () => {
  // Independently reviewed against the pinned CNF descriptions. These are source
  // weight bases, not the final state after following the recipe's cooking steps.
  const reviewed = {
    cooked: [3390,3393,5918,3377,3386,3382,2209,4497,4475,4477,5917,4490,4489,4517,4461,2506,2478,2241,842,743,3156,3195,3212,130,2375,2068,2410],
    raw: [815,2683,125,2460,2363,2380,2213,2484,2401,2144,2399,2116,2361,2385,2088,2225,2500,2395,2394,2091,2405,212,2067,1589,1704,1705,1749,1696,1511,1603,1728,1734,1731],
    as_sold: [3404,3299,1413,4429,4886,4067,3709,7258,3081,3129,3203,6979,120,108,44,61,2565,7591,3399,2534,2590,2511,2516,2522,422,424,3416,3319,2499,2933,2259,178,182,183,196,211,4223],
    prepared: [3338],
  };
  const expected = new Map(Object.entries(reviewed).flatMap(([state, ids]) => ids.map(id => [`cnf:2026:${id}`, state])));
  assert.equal(expected.size, 98);
  assert.equal(data.ingredientSources.length, expected.size);
  for (const source of data.ingredientSources) assert.equal(source.state, expected.get(source.foodId), source.name);
  for (const entry of api.mealCatalog) {
    for (const ingredient of entry.ingredients) {
      assert.equal(ingredient.state, expected.get(ingredient.food_id), `${entry.id}: ${ingredient.name}`);
      assert.equal(ingredient.unit, 'g', 'no unverified volume density is introduced');
    }
    if (entry.ingredients.some(item => item.food_id === 'cnf:2026:7258')) {
      assert.match(entry.steps.join(' '), /Bake or dry-fry the tortillas fully according to (?:their )?package directions/);
      assert.match(entry.notes, /weighed as sold before cooking/);
    }
  }
});

test('known allergen presence survives every recipe and animal ingredients never become plant-based claims', () => {
  // Presence only: composite CNF foods do not supply complete commercial labels,
  // and an empty list must never be interpreted as free from allergens.
  const known = {
    soy: [3404,2209,3416,3319], wheat: [4490,4489,4517,4461,4067,3709,7258,3416],
    sesame: [3338,2522,424], milk: [6979,120,108,44,61,7591],
    peanuts: [3399], 'tree nuts': [2534,2590,7591], egg: [125,130],
    fish: [3156,3195,3081,3129,3203], crustaceans: [3212],
  };
  const animal = new Set([842,743,815,2683,3156,3195,3081,3212,3129,3203]);
  const eggOrDairy = new Set([125,130,6979,120,108,44,61,7591]);
  const uncertainComposite = new Set([4067,3709,7258,3338,7591,183,3319]);
  for (const entry of api.mealCatalog) {
    const ids = entry.ingredients.map(item => Number(item.food_id.split(':').at(-1)));
    const expected = Object.entries(known).filter(([, codes]) => ids.some(id => codes.includes(id))).map(([name]) => name).sort();
    assert.deepEqual(plain(entry.allergens), expected, entry.id);
    if (ids.some(id => animal.has(id))) assert(!entry.dietaryTags.includes('vegetarian'), entry.id);
    if (ids.some(id => animal.has(id) || eggOrDairy.has(id) || uncertainComposite.has(id))) assert(!entry.dietaryTags.includes('plant-based'), entry.id);
    assert(entry.dietaryTags.every(tag => !/free|safe|certified/i.test(tag)), entry.id);
  }
  assert.match(data.scope, /do not certify allergen absence or cross-contact safety/);
});

test('audited one-serving estimates remain within the reviewed recipe range without replacing source energy with 4/4/9', () => {
  for (const entry of api.mealCatalog) {
    const n = api.mealTemplateFacts(api.mealTemplateRecipe(entry.id, entry.slots[0], 1)).nutrients;
    assert(n.kcal >= 200 && n.kcal <= 800, entry.id);
    assert(n.proteinG > 0 && n.proteinG < 60 && n.carbsG > 0 && n.carbsG < 120 && n.fatG > 0 && n.fatG < 40, entry.id);
    const macroEnergy = n.proteinG * 4 + n.carbsG * 4 + n.fatG * 9;
    assert(Math.abs(macroEnergy - n.kcal) / n.kcal < 0.2, entry.id);
  }
  const apple = api.mealTemplateFacts(api.mealTemplateRecipe('apple-peanut-snack', 'Snack')).nutrients;
  assert.equal(apple.kcal, 243.1);
  assert.notEqual(apple.kcal, apple.proteinG * 4 + apple.carbsG * 4 + apple.fatG * 9,
    'CNF food-specific energy remains authoritative; fibre and source factors need not equal 4/4/9');
});
