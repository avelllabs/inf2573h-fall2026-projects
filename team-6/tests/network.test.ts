/* The map: circles come from recorded links only, bridges are people linked into another circle,
   and rings are time since you were together. Nothing encodes closeness. */
import { describe, expect, it } from 'vitest';
import { demoWorkspace } from '../src/lib/seed';
import { communities, helpMatch, layout, VIEW } from '../src/lib/network';

const w = demoWorkspace('00000000-0000-4000-7000-000000000001', 'Alex');
const name = (id: string) => w.people.find((p) => p.id === id)!.name.split(' ')[0];

describe('Network map', () => {
  it('finds separate circles even when a chain of links runs through everyone', () => {
    const a = ['a', 'b', 'c', 'd', 'e', 'f'];
    const groups = communities(a, [
      ['a', 'b'],
      ['b', 'c'],
      ['a', 'c'],
      ['c', 'd'],
      ['d', 'e'],
      ['e', 'f'],
      ['d', 'f'],
    ]);
    expect(groups.length).toBe(2);
    expect(communities(['x', 'y'], [])).toEqual([['x'], ['y']]);
  });

  it('places everyone, inside the chart, in a circle from their own links', () => {
    const m = layout(w);
    expect(m.nodes.length).toBe(w.people.length);
    for (const n of m.nodes) {
      expect(n.x).toBeGreaterThan(0);
      expect(n.x).toBeLessThan(VIEW.w);
      expect(n.y).toBeGreaterThan(0);
      expect(n.y).toBeLessThan(VIEW.h);
    }
    expect(m.wedges.filter((x) => !x.solo).length).toBeGreaterThan(1);
    const fable = m.wedges.find((x) => x.name === 'Fable Studio');
    expect(fable?.members.map(name).sort()).toEqual(['Daniel', 'Jordan', 'Maya', 'Sam']);
  });

  it('marks a bridge only when a recorded link reaches another circle', () => {
    const m = layout(w);
    for (const n of m.nodes)
      for (const c of n.bridges) {
        const other = m.wedges.find((x) => x.id === c)!.members;
        expect(
          m.links.some(
            (l) =>
              (l.a === n.person.id && other.includes(l.b)) ||
              (l.b === n.person.id && other.includes(l.a)),
          ),
        ).toBe(true);
      }
  });

  it('draws only the rings someone is on', () => {
    const m = layout(w);
    const used = new Set(m.nodes.map((n) => n.ring));
    expect(m.rings.map((r) => r.ring).sort()).toEqual([...used].sort());
  });

  it('says why someone can help, from what you wrote', () => {
    const sam = w.people.find((p) => p.name === 'Sam Kim')!;
    expect(helpMatch(sam, 'portfolio')).toMatch(/^Can help with: /);
    expect(helpMatch(sam, 'q')).toBeNull();
  });
});

describe('Your direction', () => {
  it('counts someone in a field only from their role, company or tagged interests', async () => {
    const { fieldMatch } = await import('../src/lib/network');
    const jordan = w.people.find((p) => p.name === 'Jordan Lee')!;
    // Jordan is looking for designers; that doesn't make him one.
    expect(fieldMatch({ ...jordan, interests: [] }, 'Design')).toBeNull();
    expect(fieldMatch(jordan, 'Product')).not.toBeNull();
    expect(fieldMatch({ ...jordan, role: 'Product designer', interests: [] }, 'Design')).toMatch(
      /^Role: /,
    );
  });
});
