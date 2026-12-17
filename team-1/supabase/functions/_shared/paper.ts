// Paper: FridgePal's email design language. It starts from the app's Paper theme (print.ts): white sheet
// on warm paper, near-black ink, a red accent, Instrument Serif headlines over Inter body copy, ink rules,
// and the Paper food illustrations. On top of that it adds the playful layer: a Sprout illustration at the
// top of every email, Sprout talking in a speech bubble, food stickers, and pastel "sticker" stats.
//
// Email-client rules this file follows:
//  - Tables and inline styles only, solid bgcolors, no background images (Gmail and Outlook drop them).
//  - Every picture is a hosted PNG with alt text and fixed width/height, so the email still reads with
//    images off. Pictures are served by the email-art function (2x for sharp phone screens).
//  - Web fonts load in Apple Mail and iOS Mail; elsewhere Georgia and the system sans take over.
//  - Light colour scheme only, so dark-mode clients don't invert the ink.
//  - Every block is a pure function returning an HTML string; content is escaped by the caller with esc().

export const PAPER = {
  desk: '#EFEBE3', // the table the sheet sits on
  sheet: '#FFFFFF',
  ink: '#141414',
  ink2: '#464646',
  ink3: '#8A8A8A',
  hair: '#D9D6CF',
  accent: '#D9261C',
  wash: '#F7F4EE',
  // Riso pastels from the food illustrations, used for stickers.
  butter: '#F7E3A1',
  blush: '#F7CFC6',
  mint: '#D2EBDA',
  sky: '#D3E0F4',
  green: '#3D8C62',
};

const SERIF = "'Instrument Serif', Georgia, 'Times New Roman', serif";
const SANS = "Inter, -apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif";

// Where the pictures live. The edge functions serve them from email-art; the preview renderer sets a
// relative folder instead.
let artBase = 'art/';
try {
  const url = Deno.env.get('SUPABASE_URL');
  if (url) artBase = `${url}/functions/v1/email-art/`;
} catch {
  // No env access (preview renderer without --allow-env): keep the relative folder.
}
export const setArtBase = (base: string) => {
  artBase = base;
};
// Bump when the pictures change, so mail apps and the CDN never serve an old copy.
export const ART_VERSION = 1;
export const art = (file: string) => `${artBase}${file}?v=${ART_VERSION}`;

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const pad = (html: string, top = 0, bottom = 0) =>
  `<tr><td class="px" style="padding:${top}px 36px ${bottom}px;">${html}</td></tr>`;

// ---------- Pictures ----------

export type Hero = 'wave' | 'hello' | 'scan' | 'rescue' | 'chef' | 'cheer' | 'party' | 'peek' | 'sleepy' | 'wilt' | 'bye';
const HERO_ALT: Record<Hero, string> = {
  wave: 'Sprout, a little green plant, waving hello next to an apple and a milk carton',
  hello: 'Sprout smiling next to spinach, eggs and an orange',
  scan: 'Sprout next to a grocery receipt, bread and cheese',
  rescue: 'Sprout smiling next to spinach, yogurt and an apple',
  chef: 'Sprout in a chef’s hat next to a bowl of food',
  cheer: 'Sprout cheering in a shower of confetti',
  party: 'Sprout in a party hat surrounded by confetti',
  peek: 'Sprout peeking out from behind a bunch of spinach',
  sleepy: 'Sprout dozing off next to a milk carton',
  wilt: 'Sprout looking a little droopy next to a bowl of leftovers',
  bye: 'Sprout waving goodbye with a little heart',
};

// The picture at the top of the email, full sheet width.
export const hero = (h: Hero) =>
  `<tr><td style="padding:18px 0 0;line-height:0;font-size:0;"><img src="${art(`hero-${h}.png`)}" width="580" height="245" alt="${HERO_ALT[h]}" style="display:block;width:100%;max-width:580px;height:auto;border:0;"></td></tr>`;

