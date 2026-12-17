import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';
/*
 * The type scale's sizes (theme.css --text-*). tailwind-merge has to know them as font sizes, or
 * it reads "text-ui" as a colour and drops it next to "text-muted".
 */
export const TYPE_SCALE = [
  'caption',
  'small',
  'ui',
  'body',
  'title',
  'section',
  'page',
  'page-lg',
  'display',
  'hero',
] as const;
const twMerge = extendTailwindMerge({ extend: { theme: { text: [...TYPE_SCALE] } } });
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
export const DAY = 86400000;
export const EASE_OUT = [0.16, 1, 0.3, 1] as const;
export const firstName = (n: string) => n.trim().split(/\s+/)[0] || '';
export const initials = (n: string) =>
  n
    .trim()
    .split(/\s+/)
    .map((w) => w[0] || '')
    .slice(0, 2)
    .join('')
    .toUpperCase();

// Common given names, used to split a local part like "leslielee644" into "Leslie".
const GIVEN_NAMES =
  'aaron abigail adam adrian aisha alan albert alex alexander alexandra alexis alice alicia alison allison amanda amber amelia amy ana andrea andrew andy angela anita ann anna anne annie anthony antonio april arjun arthur ashley aubrey audrey austin ava avery barbara ben benjamin beth betty bill billy blake bob bobby bonnie brad bradley brandon brenda brett brian brittany brooke bruce bryan caitlin caleb cameron camila carl carla carlos carmen carol caroline carolyn carrie casey catherine cathy chad charles charlie charlotte chelsea cheryl chloe chris christian christina christine christopher christy cindy claire clara clark claudia cody colin connor corey courtney craig crystal curtis cynthia daisy dan dana daniel danielle danny darren dave david dawn dean deborah debra denise dennis derek diana diane dominic don donald donna doris dorothy doug douglas drew dustin dylan ed eddie edgar edith edward edwin eileen elaine eleanor elena eli elijah elizabeth ella ellen ellie emily emma eric erica erik erin ethan eugene eva evan evelyn faith felix fiona frances francis frank fred gabriel gail gary gavin gemma gene george georgia gerald gina glen glenn gloria gordon grace grant greg gregory hailey hannah harold harper harry harvey hazel heather heidi helen henry holly howard hugo ian irene isaac isabel isabella isabelle ivan jack jackie jackson jacob jacqueline jade jaime jake james jamie jan jane janet janice jared jasmine jason javier jay jean jeff jeffrey jenna jennifer jenny jeremy jerry jesse jessica jill jim jimmy jo joan joanna joanne jocelyn jodi jody joe joel john johnny jon jonathan jordan jorge jose joseph josh joshua joy joyce juan judith judy julia julian julie justin kara karen kate katherine kathleen kathryn kathy katie kayla keith kelly kelsey ken kendall kenneth kevin kim kimberly kirsten kristen kristin kristina kyle kylie lance larry laura lauren laurie lawrence leah lee leo leon leonard leslie lewis liam lily linda lindsay lindsey lisa logan lori louis louise lucas lucy luis luke lydia lynn madison maggie manuel marc marcus margaret maria marie marilyn mario marion mark marsha martha martin marvin mary mason matt matthew maureen max maya megan melanie melissa meredith mia michael michelle miguel mike mila mildred miranda mitchell molly monica morgan nancy naomi natalie nathan neil nicholas nick nicole nina noah nora norma norman oliver olivia omar oscar owen paige pam pamela patricia patrick paul paula pedro peggy penny peter phil philip phillip phoebe phyllis priya rachel ralph randy ray raymond rebecca regina renee rhonda richard rick ricky riley rita rob robert roberta robin rodney roger ron ronald rosa rose ross roy ruby russell ruth ryan sabrina sally sam samantha samuel sandra sara sarah savannah scott sean sebastian seth shane shannon sharon shawn sheila shelby shelley sherry shirley sidney simon sofia sonia sophia sophie spencer stacy stanley stella stephanie stephen steve steven stuart sue summer susan suzanne sydney sylvia tamara tammy tanya tara taylor ted teresa terry theodore theresa thomas tiffany tim timothy tina todd tom tommy toni tony tracey tracy travis trevor tyler valerie vanessa veronica vicki victor victoria vincent violet virginia vivian walter wanda warren wayne wendy wesley will william willie wyatt yolanda yvonne zachary zoe'.split(
    ' ',
  );
const NAME_SET = new Set(GIVEN_NAMES);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Best guess at a first name from an email: leslielee644@x → Leslie, jack145smith@x → Jack, a.b.chen@x → Chen. */
export function nameFromEmail(email: string) {
  const local = email.split('@')[0]?.toLowerCase() || '';
  const tokens = local.split(/[^a-z]+/).filter(Boolean);
  if (!tokens.length) return '';
  // Prefer an exact known first name among the tokens, in order.
  const known = tokens.find((t) => NAME_SET.has(t));
  if (known) return cap(known);
  // Otherwise look for a known name at the start of a glued token ("leslielee" → "leslie"), longest first.
  for (const t of tokens) {
    for (let n = Math.min(t.length - 1, 12); n >= 3; n--) {
      if (NAME_SET.has(t.slice(0, n))) return cap(t.slice(0, n));
    }
  }
  // Fall back to the first token that looks like a word.
  const word = tokens.find((t) => t.length >= 2) || tokens[0];
  return cap(word);
}

/*
 * Names in any script. `\b` only knows ASCII, so "José", "Siobhán" and "Nguyễn" never matched as
 * whole words. These treat any letter or mark as part of a word. Use with the `u` flag.
 */
export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A whole-word pattern for any of the given words, Unicode-aware. */
export const wordsRe = (words: string[]) =>
  `(?<![\\p{L}\\p{M}\\d])(?:${words.filter(Boolean).map(escapeRe).join('|')})(?![\\p{L}\\p{M}\\d])`;
/**
 * The ways a note can refer to someone: full name, each part of it (people often go by their last
 * given name, e.g. "Lan" for Nguyễn Thị Lan), and the hyphen-free spelling ("Jiwoo" for Ji-woo).
 */
export function nameParts(name: string) {
  const full = name.trim();
  const parts = full.split(/\s+/).filter((p) => p.length > 1);
  return [...new Set([full, ...parts, ...parts.map((p) => p.replace(/[-’']/g, ''))])].sort(
    (a, b) => b.length - a.length,
  );
}

/**
 * Whole calendar days from now until `iso`, in the user's time zone: 0 today, 1 tomorrow.
 * Every "today / tomorrow / in N days" goes through this, so two parts of a page never disagree
 * (elapsed hours said "tomorrow" for a chat two calendar days away).
 */
export function calendarDays(iso: string, now = Date.now(), tz?: string) {
  const ymd = (t: number) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: tz || undefined,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(t));
  return Math.round((Date.parse(ymd(Date.parse(iso))) - Date.parse(ymd(now))) / DAY);
}
