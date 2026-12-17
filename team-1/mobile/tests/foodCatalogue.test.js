import { expect, test } from 'bun:test';
import { QUICK_FOODS, suggestCategory } from '../src/lib/foodCatalogue.ts';

test('recognizes the existing quick foods and normalized whole-name aliases', () => {
  for (const food of QUICK_FOODS) expect(suggestCategory(food.name)).toBe(food.category);
  expect(suggestCategory('  APPLES  ')).toBe('produce');
  expect(suggestCategory('ＧＲＥＥＫ ＹＯＧＵＲＴ')).toBe('dairy');
  expect(suggestCategory('Half & Half')).toBe('dairy');
  expect(suggestCategory('cottage cheese')).toBe('dairy');
  expect(suggestCategory('Ground beef')).toBe('meat');
  expect(suggestCategory('Mozzarella')).toBe('cheese');
});

test('unknown, ambiguous and compound foods are not forced into a keyword category', () => {
  for (const name of ['', 'Mystery snack', 'apple juice', 'apple pie', 'milk chocolate', 'peanut butter', 'eggplant', 'chicken-flavoured noodles', 'milk and apples']) {
    expect(suggestCategory(name)).toBe('other');
  }
});