// Map a food name to one of the Paper food illustrations.
const FOOD_ART: [RegExp, string][] = [
  [/apple|pear|peach|plum|berr|grape|mango|kiwi|fruit/i, 'apple'],
  [/banana|plantain/i, 'banana'],
  [/orange|lemon|lime|citrus|grapefruit|clementine|mandarin/i, 'orange'],
  [/spinach|lettuce|kale|salad|greens|herb|basil|parsley|cilantro|broccoli|cabbage|celery|cucumber|pepper|zucchini|veg|tomato|carrot|onion|mushroom|avocado|leaf/i, 'spinach'],
  [/egg/i, 'egg'],
  [/bread|bagel|bun|loaf|tortilla|pita|baguette|croissant|muffin|roll/i, 'bread'],
  [/cheese|cheddar|mozz|parm|brie|feta/i, 'cheese'],
  [/chicken|beef|pork|meat|turkey|fish|salmon|tuna|sausage|bacon|ham|tofu|steak/i, 'chicken'],
  [/milk|juice|cream(?! cheese)|oat|almond|carton|kefir/i, 'carton'],
  [/yogh?urt|butter|hummus|dip|tub|cottage|sour cream|cream cheese/i, 'tub'],
  [/sauce|jam|salsa|pickle|mayo|mustard|ketchup|jar|honey|pesto/i, 'jar'],
  [/soda|water|beer|wine|kombucha|drink|bottle|dressing/i, 'bottle'],
];
export const foodArt = (name: string) => FOOD_ART.find(([re]) => re.test(name))?.[1] ?? 'bowl';
const foodImg = (name: string, size = 40) =>
  `<img src="${art(`food-${foodArt(name)}.png`)}" width="${size}" height="${size}" alt="" style="display:block;width:${size}px;height:${size}px;border:0;">`;

// ---------- Blocks ----------

// A paragraph of body copy. Pass trusted HTML (escape user values yourself).
export const para = (html: string, top = 14) =>
  pad(`<p style="margin:0;font-family:${SANS};font-size:16px;line-height:25px;color:${PAPER.ink2};">${html}</p>`, top);

// Small all-caps label with a hairline underneath, the way the app titles a section.
export const section = (label: string, top = 30) =>
  pad(
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="font-family:${SANS};font-size:11px;font-weight:600;letter-spacing:1.6px;text-transform:uppercase;color:${PAPER.ink};padding-bottom:8px;border-bottom:1px solid ${PAPER.ink};">${esc(label)}</td></tr></table>`,
    top
  );

// Sprout talking: a little Sprout face and a speech bubble with a tail.
export const sprout = (html: string, top = 22, tone: keyof typeof PAPER = 'mint') =>
  pad(
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td valign="bottom" width="60" style="padding:0 6px 0 0;"><img src="${art('sprout-icon.png')}" width="56" height="56" alt="Sprout" style="display:block;width:56px;height:56px;border:0;"></td>
<td valign="bottom" width="10" style="padding:0 0 16px;"><div style="width:0;height:0;border-top:8px solid transparent;border-bottom:8px solid transparent;border-right:10px solid ${PAPER.ink};"></div></td>
<td valign="bottom"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td bgcolor="${PAPER[tone]}" style="background:${PAPER[tone]};border:1.5px solid ${PAPER.ink};border-radius:18px;padding:13px 16px;font-family:${SERIF};font-size:20px;line-height:25px;color:${PAPER.ink};">${html}</td></tr></table></td>
</tr></table>`,
    top
  );

// The app's "Add food" bar: an ink button with a red arrow square on the end.
export const button = (label: string, href: string, top = 26) =>
  pad(
    `<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;"><tr>
<td bgcolor="${PAPER.ink}" style="background:${PAPER.ink};"><a href="${href}" style="display:inline-block;padding:15px 22px;font-family:${SANS};font-size:15px;font-weight:600;letter-spacing:0.2px;color:#FFFFFF;text-decoration:none;">${esc(label)}</a></td>
<td bgcolor="${PAPER.accent}" style="background:${PAPER.accent};width:50px;text-align:center;"><a href="${href}" style="display:block;padding:15px 0;font-family:${SANS};font-size:17px;font-weight:600;color:#FFFFFF;text-decoration:none;">&rarr;</a></td>
</tr></table>`,
    top
  );

