"""Rebuild the small original recipe library from explicit recipe specs and pinned CNF rows.

No dish-name matching, inferred cooking yields, density conversions or nutrient imputation.
The recipe author chooses each food code, preparation state and amount in recipe-specs.json.
"""
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PACKED = ROOT.parents[1] / 'backend/supabase/functions/food-lookup/catalog.generated.json'


def build():
    packed_bytes = PACKED.read_bytes()
    packed = json.loads(packed_bytes)
    spec = json.loads((ROOT / 'recipe-specs.json').read_text(encoding='utf-8'))
    identities = json.loads((ROOT / 'recipe-identities.json').read_text(encoding='utf-8'))
    rows = {row[0]: row for row in packed['foods']}
    sources = []
    for key, ingredient in spec['ingredients'].items():
        code, name, state, allergens, animal = ingredient
        row = rows[code]
        nutrients = dict(zip(packed['nutrientKeys'], row[6]))
        assert all(nutrients[k] is not None for k in ['kcal', 'proteinG', 'carbsG', 'fatG']), key
        sources.append({'schemaVersion': 1, 'foodId': f'cnf:2026:{code}', 'name': row[1], 'brand': None, 'barcode': None,
            'serving': {'amount': 100, 'unit': 'g', 'household': None}, 'state': state, 'nutrients': nutrients,
            'source': {'kind': 'cnf', 'reference': f"Canadian Nutrient File 2026, food {code}: {row[1]}. {packed['source']['source_url']}", 'retrievedAt': packed['source']['retrieved_at']},
            'notes': f'100 g edible portion. Library ingredient: {name}; preparation basis explicitly reviewed against this source description.'})
    items = []
    assert len(spec['recipes']) == len(identities['items']) == 100
    assert {r['id'] for r in identities['items']} == set(spec['recipes'])
    for identity in identities['items']:
        rid = identity['id']
        recipe = spec['recipes'][rid]
        minutes, parts, steps, note = recipe
        ingredients, allergens, animals = [], set(), set()
        for key, amount in parts:
            code, name, state, contains, animal = spec['ingredients'][key]
            ingredients.append({'name': name, 'amount': amount * 2, 'unit': 'g', 'state': state,
                'kind': 'seasoning' if key in spec['seasonings'] else 'ingredient', 'food_id': f'cnf:2026:{code}'})
            allergens.update(contains)
            if animal:
                animals.add(animal)
        tags = [] if 'meat' in animals or 'fish' in animals else ['vegetarian']
        # Composite commercial foods have no complete ingredient declaration in CNF.
        # Do not infer vegan suitability from a dish name or missing animal tag.
        if not animals and not any(key in {'bread', 'pita', 'wrap', 'hummus', 'pesto', 'curry', 'miso'} for key, _ in parts):
            tags.append('plant-based')
        items.append({**identity, 'slots': [identity['category']] if identity['category'] in ['breakfast', 'snack'] else ['lunch', 'dinner'],
            'servings': 2, 'prepMinutes': minutes, 'ingredients': ingredients, 'steps': steps,
            'notes': f'Forme library: forme-meals-v1/{rid}.\nOriginal Forme home recipe; makes 2 servings. Weigh ingredients in the stated preparation state. Prep time starts with any cooked ingredients ready. ' + note,
            'allergens': sorted(allergens), 'dietaryTags': tags})
    result = {'schemaVersion': 1, 'catalogVersion': 'forme-meals-v1', 'source': packed['source'],
        'packedSourceSha256': hashlib.sha256(packed_bytes).hexdigest(),
        'foodSafetySource': 'https://www.canada.ca/en/health-canada/services/general-food-safety-tips/safe-internal-cooking-temperatures.html',
        'scope': '100 original quantified home recipes. Nutrients are ingredient-derived estimates, not laboratory analysis. Ingredient presence tags do not certify allergen absence or cross-contact safety.',
        'ingredientSources': sources, 'items': items}
    (ROOT / 'catalog.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'Wrote {len(items)} recipes and {len(sources)} exact CNF ingredient snapshots.')


if __name__ == '__main__':
    build()
