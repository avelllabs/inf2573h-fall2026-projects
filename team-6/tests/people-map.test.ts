/* The People Map draws only what GRID has a record of. */
import { describe, expect, it } from 'vitest';
import { demoWorkspace } from '../src/lib/seed';
import { cells, howColumn, links, openWith, whenColumn } from '../src/lib/people-map';

const ID = '00000000-0000-4000-7000-000000000001';
const now = Date.now();

describe('People Map: every encoding is a recorded fact', () => {
  it('lines come only from introductions, shared events and your own notes, each with evidence', () => {
    const w = demoWorkspace(ID, 'Alex');
    const all = links(w);
    expect(all.length).toBeGreaterThan(0);
    for (const l of all) {
      expect(['intro', 'event', 'through']).toContain(l.kind);
      expect(l.evidence.length).toBeGreaterThan(0);
    }
    // A three-person event links every pair at it.
    const breakfast = all.filter((l) => /breakfast/i.test(l.evidence));
    expect(breakfast.length).toBeGreaterThanOrEqual(2);
  });
  it('shared interests alone never create a line', () => {
    const w = demoWorkspace(ID, 'Alex');
    w.moments = [];
    w.people = w.people.map((p) => ({ ...p, met: '', interests: ['Design'] }));
    expect(links(w)).toEqual([]);
  });
  it('an intro idea that never happened is not a line', () => {
    const w = demoWorkspace(ID, 'Alex');
    w.people = w.people.map((p) => ({ ...p, met: '' }));
    w.moments = (w.moments || [])
      .filter((m) => m.kind === 'intro')
      .map((m) => ({ ...m, intro_status: 'idea' as const }));
    expect(links(w)).toEqual([]);
  });
  it('only an event says "both there"; other shared moments say they share a note', () => {
    const w = demoWorkspace(ID, 'Alex');
    for (const l of links(w).filter((x) => x.kind === 'event')) {
      if (l.label === 'Both there') expect(l.evidence).toMatch(/^Event /);
      else expect(l.label).toBe('In the same note');
    }
  });
  it('columns are time since you last talked, or how you met; nothing else', () => {
    const w = demoWorkspace(ID, 'Alex');
    for (const c of cells(w, 'when', now))
      expect(c.column).toBe(whenColumn(w, c.person.id, now).column);
    const all = links(w);
    for (const c of cells(w, 'how', now)) expect(c.column).toBe(howColumn(c.person.id, all));
  });
  it('the "open" dot counts real things: planned chats, thank-yous, promises', () => {
    const w = demoWorkspace(ID, 'Alex');
    for (const p of w.people)
      for (const o of openWith(w, p.id, now)) expect(o.href).toMatch(/^\/app\//);
  });
});