// A quiet text link under a button, for the secondary choice.
export const textLink = (label: string, href: string, top = 14) =>
  pad(`<a href="${href}" style="font-family:${SANS};font-size:14px;font-weight:600;color:${PAPER.ink};text-decoration:underline;">${esc(label)}</a>`, top);

// Sticker stats: pastel tiles with a big serif number, like stickers on the fridge door.
export function stats(cells: { value: string; label: string; tone?: 'butter' | 'mint' | 'sky' | 'blush' }[], top = 24): string {
  const tones = ['butter', 'mint', 'sky', 'blush'] as const;
  const w = Math.floor(100 / cells.length);
  const tds = cells
    .map((c, i) => {
      const bg = PAPER[c.tone ?? tones[i % tones.length]];
      return `<td width="${w}%" valign="top" style="padding:0 ${i < cells.length - 1 ? 5 : 0}px 0 ${i ? 5 : 0}px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td bgcolor="${bg}" style="background:${bg};border:1.5px solid ${PAPER.ink};border-radius:14px;padding:14px 12px 12px;text-align:center;">
<div style="font-family:${SERIF};font-size:42px;line-height:42px;color:${PAPER.ink};">${esc(c.value)}</div>
<div style="margin-top:6px;font-family:${SANS};font-size:10px;font-weight:600;letter-spacing:1.2px;text-transform:uppercase;color:${PAPER.ink2};">${esc(c.label)}</div>
</td></tr></table></td>`;
    })
    .join('');
  return pad(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${tds}</tr></table>`, top);
}

// Food to use: its illustration, the name, and a sticker saying how long it has.
export function items(rows: { name: string; when: string; urgent?: boolean }[], top = 6): string {
  const trs = rows
    .map((r) => {
      const today = r.urgent;
      const bg = today ? PAPER.blush : r.when === 'tomorrow' ? PAPER.butter : PAPER.mint;
      const label = today ? 'Today!' : r.when.charAt(0).toUpperCase() + r.when.slice(1);
      return `<tr><td width="52" style="padding:10px 0;border-bottom:1px solid ${PAPER.hair};">${foodImg(r.name)}</td>
<td style="padding:10px 0;border-bottom:1px solid ${PAPER.hair};font-family:${SERIF};font-size:22px;line-height:24px;color:${PAPER.ink};">${esc(r.name)}</td>
<td align="right" style="padding:10px 0;border-bottom:1px solid ${PAPER.hair};"><span style="display:inline-block;background:${bg};border:1px solid ${PAPER.ink};border-radius:999px;padding:4px 10px;font-family:${SANS};font-size:12px;font-weight:600;color:${today ? PAPER.accent : PAPER.ink};white-space:nowrap;">${esc(label)}</span></td></tr>`;
    })
    .join('');
  return pad(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${trs}</table>`, top);
}

