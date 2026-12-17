/*
 * Runs every eval input through one version of Grid and saves the full output (the trace).
 * Usage (from the version's app folder): tsx run.ts <before|after> <outfile>
 * AI_API_KEY is unset, so both versions use their built-in sample AI: deterministic, no network.
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { NOW, PREP, DEBRIEF, PRACTICE, HOME, profile } from './dataset';

const [, , version, out] = process.argv;
const app = process.cwd();
const imp = (p: string) => import(path.join(app, p));

async function main() {
  delete process.env.AI_API_KEY;
  const prov = await imp('src/lib/ai/provider.ts');
  const practice = await imp('src/lib/practice.ts');
  const traces: any[] = [];
  const t0 = () => performance.now();

  for (const c of PREP) {
    const s = t0();
    let output: any, error: string | null = null;
    try {
      output = await prov.generatePrepBrief(profile(c.user), c.person, c.goal, [], undefined, c.duration, '');
    } catch (e: any) { error = e.message; }
    traces.push({ pipeline: 'prep', id: c.id, version, input: { goal: c.goal, duration: c.duration, person: { name: c.person.name, role: c.person.role, company: c.person.company } }, output, error, ms: performance.now() - s });
  }
  for (const c of DEBRIEF) {
    const s = t0();
    let output: any, error: string | null = null;
    try {
      output = await prov.generateDebrief(profile(), c.person, null, c.notes);
    } catch (e: any) { error = e.message; }
    traces.push({ pipeline: 'debrief', id: c.id, version, input: { person: c.person.name, notes: c.notes }, output, error, ms: performance.now() - s });
  }
  for (const c of PRACTICE) {
    const s = t0();
    const sc = practice.scenarioById(c.scenario);
    const turns: any[] = [];
    c.you.forEach((text, i) => {
      turns.push({ role: 'you', text, at: new Date(NOW + i * 60e3).toISOString() });
      turns.push({ role: 'coach', text: 'Mm, tell me more.', at: new Date(NOW + i * 60e3 + 30e3).toISOString() });
    });
    let output: any, error: string | null = null;
    try {
      if (practice.observe) {
        const fb = practice.observe(sc, turns, null);
        // Same grounding guard the after version's API route applies before returning.
        fb.moments = (fb.moments || []).filter((m: any) => turns[m.turn]?.role === 'you' && practice.isQuoteFrom(turns[m.turn].text, m.quote));
        output = fb;
      } else output = practice.mockFeedback(sc, turns);
    } catch (e: any) { error = e.message; }
    traces.push({ pipeline: 'practice', id: c.id, version, input: { scenario: c.scenario, turns }, output, error, ms: performance.now() - s });
  }
  let rec: any, ins: any;
  try { rec = await imp('src/lib/recommend.ts'); } catch { ins = await imp('src/lib/insights.ts'); }
  for (const c of HOME) {
    const s = t0();
    const w = c.build();
    let output: any, error: string | null = null;
    try {
      const fp0 = w.people[0];
      const fc0 = w.chats.find((c: any) => c.status !== 'debriefed') || w.chats[0];
      // V3 also skips the prep step once the chat has happened (insight-carousel.tsx).
      const happened = version === 'v3' && !!fc0?.scheduled_at && new Date(fc0.scheduled_at).getTime() < NOW;
      const gettingStarted = !fp0 || !fc0 || (!w.chats.some((c: any) => !!c.prep_json) && !happened);
      if (rec && gettingStarted) {
        // Same onboarding gate as the after version's NextUp card (insight-carousel.tsx).
        const f = (n: string) => n.split(' ')[0];
        output = !fp0 ? [{ id: 'start-person', title: `Add your first person, ${f(w.profile.name)}`, why: 'One is enough to begin.' }]
          : !fc0 ? [{ id: 'start-chat', title: `Plan a chat with ${f(fp0.name)}`, why: 'Pick one thing you want to learn.', people: [fp0.name] }]
          : [{ id: 'start-prep', title: `Prepare for your chat with ${f(fp0.name)}`, why: 'Grid turns your goal and notes into an opener, questions and a clear ask.', people: [fp0.name] }];
        output = output.map((x: any) => ({ ...x, text: [x.title, x.why].join(' '), people: x.people || [] }));
      } else if (rec) {
        const r = rec.recommend(w, { now: NOW });
        output = r.shown.map((x: any) => ({ id: x.key, kind: x.kind, title: x.title, text: [x.title, x.body, x.why, x.whyNow].join(' '), why: x.why, people: x.people, more: (x.more || []).map((m: any) => m.text) }));
      } else {
        // Main's Home has no recommender. What it asks of the user is the blue carousel
        // (src/components/insight-carousel.tsx) plus the Upcoming and Open lists and the drifting
        // list (src/components/dashboard.tsx). Modelled here from those components' own logic.
        const circle = await imp('src/lib/circle.ts');
        const first = (n: string) => n.split(' ')[0];
        const items: any[] = [];
        const fp = w.people[0];
        const fc = w.chats.find((c: any) => c.status !== 'debriefed') || w.chats[0];
        const prepped = w.chats.some((c: any) => !!c.prep_json);
        if (!fp || !fc || !prepped) {
          if (!fp) items.push({ id: 'start-person', title: `Add your first connection, ${first(w.profile.name)}`, why: '' });
          else if (!fc) items.push({ id: 'start-chat', title: `Plan a chat with ${first(fp.name)}`, why: '', people: [fp.name] });
          else items.push({ id: 'start-prep', title: `Ask Grid to help you prep for ${first(fp.name)}`, why: '', people: [fp.name] });
        } else {
          const done = w.chats.filter((c: any) => c.status === 'debriefed');
          if (done.length) items.push({ id: 'rate', title: `${Math.round((done.filter((c: any) => c.follow_up_sent).length / done.length) * 100)}% of conversations followed up within a week`, why: '' });
          const ch = circle.weeklyChallenges(w.profile.prefs, NOW).find((c: any) => !circle.challengeDone(c.id, w, NOW));
          if (ch) items.push({ id: 'goal', title: ch.title, why: '' });
          const un = w.chats.find((c: any) => c.status === 'debriefed' && !c.reflection);
          const up = w.people.find((x: any) => x.id === un?.person_id);
          if (up) items.push({ id: 'reflect', title: `How did it go with ${first(up.name)}?`, why: '', people: [up.name] });
          const idea = circle.introIdeas(w, 1)[0];
          if (idea) items.push({ id: 'intro', title: `Introduce ${first(idea.a.name)} and ${first(idea.b.name)}`, why: '' });
          const dr = circle.reconnects(w, 3, NOW).find((r: any) => !ins.isDismissed(w, `drift:${r.person.id}`, NOW));
          if (dr) items.push({ id: `drift:${dr.person.id}`, title: `${first(dr.person.name)} has gone quiet`, why: '', people: [dr.person.name] });
        }
        output = items.map((x) => ({ ...x, text: x.title, people: x.people || [] }));
      }
    } catch (e: any) { error = e.message; }
    traces.push({ pipeline: 'home', id: c.id, version, input: { people: w.people.map((p: any) => p.name) }, output, error, ms: performance.now() - s });
  }
  writeFileSync(out, JSON.stringify(traces, null, 2));
  console.log(`${version}: ${traces.length} traces, ${traces.filter((t) => t.error).length} errors`);
}
main();
