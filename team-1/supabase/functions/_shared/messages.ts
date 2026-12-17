// Every FridgePal email, written once. Each builder is pure (data in, email out), so the same code feeds
// the edge functions, the preview gallery (scripts/render_emails.ts) and the tests.
//
// Voice: Sprout talks. Short, warm, a little silly, always specific. Every email opens with a picture,
// has one clear next step, never shows money, and never shames (no zero-stat boxes for quiet weeks).
import { button, choices, clipping, esc, forecast, items, para, paperEmail, plain, progress, section, sprout, stats, steps } from './paper.ts';

export const SENDER_FOOTER = 'FridgePal &middot; a University of Toronto INF2573H class project &middot; Toronto, ON, Canada';
const SENDER_TEXT = 'FridgePal · a University of Toronto INF2573H class project · Toronto, ON, Canada';
export const SITE = 'https://fridge-pal.com';

// Opens the app and tells it which email the tap came from (the app records "comms_opened").
export const appLink = (key: string, path = '') =>
  `fridgepal://${path}${path.includes('?') ? '&' : '?'}src=email&m=${encodeURIComponent(key)}`;

export type Tier = 'vip' | 'engaged' | 'less';
export type Moment =
  | 'transactional'
  | 'onboarding'
  | 'activation'
  | 'recipe'
  | 'recap'
  | 'reactivation'
  | 'checkin'
  | 'household';

export interface Email {
  key: string; // never sent twice to the same person
  moment: Moment;
  subject: string;
  preheader: string;
  html: string;
  text: string;
}

export interface Food {
  name: string;
  best_by: string; // YYYY-MM-DD
}

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