// The fridge forecast: the next three days as weather-report columns of food.
export function forecast(days: { label: string; foods: string[] }[], top = 6): string {
  const tones = [PAPER.blush, PAPER.butter, PAPER.mint];
  const tds = days
    .map((d, i) => {
      const icons = d.foods.length
        ? d.foods
            .slice(0, 3)
            .map((f) => `<td style="padding:0 1px;">${foodImg(f, 44)}</td>`)
            .join('')
        : `<td style="font-family:${SERIF};font-style:italic;font-size:17px;color:${PAPER.ink2};height:44px;">All clear</td>`;
      const names = d.foods.length ? d.foods.slice(0, 3).map(esc).join(', ') + (d.foods.length > 3 ? ` +${d.foods.length - 3}` : '') : '&nbsp;';
      return `<td width="33%" valign="top" style="padding:0 ${i < 2 ? 5 : 0}px 0 ${i ? 5 : 0}px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td bgcolor="${tones[i]}" style="background:${tones[i]};border:1.5px solid ${PAPER.ink};border-radius:14px;padding:12px 8px;text-align:center;">
<div style="font-family:${SANS};font-size:10px;font-weight:600;letter-spacing:1.4px;text-transform:uppercase;color:${PAPER.ink};">${esc(d.label)}</div>
<table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:10px auto 8px;"><tr>${icons}</tr></table>
<div style="font-family:${SANS};font-size:12px;line-height:16px;color:${PAPER.ink2};">${names}</div>
</td></tr></table></td>`;
    })
    .join('');
  return pad(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${tds}</tr></table>`, top);
}

// Numbered steps with round pastel number stickers.
export function steps(rows: { title: string; body: string }[], top = 18): string {
  const tones = [PAPER.butter, PAPER.mint, PAPER.sky, PAPER.blush];
  const trs = rows
    .map(
      (r, i) => `<tr><td valign="top" width="52" style="padding:12px 0;">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="${tones[i % 4]}" width="38" height="38" align="center" style="background:${tones[i % 4]};border:1.5px solid ${PAPER.ink};border-radius:19px;font-family:${SERIF};font-size:22px;line-height:22px;color:${PAPER.ink};">${i + 1}</td></tr></table></td>
<td valign="top" style="padding:12px 0;"><div style="font-family:${SANS};font-size:16px;font-weight:600;line-height:22px;color:${PAPER.ink};">${esc(r.title)}</div>
<div style="margin-top:3px;font-family:${SANS};font-size:15px;line-height:22px;color:${PAPER.ink2};">${r.body}</div></td></tr>`
    )
    .join('');
  return pad(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${trs}</table>`, top);
}

// Progress toward a goal as stickers: done ones filled with a tick, the rest dashed and empty.
export function progress(done: number, of: number, caption: string, top = 22): string {
  const dots = Array.from({ length: of }, (_, i) => {
    const filled = i < done;
    return `<td style="padding:0 8px 0 0;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td width="46" height="46" align="center" bgcolor="${filled ? PAPER.mint : PAPER.sheet}" style="background:${filled ? PAPER.mint : PAPER.sheet};border:1.5px ${filled ? 'solid' : 'dashed'} ${PAPER.ink};border-radius:23px;font-family:${SERIF};font-size:22px;color:${filled ? PAPER.green : PAPER.ink3};">${filled ? '&#10003;' : i + 1}</td></tr></table></td>`;
  }).join('');
  return pad(
    `<table role="presentation" cellpadding="0" cellspacing="0"><tr>${dots}<td style="padding-left:6px;font-family:${SERIF};font-style:italic;font-size:19px;line-height:23px;color:${PAPER.ink};">${caption}</td></tr></table>`,
    top
  );
}

