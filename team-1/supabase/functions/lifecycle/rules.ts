// Which lifecycle email (if any) a person should get today. Pure: facts in, one email or null out.
//
// The activation ladder. Everyone is on exactly one step; each step has its own nudges, timed from
// when the person reached that step (not from sign-up), and they stop as soon as the person moves up.
//
//   0 signed_in   signed in, onboarding not finished    email +1 day, +4 days, then stop
//   1 setup       onboarded, empty fridge                push day 1 and 3 (phone) → email +2 days (scan), +5 days (three things)
//   2 stocked     food in the fridge, no rescue yet      food reminders (phone) → email +2 days (first rescue)
//   3 started     1–2 rescues                            email +3 days after the last one (rescue #2, #3); recipes from day 5
//   4 activated   3+ rescues                             the weekly recap takes over (tiered)
//   dormant       stocked or beyond, 7+ days idle        push day 3 (phone) → email 7, 14, 30, then stop
import { DAY, mayEmail, type LogRow } from '../_shared/comms.ts';
import {
  activationFirstRescue,
  activationNext,
  activationRecipe,
  activationScan,
  activationThree,
  checkin,
  type Email,
  type Food,
  onboardingNudge1,
  onboardingNudge2,
  reactivation14,
  reactivation30,
  reactivation7,
} from '../_shared/messages.ts';

export type Step = 'signed_in' | 'setup' | 'stocked' | 'started' | 'activated';
export const ACTIVATED_AT = 3; // rescues

export interface Person {
  id: string;
  name: string;
  createdAt: number;
  lastActive: number;
  onboardedAt: number | null;
  checkinAfter: string | null; // YYYY-MM-DD, set by "Check in with me in January"
}

export interface Facts {
  firstItemAt: number | null; // first food in their fridge (theirs or a housemate's)
  scanned: boolean;
  rescues: number;
  firstRescueAt: number | null;
  lastRescueAt: number | null;
  cooked: boolean;
  atRisk: Food[];
  overdue: number;
  log: LogRow[];
}

export interface Links {
  unsub: string; // stop reminder emails
  checkin: string; // "Check in with me in January"
}

export function stepOf(p: Person, f: Facts): Step {
  if (!p.onboardedAt) return 'signed_in';
  if (!f.firstItemAt) return 'setup';
  if (f.rescues === 0) return 'stocked';
  if (f.rescues < ACTIVATED_AT) return 'started';
  return 'activated';
}

export function choose(p: Person, f: Facts, links: Links, now: number): Email | null {
  const today = new Date(now).toISOString().slice(0, 10);
  const since = (t: number | null) => (t === null ? -1 : (now - t) / DAY);
  const idle = since(p.lastActive);
  const sent = (key: string) => f.log.some((r) => r.key === key);
  const ok = (e: Email) => (mayEmail(f.log, e.moment, e.key, now).ok ? e : null);
  const step = stepOf(p, f);

  // The one email they asked for.
  if (p.checkinAfter && p.checkinAfter <= today && !sent(`checkin:${p.checkinAfter}`)) {
    return ok(checkin(p.name, p.checkinAfter, links.unsub));
  }

  // 0: finish onboarding. Two tries, then leave them be.
  if (step === 'signed_in') {
    const age = since(p.createdAt);
    if (age >= 4 && sent('onb_1') && !sent('onb_2')) return ok(onboardingNudge2(p.name, today, links.unsub));
    if (age >= 1 && age < 14 && !sent('onb_1')) return ok(onboardingNudge1(p.name, links.unsub));
    return null;
  }

  // Dormant: anyone who got food into their fridge and then went quiet.
  if (idle >= 7 && step !== 'setup') {
    const lapse = new Date(p.lastActive).toISOString().slice(0, 10);
    if (idle >= 30 && sent(`re14:${lapse}`)) return sent(`re30:${lapse}`) ? null : ok(reactivation30(p.name, lapse, links.checkin, links.unsub));
    if (idle >= 14 && sent(`re7:${lapse}`)) return sent(`re14:${lapse}`) ? null : ok(reactivation14(p.name, f.overdue, lapse, links.unsub));
    return sent(`re7:${lapse}`) ? null : ok(reactivation7(p.name, f.atRisk, today, lapse, links.unsub));
  }

  // 1: onboarded, empty fridge. The phone nudges on day 1 and 3; email follows.
  if (step === 'setup') {
    const d = since(p.onboardedAt);
    if (d >= 5 && d < 21 && !sent('act_three')) return ok(activationThree(p.name, links.unsub));
    if (d >= 2 && d < 21 && !f.scanned && !sent('act_scan')) return ok(activationScan(p.name, links.unsub));
    return null;
  }

  // 2: food in, no rescue yet. Food reminders do the daily work; one email if it hasn't clicked.
  if (step === 'stocked') {
    const d = since(f.firstItemAt);
    if (d >= 2 && d < 21 && !sent('act_first_rescue')) return ok(activationFirstRescue(p.name, f.atRisk, today, links.unsub));
    return null;
  }

  // 3: one or two rescues. The second action is the one that matters most.
  if (step === 'started') {
    const key = `act_next_${f.rescues}`;
    if (since(f.lastRescueAt) >= 3 && since(f.firstRescueAt) < 30 && !sent(key)) {
      return ok(activationNext(p.name, f.rescues, f.atRisk, today, links.unsub));
    }
  }

  // Recipes: rescuing, but hasn't cooked one yet.
  if (f.rescues > 0 && !f.cooked && since(f.firstRescueAt) >= 5 && since(f.firstRescueAt) <= 21 && !sent('act_recipe')) {
    return ok(activationRecipe(p.name, links.unsub));
  }
  return null;
}
