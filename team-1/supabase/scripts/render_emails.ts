// Renders every FridgePal email with sample data into one folder, for design review and the pitch deck.
// Pictures load from <out-dir>/art, so draw them there too:
//   npx deno@2.9.6 run --allow-write supabase/scripts/render_emails.ts <out-dir>
//   python3 supabase/scripts/email-art/draw.py <out-dir>/art
import * as m from '../functions/_shared/messages.ts';

const out = Deno.args[0] ?? 'email-previews';
await Deno.mkdir(out, { recursive: true });
const today = '2026-11-18';
const soon = [
  { name: 'Spinach', best_by: '2026-11-18' },
  { name: 'Greek yogurt', best_by: '2026-11-19' },
  { name: 'Cherry tomatoes', best_by: '2026-11-20' },
  { name: 'Sourdough', best_by: '2026-11-21' },
];
const base: m.RecapData = { name: 'Maya', weekOf: 'Nov 15', today, saved: 6, tossed: 1, level: 4, xp: 120, streak: 9, soon, shareHref: '#' };

const emails: [string, string, m.Email][] = [
  ['0 · Signed in', 'Finish setup · +1 day', m.onboardingNudge1('Maya', '#')],
  ['0 · Signed in', 'Sneak peek · +4 days', m.onboardingNudge2('Maya', today, '#')],
  ['1 · Onboarded', 'Welcome · student', m.welcome('Maya', 'Student')],
  ['1 · Onboarded', 'Welcome · busy parent', m.welcome('Sam', 'Busy parent')],
  ['1 · Empty fridge', 'Scan · +2 days', m.activationScan('Maya', '#')],
  ['1 · Empty fridge', 'Start with three · +5 days', m.activationThree('Maya', '#')],
  ['2 · Stocked', 'First rescue · +2 days', m.activationFirstRescue('Maya', soon.slice(0, 3), today, '#')],
  ['3 · Started', 'Rescue #2 · +3 days', m.activationNext('Maya', 1, soon.slice(0, 2), today, '#')],
  ['3 · Started', 'Rescue #3 · +3 days', m.activationNext('Maya', 2, soon.slice(0, 2), today, '#')],
  ['3 · Started', 'Recipes · day 5–21', m.activationRecipe('Maya', '#')],
  ['4 · Activated', 'Recap · VIP', m.recap('vip', { ...base, milestone: 25, foundingHref: '#' }, '#')],
  ['4 · Activated', 'Recap · engaged', m.recap('engaged', { ...base, saved: 2, level: 2, xp: 40, streak: 3 }, '#')],
  ['4 · Activated', 'Recap · less engaged', m.recap('less', { ...base, saved: 0, streak: 0 }, '#')],
  ['Dormant', 'Day 7', m.reactivation7('Maya', soon.slice(0, 3), today, '2026-11-11', '#')],
  ['Dormant', 'Day 14', m.reactivation14('Maya', 5, '2026-11-04', '#')],
  ['Dormant', 'Day 30 · sunset', m.reactivation30('Maya', '2026-10-19', '#', '#')],
  ['Dormant', 'January check-in (opt-in)', m.checkin('Maya', '2027-01-05', '#')],
  ['Deleted', 'Account deleted · exit survey', m.accountDeleted(() => '#')],
];

const index: { stage: string; name: string; file: string; subject: string; preheader: string }[] = [];
for (const [i, [stage, name, e]] of emails.entries()) {
  const file = `${String(i + 1).padStart(2, '0')}-${e.key.replace(/[^a-z0-9]+/gi, '-')}.html`;
  await Deno.writeTextFile(`${out}/${file}`, e.html);
  index.push({ stage, name, file, subject: e.subject, preheader: e.preheader });
}
await Deno.writeTextFile(`${out}/index.json`, JSON.stringify(index, null, 2));
console.log(`${emails.length} emails → ${out}`);
