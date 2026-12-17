import { expect, test } from 'bun:test';
import { adaptStyle, HAND_FACE, PIXEL_FACE } from '../src/theme/adapt.ts';
import { THEMES, THEME_ORDER, isThemeId } from '../src/theme/themes.ts';
import { themeArtKey } from '../src/lib/themeArt.ts';

test('every theme fills every palette key', () => {
  const keys = Object.keys(THEMES.pixel.colors).sort();
  for (const id of THEME_ORDER) expect(Object.keys(THEMES[id].colors).sort()).toEqual(keys);
  expect(isThemeId('paperDark')).toBe(true);
  expect(isThemeId('neo')).toBe(false);
});

test('pixel styles pass through untouched', () => {
  const style = { fontFamily: PIXEL_FACE, fontSize: 9, borderWidth: 3, shadowOpacity: 1 };
  expect(adaptStyle(style, THEMES.pixel)).toBe(style);
});

test('paper redraws type, rules, square corners and drops shadows', () => {
  const label = adaptStyle({ fontFamily: PIXEL_FACE, fontSize: 8, letterSpacing: 2 }, THEMES.paper);
  expect(label.fontFamily).toBe('Inter_700Bold');
  expect(label.fontSize).toBe(11);
  const title = adaptStyle({ fontFamily: PIXEL_FACE, fontSize: 16, lineHeight: 22 }, THEMES.paper);
  expect(title.fontFamily).toBe('InstrumentSerif_400Regular');
  expect(title.lineHeight).toBeGreaterThanOrEqual(title.fontSize);
  const body = adaptStyle({ fontFamily: HAND_FACE, fontSize: 20, lineHeight: 20 }, THEMES.paper);
  expect(body.fontFamily).toBe('Inter_500Medium');
  expect(body.lineHeight).toBeGreaterThan(body.fontSize);
  const box = adaptStyle({ borderWidth: 3, borderRadius: 10, shadowOpacity: 1, shadowRadius: 0, elevation: 3 }, THEMES.paper);
  expect(box).toMatchObject({ borderWidth: 2, borderRadius: 0, shadowOpacity: 0, elevation: 0 });
  const circle = adaptStyle({ width: 50, height: 50, borderRadius: 25, borderWidth: 3 }, THEMES.paper);
  expect(circle.borderRadius).toBe(25);
});

test('play rounds bordered boxes and deepens hard shadows', () => {
  const box = adaptStyle({ borderWidth: 2, shadowRadius: 0, shadowOpacity: 1, shadowOffset: { width: 2, height: 2 } }, THEMES.play);
  expect(box.borderWidth).toBe(2.5);
  expect(box.borderRadius).toBe(14);
  expect(box.shadowOffset).toEqual({ width: 0, height: 4 });
});

test('foods map to the nearest Paper / Play drawing', () => {
  expect(themeArtKey('dairy', 'Half & half')).toBe('carton');
  expect(themeArtKey('dairy', 'Cottage cheese')).toBe('tub');
  expect(themeArtKey('beverage', 'Orange juice')).toBe('orange');
  expect(themeArtKey('leftovers', 'Leftover soup')).toBe('bowl');
  expect(themeArtKey('produce', 'Spinach')).toBe('spinach');
  expect(themeArtKey('produce', 'Carrots')).toBe('apple');
  expect(themeArtKey('meat', 'Chicken breast')).toBe('chicken');
  expect(themeArtKey('condiment', 'Ketchup')).toBe('jar');
  expect(themeArtKey('other', 'Mystery box')).toBe('jar');
});

test('every theme has a widget skin, and Pixel widgets keep their original colours', async () => {
  const { WIDGET_SKINS } = await import('../src/lib/widgetSkin.ts');
  const p = await import('../src/lib/widgetProps.ts');
  const w = await import('../src/lib/widgetData.ts');
  const keys = Object.keys(WIDGET_SKINS.pixel).sort();
  for (const id of THEME_ORDER) expect(Object.keys(WIDGET_SKINS[id]).sort()).toEqual(keys);
  expect(WIDGET_SKINS.pixel).toMatchObject({ ink: '#2B2B3A', frame: '#2B2B3A', hot: '#FF8D91', urgent: '#FFBD71', dishBg: '#F2CBD5' });

  const now = new Date(2026, 10, 16, 9);
  const items = [{ id: 'a', name: 'Spinach', category: 'produce', quantity: '1', addedDate: now.toISOString(), expiryDate: now.toISOString() }];
  const models = w.buildWidgetModels(items, now, { since: null });
  const images = { food: () => null, sproutAsleep: null, basket: null };
  const paper = p.buildWidgetProps(models, images, WIDGET_SKINS.paper);
  expect(paper.use.skin.id).toBe('paper');
  expect(paper.use.tint).toBe('#FFFFFF');
  expect(p.buildWidgetProps(models, images).use.skin.id).toBe('pixel');
});

test('widget and notification pictures come in each theme\'s art style', async () => {
  const { themeArtKey } = await import('../src/lib/themeArt.ts');
  expect(themeArtKey('produce', 'Spinach')).toBe('spinach');
  // The keys widgets copy are prefixed per theme so the files never collide (see lib/themeArtFiles.ts).
  expect(`paper-${themeArtKey('dairy', 'Milk')}`).toBe('paper-carton');
});