// A dashed "clipping" meant to be forwarded: the email's awareness lever.
export const clipping = (o: { kicker: string; headline: string; body: string; cta: string; href: string }, top = 30) =>
  pad(
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1.5px dashed ${PAPER.ink};border-radius:14px;"><tr>
<td bgcolor="${PAPER.wash}" style="padding:18px 8px 18px 20px;background:${PAPER.wash};border-radius:14px;">
<div style="font-family:${SANS};font-size:11px;font-weight:600;letter-spacing:1.6px;text-transform:uppercase;color:${PAPER.ink3};">&#9986;&nbsp; ${esc(o.kicker)}</div>
<div style="margin-top:8px;font-family:${SERIF};font-size:27px;line-height:29px;color:${PAPER.ink};">${o.headline}</div>
<div style="margin-top:8px;font-family:${SANS};font-size:15px;line-height:22px;color:${PAPER.ink2};">${o.body}</div>
<div style="margin-top:12px;"><a href="${o.href}" style="font-family:${SANS};font-size:14px;font-weight:600;color:${PAPER.accent};text-decoration:none;">${esc(o.cta)} &rarr;</a></div></td>
<td width="96" valign="bottom" style="padding:0 12px 10px 0;"><img src="${art('sprout-icon.png')}" width="84" height="84" alt="" style="display:block;width:84px;height:84px;border:0;"></td>
</tr></table>`,
    top
  );

// A row of answer chips, each a link (exit survey, quick replies). Rounded, outlined, ink text.
export const choices = (opts: { label: string; href: string; filled?: boolean }[], top = 16) =>
  pad(
    opts
      .map(
        (o) =>
          `<a href="${o.href}" style="display:inline-block;margin:0 8px 10px 0;padding:10px 16px;border:1.5px solid ${PAPER.ink};border-radius:999px;background:${o.filled ? PAPER.butter : PAPER.sheet};font-family:${SANS};font-size:14px;font-weight:600;color:${PAPER.ink};text-decoration:none;">${esc(o.label)}</a>`
      )
      .join(''),
    top
  );

export const signoff = (who = 'Sprout', top = 26) =>
  pad(`<p style="margin:0;font-family:${SERIF};font-style:italic;font-size:21px;line-height:24px;color:${PAPER.ink};">&mdash; ${esc(who)} <span style="color:${PAPER.green};">&#10047;</span></p>`, top);

// ---------- The sheet ----------

export interface PaperEmail {
  preheader: string;
  hero?: Hero;
  kicker: string; // red all-caps label above the headline: what kind of email this is
  issue?: string; // right side of the masthead, e.g. "Week of Nov 16"
  headline: string; // trusted HTML; wrap a word in <em> for the italic serif turn
  deck?: string; // italic serif standfirst under the headline
  blocks: string[];
  footer: string; // trusted HTML
  quiet?: boolean; // goodbye emails: no red anywhere
}

export function paperEmail(o: PaperEmail): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">
<link href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<style>
:root{color-scheme:light;supported-color-schemes:light;}
em{font-style:italic;}
@media (max-width:600px){.px{padding-left:22px!important;padding-right:22px!important;}.hl{font-size:40px!important;line-height:42px!important;}.mast{font-size:26px!important;}}
</style></head>
<body style="margin:0;padding:0;background:${PAPER.desk};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(o.preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${PAPER.desk}" style="background:${PAPER.desk};"><tr><td align="center" style="padding:28px 10px 40px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${PAPER.sheet}" style="max-width:580px;background:${PAPER.sheet};border-radius:4px;">
<tr><td class="px" style="padding:24px 36px 0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td class="mast" style="font-family:${SERIF};font-size:30px;line-height:30px;color:${PAPER.ink};">FridgePal <span style="color:${PAPER.green};font-size:22px;">&#10047;</span></td>
<td align="right" valign="bottom" style="font-family:${SANS};font-size:10px;font-weight:600;letter-spacing:1.4px;text-transform:uppercase;color:${PAPER.ink3};">${esc(o.issue ?? 'Use it in time')}</td>
</tr></table>
<div style="margin-top:14px;border-top:2px solid ${PAPER.ink};height:3px;line-height:3px;font-size:0;">&nbsp;</div>
<div style="border-top:1px solid ${PAPER.ink};height:0;line-height:0;font-size:0;">&nbsp;</div>
</td></tr>
${o.hero ? hero(o.hero) : ''}
${pad(`<div style="font-family:${SANS};font-size:11px;font-weight:600;letter-spacing:1.8px;text-transform:uppercase;color:${o.quiet ? PAPER.ink3 : PAPER.accent};">${esc(o.kicker)}</div>`, o.hero ? 14 : 30)}
${pad(`<h1 class="hl" style="margin:0;font-family:${SERIF};font-weight:400;font-size:48px;line-height:50px;letter-spacing:-0.5px;color:${PAPER.ink};">${o.headline}</h1>`, 8)}
${o.deck ? pad(`<p style="margin:0;font-family:${SERIF};font-style:italic;font-size:21px;line-height:27px;color:${PAPER.ink2};">${o.deck}</p>`, 10) : ''}
${o.blocks.join('\n')}
<tr><td class="px" style="padding:40px 36px 30px;"><div style="border-top:1px solid ${PAPER.ink};height:0;line-height:0;font-size:0;">&nbsp;</div>
<p style="margin:14px 0 0;font-family:${SANS};font-size:12px;line-height:18px;color:${PAPER.ink3};">${o.footer}</p></td></tr>
</table>
</td></tr></table></body></html>`;
}

// Plain-text twin for every email (spam filters and accessibility both want one).
export function plain(parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join('\n\n');
}
