import { expect, test } from 'bun:test';

const { SPONSORED_QUESTS, SPONSORED_KINDS, pickSponsored, sponsorFor, isSponsoredId, isMyStore, firstImpression } = await import('../src/lib/sponsored.ts');

const recipeCatalogue = (await import('../src/data/recipeCatalogue.json')).default;
const { SPONSOR_LOGOS, logoXml } = await import('../src/assets/sponsorLogos.ts');

const quest = (id) => SPONSORED_QUESTS.find((q) => q.id === id);
const match = (id, items = 2) => ({ quest: quest(id), items: Array.from({ length: items }, (_, i) => ({ id: `${id}-${i}` })), missing: [], atRiskCount: 0 });

test('sponsored recipes have their own ids, never a built-in recipe id', () => {
  const ids = SPONSORED_QUESTS.map((q) => q.id);
  expect(new Set(ids).size).toBe(ids.length);
  for (const id of ids) {
    expect(isSponsoredId(id)).toBe(true);
    expect(id.length).toBeLessThanOrEqual(60); // quest_completions.quest_id limit
  }
  for (const recipe of recipeCatalogue) expect(isSponsoredId(recipe.id)).toBe(false);
});

test('every sponsored recipe can be matched and features a product', () => {
  for (const q of SPONSORED_QUESTS) {
    expect(q.needs.length).toBeGreaterThanOrEqual(2);
    expect(q.steps.length).toBeGreaterThan(0);
    expect(q.sponsor.product.name.length).toBeGreaterThan(0);
    if (q.sponsor.kind === 'store') expect(q.sponsor.storeKeywords?.length).toBeGreaterThan(0);
    if (q.sponsor.kind === 'creator') expect(q.sponsor.creator).toBeDefined();
  }
  for (const kind of SPONSORED_KINDS) expect(SPONSORED_QUESTS.some((q) => q.sponsor.kind === kind)).toBe(true);
});

test('only grocery store cards show while creator recipes are switched off', () => {
  expect(SPONSORED_KINDS).toEqual(['store']);
  const matches = [match('sp-creator-fried-rice', 3), match('sp-tt-fried-rice', 3)];
  expect(pickSponsored(matches).map((p) => p.match.quest.id)).toEqual(['sp-tt-fried-rice']);
});

test('a recipe from one of your stores beats one that saves more food', () => {
  const matches = [match('sp-loblaws-grilled-cheese', 3), match('sp-nofrills-shakshuka', 2)];
  expect(pickSponsored(matches)[0].match.quest.id).toBe('sp-loblaws-grilled-cheese');
  const picked = pickSponsored(matches, ['No Frills', 'Metro']);
  expect(picked[0].match.quest.id).toBe('sp-nofrills-shakshuka');
  expect(picked[0].myStore).toBe(true);
});

test('store names match the way Maps lists them', () => {
  expect(isMyStore(sponsorFor('sp-nofrills-shakshuka'), ["Joe's No Frills"])).toBe(true);
  expect(isMyStore(sponsorFor('sp-tt-fried-rice'), ['T&T Supermarket Cityplace'])).toBe(true);
  expect(isMyStore(sponsorFor('sp-farmboy-banana-pancakes'), ['Farm Boy'])).toBe(true);
  expect(isMyStore(sponsorFor('sp-loblaws-grilled-cheese'), ['No Frills', 'Metro'])).toBe(false);
});

test('every logo a sponsor names exists and is plain SVG that SvgXml can draw', () => {
  for (const q of SPONSORED_QUESTS) {
    if (!q.sponsor.logo) continue;
    const logo = SPONSOR_LOGOS[q.sponsor.logo];
    expect(logo).toBeDefined();
    expect(logo.xml.startsWith('<svg')).toBe(true);
    expect(logo.xml).not.toContain('<style');
    expect(logo.xml).not.toContain('class=');
    expect(logo.ratio).toBeGreaterThan(1);
  }
});

test('dark themes draw only the near-black parts of a logo in white', () => {
  const light = logoXml('nofrills', false);
  const dark = logoXml('nofrills', true);
  expect(light).toContain('#211f20');
  expect(dark).not.toContain('#211f20');
  expect(dark).toContain('#e32e2b'); // the red stays red
  expect(dark).toContain('#015498'); // and the blue stays blue
  expect(logoXml('tt', true)).toBe(SPONSOR_LOGOS.tt.xml); // green lettering is left alone
});

test('nothing shows when no sponsored recipe matches the fridge', () => {
  expect(pickSponsored([])).toEqual([]);
  expect(pickSponsored([match('sp-creator-fried-rice')])).toEqual([]);
});

test('an impression counts once per card per session', () => {
  expect(firstImpression('sp-test-card')).toBe(true);
  expect(firstImpression('sp-test-card')).toBe(false);
});