const dayDiff = (bestBy: string, today: string) =>
  Math.round((Date.parse(`${bestBy}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86400000);

// "today", "tomorrow", "in 3 days", "2 days ago"
export function whenLabel(bestBy: string, today: string): string {
  const d = dayDiff(bestBy, today);
  if (d === 0) return 'today';
  if (d === 1) return 'tomorrow';
  if (d > 1) return `in ${d} days`;
  return d === -1 ? 'yesterday' : `${-d} days ago`;
}

const foodRows = (list: Food[], today: string) =>
  list.map((f) => ({ name: f.name, when: whenLabel(f.best_by, today), urgent: f.best_by <= today }));

// Today, tomorrow and the day after, for the recap's fridge forecast.
function forecastDays(list: Food[], today: string) {
  const weekday = (offset: number) =>
    new Date(Date.parse(`${today}T12:00:00Z`) + offset * 86400000).toLocaleDateString('en-CA', { weekday: 'long', timeZone: 'UTC' });
  return [0, 1, 2].map((i) => ({
    label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : weekday(2),
    foods: list.filter((f) => Math.max(0, dayDiff(f.best_by, today)) === i).map((f) => f.name),
  }));
}

const footer = (reason: string, unsub?: { href: string; label: string }) =>
  `${SENDER_FOOTER}<br>${reason}${unsub ? ` <a href="${unsub.href}" style="color:#8A8A8A;">${unsub.label}</a>.` : ''}`;

const footerText = (reason: string, unsub?: { href: string; label: string }) =>
  `${SENDER_TEXT}\n${reason}${unsub ? `\n${unsub.label}: ${unsub.href}` : ''}`;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// The website's sign-up form (waitlist function) still asks people to confirm their address.
export function waitlistConfirm(link: string): Email {
  const pre = 'One tap and you’re on the list.';
  return {
    key: 'wl_confirm',
    moment: 'transactional',
    subject: 'Confirm your email for FridgePal',
    preheader: pre,
    html: paperEmail({
      preheader: pre,
      hero: 'wave',
      kicker: 'One quick tap',
      headline: 'Is this <em>you</em>?',
      blocks: [sprout('Hi! I’m Sprout. Tap below so I know this email is really yours.'), button('Confirm my email', link), para('Didn’t sign up? Ignore this and you won’t hear from us again.', 22)],
      footer: SENDER_FOOTER,
    }),
    text: plain(['Confirm your email for FridgePal:', link, 'Didn’t sign up? Ignore this email.', SENDER_TEXT]),
  };
}

// =====================================================================================
// THE ACTIVATION LADDER: signed in → onboarded → stocked → first rescue → three rescues (activated)
// Each step has its own nudges, timed from when the person reached that step.
// =====================================================================================

// Step 0 → 1: signed in, didn't finish the six onboarding questions.
export function onboardingNudge1(name: string, unsub: string): Email {
  const key = 'onb_1';
  const u = { href: unsub, label: 'Stop reminder emails' };
  const pre = 'Six quick taps and your fridge is ready.';
  return {
    key,
    moment: 'onboarding',
    subject: 'Your fridge is 2 minutes from ready',
    preheader: pre,
    html: paperEmail({
      preheader: pre,
      hero: 'wave',
      kicker: 'Almost there',
      headline: 'Two minutes from <em>ready</em>.',
      deck: 'Six quick taps, then I can start looking after your food.',
      blocks: [
        sprout(`Hi ${esc(name)}! You signed in but we didn’t finish setting up. Tell me a little about your week and pick your look. I’ll do the rest.`),
        progress(1, 3, 'Signed in. Two steps to go.'),
        button('Finish setting up', appLink(key, 'onboarding')),
      ],
      footer: footer('You’re getting this because you signed in to FridgePal.', u),
    }),
    text: plain([`Hi ${name}, you’re two minutes from a ready fridge. Open FridgePal to finish setting up.`, footerText('', u)]),
  };
}

export function onboardingNudge2(name: string, today: string, unsub: string): Email {
  const key = 'onb_2';
  const u = { href: unsub, label: 'Stop reminder emails' };
  const pre = 'A peek at what FridgePal does in a normal week.';
  const sample = [
    { name: 'Spinach', best_by: today },
    { name: 'Greek yogurt', best_by: addDays(today, 1) },
    { name: 'Cherry tomatoes', best_by: addDays(today, 2) },
  ];
  return {
    key,
    moment: 'onboarding',
    subject: 'Here’s what your fridge could look like',
    preheader: pre,
    html: paperEmail({
      preheader: pre,
      hero: 'peek',
      kicker: 'A sneak peek',
      headline: 'This could be <em>your</em> fridge.',
      deck: 'Every morning, the things to use first. No guessing.',
      blocks: [
        section('An example fridge forecast', 26),
        forecast(forecastDays(sample, today), 14),
        sprout(`That’s what I do, ${esc(name)}. Finish setting up and snap one receipt, and yours looks like this tomorrow.`, 24),
        button('Finish setting up', appLink(key, 'onboarding')),
        para('This is the last setup reminder we’ll send.', 20),
      ],
      footer: footer('You’re getting this because you signed in to FridgePal.', u),
    }),
    text: plain([`Hi ${name}, finish setting up FridgePal and it will tell you what to use first, every day. This is the last setup reminder.`, footerText('', u)]),
  };
}

const PERSONA: Record<string, { deck: string; tip: string }> = {
  Student: {
    deck: 'Small fridge, tight budget, busy week. Let’s keep it simple.',
    tip: 'Sharing a fridge? Invite your housemates from home so everyone sees what’s due. Fewer mystery containers!',
  },
  'Busy parent': {
    deck: 'A full fridge and a full schedule. I’ll tell you what to use first.',
    tip: 'Try the Recipes tab. One dinner can rescue four or five things at once, and I get very excited about that.',
  },
};

export function welcome(name: string, persona?: string): Email {
  const p = PERSONA[persona ?? ''] ?? {
    deck: 'I’ll tell you what to use first, before it goes off.',
    tip: 'Anything that needs you in a day or two wobbles on the shelf. Use it, tap Used it!, and watch me grow.',
  };
  const key = 'welcome';
  const pre = 'Sprout moved into your fridge. Here’s how to start.';
  return {
    key,
    moment: 'transactional',
    subject: 'Welcome to FridgePal 🌱',
    preheader: pre,
    html: paperEmail({
      preheader: pre,
      hero: 'hello',
      kicker: 'Welcome',
      headline: `Hi ${esc(name)}! I <em>moved in</em>.`,
      deck: p.deck,
      blocks: [
        sprout(esc(p.tip)),
        steps([
          { title: 'Snap your next receipt', body: 'Everything lands on a shelf with a fresh-by date.' },
          { title: 'Check what’s due', body: 'The things that need you soonest sit at the top.' },
          { title: 'Tap Used it!', body: 'Each one is a rescue, and I grow a little.' },
        ]),
        button('Open my fridge', appLink(key)),
        para('Every Sunday I’ll send you a short recap of your week.', 22),
      ],
      footer: footer('You’re getting this because you created a FridgePal account.'),
    }),
    text: plain([
      `Hi ${name}! Sprout moved in.`,
      p.deck,
      '1. Snap your next receipt.\n2. Check what’s due.\n3. Tap Used it! Each one is a rescue.',
      p.tip,
      SENDER_TEXT,
    ]),
  };
}

export function activationScan(name: string, unsub: string): Email {
  const key = 'act_scan';
  const u = { href: unsub, label: 'Stop reminder emails' };
  const pre = 'Snap your receipt and FridgePal does the typing.';
  return {
    key,
    moment: 'activation',
    subject: 'Your fridge, in one photo 📸',
    preheader: pre,
    html: paperEmail({
      preheader: pre,
      hero: 'scan',
      kicker: 'Getting started',
      headline: 'Skip the <em>typing</em>.',
      deck: 'One photo of your receipt fills the whole fridge.',
      blocks: [
        sprout(`Hi ${esc(name)}! Next time you shop, tap <b>Scan groceries</b>. I’ll read every item and guess when it goes off.`),
        para('No receipt? Snap the groceries themselves, or add food in two taps with <b>+</b>.', 18),
        button('Scan groceries', appLink(key, 'scan')),
      ],
      footer: footer('You’re getting this because you have a FridgePal account.', u),
    }),
    text: plain([`Hi ${name}, next time you shop, tap Scan groceries and snap your receipt. FridgePal fills your fridge.`, footerText('', u)]),
  };
}

// Step 1 → 2, second try: still an empty fridge. Lower the bar to three things, no receipt needed.
export function activationThree(name: string, unsub: string): Email {
  const key = 'act_three';
  const u = { href: unsub, label: 'Stop reminder emails' };
  const pre = 'No receipt needed. Add the three things you’ll eat first.';
  return {
    key,
    moment: 'activation',
    subject: 'Start with just three things',
    preheader: pre,
    html: paperEmail({
      preheader: pre,
      hero: 'hello',
      kicker: 'Getting started',
      headline: 'Start with just <em>three</em>.',
      deck: 'No receipt, no big shop. Just what you’ll eat first.',
      blocks: [
        sprout(`Hi ${esc(name)}! An empty fridge is a lonely fridge. Tap <b>+</b> and add the three things you’re most likely to forget. The milk. The spinach. That half lemon.`),
        progress(0, 3, 'Three things to start.'),
        button('Add three things', appLink(key, 'add')),
      ],
      footer: footer('You’re getting this because you have a FridgePal account.', u),
    }),
    text: plain([`Hi ${name}, start with three things: tap + and add what you’re most likely to forget.`, footerText('', u)]),
  };
}

export function activationFirstRescue(name: string, atRisk: Food[], today: string, unsub: string): Email {
  const key = 'act_first_rescue';
  const u = { href: unsub, label: 'Stop reminder emails' };
  const first = atRisk[0]?.name;
  const pre = 'Use one thing before it goes off and Sprout starts growing.';
  return {
    key,
    moment: 'activation',
    subject: first ? `Your first rescue: ${first}` : 'Your first rescue is waiting',
    preheader: pre,
    html: paperEmail({
      preheader: pre,
      hero: 'rescue',
      kicker: 'Getting started',
      headline: first ? `Your first rescue: <em>${esc(first)}</em>` : 'Your first <em>rescue</em> awaits',
      blocks: [
        sprout(`Hi ${esc(name)}! Eat something before it goes off, then tap <b>Used it!</b> That’s your first rescue, and my first leaf.`),
        ...(atRisk.length ? [section('Good candidates', 26), items(foodRows(atRisk, today))] : []),
        button('Rescue something', appLink(key)),
      ],
      footer: footer('You’re getting this because you have a FridgePal account.', u),
    }),
    text: plain([
      `Hi ${name}, use something before it goes off and tap Used it! That’s your first rescue.`,
      atRisk.length > 0 && `Good candidates: ${atRisk.map((f) => f.name).join(', ')}`,
      footerText('', u),
    ]),
  };
}

// Step 3 → 4: one or two rescues so far. Three in the first weeks is when the habit sticks.
export function activationNext(name: string, rescues: number, atRisk: Food[], today: string, unsub: string): Email {
  const key = `act_next_${rescues}`;
  const u = { href: unsub, label: 'Stop reminder emails' };
  const next = rescues + 1;
  const ordinal = next === 2 ? 'second' : 'third';
  const pre = next === 3 ? 'One more and Sprout grows a whole new leaf.' : 'Your first one went great. Let’s do it again.';
  return {
    key,
    moment: 'activation',
    subject: atRisk[0] ? `Rescue #${next}: ${atRisk[0].name}?` : `Ready for rescue #${next}?`,
    preheader: pre,
    html: paperEmail({
      preheader: pre,
      hero: next === 3 ? 'cheer' : 'rescue',
      kicker: `Rescue #${next}`,
      headline: `Ready for your <em>${ordinal}</em> rescue?`,
      blocks: [
        progress(rescues, 3, next === 3 ? 'One to go!' : 'Nice start!'),
        sprout(
          next === 3
            ? `Two down, ${esc(name)}! One more and I grow a whole new leaf. Three is where it starts to feel like a habit.`
            : `Your first rescue was great, ${esc(name)}. The second one is where it starts to feel easy.`,
          22,
          next === 3 ? 'butter' : 'mint'
        ),
        ...(atRisk.length ? [section('Good candidates', 26), items(foodRows(atRisk, today))] : []),
        button('Open my fridge', appLink(key)),
      ],
      footer: footer('You’re getting this because you have a FridgePal account.', u),
    }),
    text: plain([
      `Hi ${name}, ready for rescue #${next}? ${rescues} of 3 done.`,
      atRisk.length > 0 && `Good candidates: ${atRisk.map((f) => f.name).join(', ')}`,
      footerText('', u),
    ]),
  };
}

export function activationRecipe(name: string, unsub: string): Email {
  const key = 'act_recipe';
  const u = { href: unsub, label: 'Stop reminder emails' };
  const pre = 'Recipes built from the food that’s about to go off.';
  return {
    key,
    moment: 'recipe',
    subject: 'Dinner from what’s due 🍳',
    preheader: pre,
    html: paperEmail({
      preheader: pre,
      hero: 'chef',
      kicker: 'Level up',
      headline: 'Dinner from what’s <em>due</em>.',
      deck: 'One recipe can rescue four or five things at once.',
      blocks: [
        sprout(`Nice rescues, ${esc(name)}! The <b>Recipes</b> tab turns what’s about to go off into dinner. Finish one for bonus XP. I brought my hat.`),
        button('See my recipes', appLink(key, '?tab=recipes')),
      ],
      footer: footer('You’re getting this because you have a FridgePal account.', u),
    }),
    text: plain([`Hi ${name}, the Recipes tab builds meals from what’s about to go off. One recipe can rescue several things at once.`, footerText('', u)]),
  };
}

// =====================================================================================
// ENGAGEMENT: the weekly recap, one template with three tiers
// =====================================================================================

export interface RecapData {
  name: string;
  weekOf: string; // "Nov 16"
  today: string; // YYYY-MM-DD
  saved: number; // rescues this week
  tossed: number;
  level: number;
  xp: number; // XP earned this week
  streak: number;
  soon: Food[]; // due in the next 3 days, soonest first
  milestone?: number; // total rescues crossed a round number this week
  foundingHref?: string; // VIP only, shown once: join the Founding Fridges
  shareHref: string; // referral link
}

export function tierFor(rescues14d: number): Tier {
  if (rescues14d >= 5) return 'vip';
  if (rescues14d >= 1) return 'engaged';
  return 'less';
}

export function recap(tier: Tier, d: RecapData, unsub: string): Email {
  const key = `recap:${d.today}`;
  const u = { href: unsub, label: 'Unsubscribe from recaps' };
  const issue = `Week of ${d.weekOf}`;
  const ft = footer('You’re getting the weekly recap for your FridgePal account.', u);
  const ftText = footerText('You’re getting the weekly recap for your FridgePal account.', u);
  const soonText = d.soon.length ? `Up next: ${d.soon.map((f) => `${f.name} (${whenLabel(f.best_by, d.today)})`).join(', ')}` : '';
  const milestone = d.milestone
    ? sprout(`We passed <b>${d.milestone} rescues</b> this week! That’s ${d.milestone} things that didn’t end up in the bin. I’m doing a little dance.`, 22, 'butter')
    : '';

  if (tier === 'less') {
    const one = d.soon[0];
    const pre = one ? `It’s due ${whenLabel(one.best_by, d.today)}.` : 'Snap your next shop and I’ll keep an eye on it.';
    return {
      key,
      moment: 'recap',
      subject: one ? `Just one thing this week: ${one.name}` : 'A quiet week in the fridge',
      preheader: pre,
      html: paperEmail({
        preheader: pre,
        hero: 'peek',
        kicker: 'Your week',
        issue,
        headline: one ? `Just one thing: <em>${esc(one.name)}</em>` : 'A quiet week in the <em>fridge</em>.',
        blocks: [
          sprout(
            one
              ? `Psst, ${esc(d.name)}. Your ${esc(one.name.toLowerCase())} is due ${whenLabel(one.best_by, d.today)}. Eat it, tap <b>Used it!</b>, and that’s a rescue. Just one!`
              : `Hi ${esc(d.name)}! Snap your next grocery receipt and I’ll keep an eye on everything for you.`
          ),
          ...(one ? [items(foodRows([one], d.today), 18)] : []),
          button(one ? 'Open my fridge' : 'Scan groceries', appLink(key, one ? '' : 'scan')),
        ],
        footer: ft,
      }),
      text: plain([
        one ? `Just one thing this week: ${one.name}, due ${whenLabel(one.best_by, d.today)}.` : 'A quiet week. Snap your next shop and Sprout will keep an eye on it.',
        ftText,
      ]),
    };
  }

  const statRow = stats([
    { value: String(d.saved), label: d.saved === 1 ? 'Rescue' : 'Rescues', tone: 'mint' },
    { value: `Lv ${d.level}`, label: `+${d.xp} XP`, tone: 'butter' },
    { value: String(d.streak), label: 'Streak', tone: 'blush' },
  ]);
  const fridgeForecast = d.soon.length ? [section('Fridge forecast'), forecast(forecastDays(d.soon, d.today), 14)] : [];

  if (tier === 'engaged') {
    const top = d.soon.slice(0, 3);
    const pre = top.length ? `Use these first: ${top.map((f) => f.name).join(', ')}` : 'Nothing is about to go off. Nice!';
    return {
      key,
      moment: 'recap',
      subject: d.saved ? `You saved ${plural(d.saved, 'thing')} this week 🌱` : 'Your fridge this week',
      preheader: pre,
      html: paperEmail({
        preheader: pre,
        hero: 'rescue',
        kicker: 'Your week',
        issue,
        headline: d.saved ? `You saved <em>${plural(d.saved, 'thing')}</em>!` : 'Your fridge <em>this week</em>.',
        blocks: [
          statRow,
          milestone,
          ...fridgeForecast,
          sprout('Got three of these? The Recipes tab can turn them into one dinner.', 24),
          button('See my recipes', appLink(key, '?tab=recipes')),
        ],
        footer: ft,
      }),
      text: plain([`You saved ${plural(d.saved, 'thing')} this week. Sprout is level ${d.level}.`, soonText, ftText]),
    };
  }

  // VIP
  const pre = `Sprout is level ${d.level}${d.streak ? ` on a ${d.streak}-day streak` : ''}.`;
  return {
    key,
    moment: 'recap',
    subject: `${plural(d.saved, 'rescue')}. What a week! 🎉`,
    preheader: pre,
    html: paperEmail({
      preheader: pre,
      hero: d.milestone ? 'party' : 'cheer',
      kicker: 'Your week',
      issue,
      headline: `${plural(d.saved, 'rescue')}. <em>What a week!</em>`,
      deck: 'You’re one of the busiest fridges on FridgePal.',
      blocks: [
        statRow,
        milestone,
        ...fridgeForecast,
        ...(d.foundingHref
          ? [
              section('You’re invited'),
              sprout('Want to try new things before anyone else? Join the <b>Founding Fridges</b>. No extra emails, just early access and my eternal gratitude.', 16, 'sky'),
              choices([{ label: '✿ Count me in', href: d.foundingHref, filled: true }], 14),
            ]
          : []),
        clipping({
          kicker: 'Forward your week',
          headline: `${plural(d.saved, 'thing')} saved from the bin this week.`,
          body: 'FridgePal tells you what to use before it goes off. Free, and it starts with one photo.',
          cta: 'Start a FridgePal',
          href: d.shareHref,
        }),
      ],
      footer: ft,
    }),
    text: plain([
      `${plural(d.saved, 'rescue')} this week. Sprout is level ${d.level}${d.streak ? `, ${d.streak}-day streak` : ''}.`,
      soonText,
      d.foundingHref && `Join the Founding Fridges: ${d.foundingHref}`,
      `Share FridgePal: ${d.shareHref}`,
      ftText,
    ]),
  };
}

// =====================================================================================
// REACTIVATION: push goes first (day 3, on the phone); email follows at 7, 14 and 30 days
// =====================================================================================

export function reactivation7(name: string, atRisk: Food[], today: string, lapse: string, unsub: string): Email {
  const key = `re7:${lapse}`;
  const u = { href: unsub, label: 'Stop reminder emails' };
  const pre = 'A quick check-in from your fridge.';
  return {
    key,
    moment: 'reactivation',
    subject: atRisk.length ? `${plural(atRisk.length, 'thing')} in your fridge miss you` : 'Sprout misses you 🌱',
    preheader: pre,
    html: paperEmail({
      preheader: pre,
      hero: 'sleepy',
      kicker: 'It’s been a week',
      headline: atRisk.length ? `${plural(atRisk.length, 'thing')} need <em>you</em>.` : 'Sprout <em>misses</em> you.',
      blocks: [
        sprout(
          atRisk.length
            ? `Hi ${esc(name)}! I dozed off guarding the fridge. These are about to go off:`
            : `Hi ${esc(name)}! I dozed off guarding the fridge. Bought groceries lately? One photo and we’re back.`
        ),
        ...(atRisk.length ? [items(foodRows(atRisk, today), 16)] : []),
        button('Open my fridge', appLink(key)),
      ],
      footer: footer('You’re getting this because you have a FridgePal account.', u),
    }),
    text: plain([
      `Hi ${name}, it’s been a week.`,
      atRisk.length ? `About to go off: ${atRisk.map((f) => f.name).join(', ')}` : 'Scan your latest receipt to restock.',
      footerText('', u),
    ]),
  };
}

export function reactivation14(name: string, overdue: number, lapse: string, unsub: string): Email {
  const key = `re14:${lapse}`;
  const u = { href: unsub, label: 'Stop reminder emails' };
  const pre = 'Clear out the old stuff in a minute, then snap your next shop.';
  return {
    key,
    moment: 'reactivation',
    subject: 'A fresh start for your fridge',
    preheader: pre,
    html: paperEmail({
      preheader: pre,
      hero: 'wilt',
      kicker: 'Two weeks',
      headline: 'Start <em>fresh</em> in a minute.',
      blocks: [
        sprout(
          overdue
            ? `I’m a bit droopy, ${esc(name)}. About ${plural(overdue, 'thing')} in here ${overdue === 1 ? 'is' : 'are'} probably past ${overdue === 1 ? 'its' : 'their'} date. Let’s tidy up?`
            : `I’m a bit droopy, ${esc(name)}. Fridges change fast, so your list might be out of date. Let’s tidy up?`,
          22,
          'blush'
        ),
        steps([
          { title: 'Clear what’s gone', body: 'Swipe through: used, tossed, or still there. Tossing costs no XP.' },
          { title: 'Snap your next shop', body: 'One photo and the fridge is current again.' },
        ]),
        button('Tidy my fridge', appLink(key, 'fridge-check')),
      ],
      footer: footer('You’re getting this because you have a FridgePal account.', u),
    }),
    text: plain([`Hi ${name}, fridges change fast. Mark old items used or tossed, then scan your next receipt.`, footerText('', u)]),
  };
}

export function reactivation30(name: string, lapse: string, checkinHref: string, unsub: string): Email {
  const key = `re30:${lapse}`;
  const u = { href: unsub, label: 'Stop reminder emails' };
  const pre = 'This is the last reminder we’ll send.';
  return {
    key,
    moment: 'reactivation',
    subject: 'Should Sprout keep writing?',
    preheader: pre,
    html: paperEmail({
      preheader: pre,
      hero: 'bye',
      kicker: 'A last note',
      headline: 'I’ll stop <em>here</em>.',
      deck: 'It’s been a month, so this is my last reminder.',
      blocks: [
        sprout(`No hard feelings, ${esc(name)}! If you open FridgePal again, I’ll pick up right where we left off. Your streak freezes are still here.`),
        button('Open my fridge', appLink(key)),
        section('Or, pick one', 30),
        choices([
          { label: '📅 Check in with me in January', href: checkinHref, filled: true },
          { label: 'Stop for good', href: unsub },
        ]),
      ],
      footer: footer('You’re getting this because you have a FridgePal account.', u),
    }),
    text: plain([
      `Hi ${name}, it’s been a month. This is the last reminder we’ll send.`,
      `Want one nudge in January instead? ${checkinHref}`,
      footerText('', u),
    ]),
  };
}

// Only for people who tapped "Check in with me in January" in the last re-activation email.
export function checkin(name: string, due: string, unsub: string): Email {
  const key = `checkin:${due}`;
  const u = { href: unsub, label: 'Stop reminder emails' };
  const pre = 'You asked me to check in. Here’s a two-minute restart.';
  return {
    key,
    moment: 'checkin',
    subject: 'New year, fresh fridge 🎉',
    preheader: pre,
    html: paperEmail({
      preheader: pre,
      hero: 'party',
      kicker: 'You asked me to check in',
      headline: 'New year, <em>fresh fridge</em>.',
      blocks: [
        sprout(`Happy new year, ${esc(name)}! Here’s the nudge you asked for. Two minutes and we’re back.`, 22, 'butter'),
        steps([
          { title: 'Clear the old list', body: 'Mark what’s gone as used or tossed. No XP lost.' },
          { title: 'Snap your next shop', body: 'One photo fills the fridge again.' },
          { title: 'Rescue one thing this week', body: 'That’s all it takes to get me growing.' },
        ]),
        button('Start fresh', appLink(key, 'fridge-check')),
        para('This was the one email you asked for. I won’t follow up.', 22),
      ],
      footer: footer('You asked FridgePal to check in once in January.', u),
    }),
    text: plain([`Hi ${name}, here’s the January check-in you asked for. Clear the old list, scan your next shop, rescue one thing this week.`, footerText('', u)]),
  };
}

// =====================================================================================
// CHURN: the deletion receipt, the last email an address ever gets
// =====================================================================================

export const EXIT_REASONS = [
  { id: 'effort', label: 'Too much effort to log food' },
  { id: 'dates', label: 'Dates weren’t right' },
  { id: 'noise', label: 'Too many notifications' },
  { id: 'value', label: 'Didn’t save me food' },
  { id: 'other', label: 'Something else' },
] as const;

export function accountDeleted(surveyHref: (reason: string) => string): Email {
  const pre = 'Your fridge, history and Sprout have been removed.';
  return {
    key: 'deleted',
    moment: 'transactional',
    subject: 'Your FridgePal account has been deleted',
    preheader: pre,
    html: paperEmail({
      preheader: pre,
      hero: 'bye',
      kicker: 'Account deleted',
      quiet: true,
      headline: 'Goodbye for <em>now</em>.',
      deck: 'Your fridge, history and Sprout have been permanently deleted.',
      blocks: [
        para('This is the last email you’ll get from us. Thanks for giving FridgePal a try.'),
        section('One question, if you have a second'),
        para('Why did you leave? Tap one. It’s anonymous, and it’s the only thing we’ll ask.', 12),
        choices(EXIT_REASONS.map((r) => ({ label: r.label, href: surveyHref(r.id) }))),
        para('Want to start again one day? Sign up with this email any time.', 16),
      ],
      footer: SENDER_FOOTER,
    }),
    text: plain([
      'Your FridgePal account has been permanently deleted. This is the last email you’ll get from us.',
      `Why did you leave? (anonymous)\n${EXIT_REASONS.map((r) => `${r.label}: ${surveyHref(r.id)}`).join('\n')}`,
      SENDER_TEXT,
    ]),
  };
}
