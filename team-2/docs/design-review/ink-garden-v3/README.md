# Bloom ink garden · v3 design review

This builds on [watercolor garden v2](https://github.com/kehansun/inf2573-group-two/blob/design-review/watercolor-garden-v2/docs/design-review/watercolor-garden-v2/README.md). It keeps v2's flower kinds, soft palette and airy layout (closest to Option A), and moves the drawing towards hand-painted ink and watercolour so the garden feels less generated.

**It's a design preview and isn't in the app yet.** The app's background, type and layout stay as they are. Only the garden changes.

> **Update:** H (the dreamy plain) and the new flowers are now in the web app, on Home and the Garden page, so you can try them there too. The iPhone app comes next. If the team prefers G, switching is a small change.

## Your opinion, please: which garden background?

We've narrowed the garden's background to two. Both use the new flowers, and in both the flowers stand clear of the background.

| G · coloured-pencil hills | H · a dreamy pencil plain |
| --- | --- |
| ![Pencil hills with five growing ideas](images/17-hills-compare.jpg) | ![Dreamy plain with five growing ideas](images/18-dream-compare.jpg) |
| Layered green hills fading to a lilac ridge, small houses, a cypress, a winding path. Feels like a real garden in the countryside. | A wide pastel sky with a crescent moon, a low horizon, a shimmering pale plain. Calmer and more dreamlike, less like a garden. |

Tell Sylvia **G or H** (or what you'd mix), and anything that bothers you. The sections below show how we got here.

## What changed from v2

| v2 | v3 |
| --- | --- |
| Generated images: front-facing, symmetrical, evenly coloured | Drawn in code: each plant leans, turns or nods, and no two come out alike |
| Smooth digital wash | Watercolour with uneven density, a darker rim where pigment pools, granulation, and salt speckle on dark leaves |
| No linework | Brush ink in Bloom's indigo that swells and tapers and only touches some edges; ink dots along lotus stalks |
| A soft backdrop (horizon wash, moon, leaves) | No backdrop: plants sit on Bloom's own paper, with a few coloured-pencil marks on the ground |
| 5 kinds | 12 species, each with seed, first bud, growing and bloom stages. New species are quick to add. |

The reference styles were ink-wash lotus painting, fine-line lotus with dotted stalks, and dreamy coloured-pencil illustration. We borrowed the techniques (brush ink, wet washes, salt, pencil grain, empty paper) rather than any one picture.

## Screens

| Bloomed | Growing | Unlocks |
| --- | --- | --- |
| ![Garden, Bloomed tab](images/03-garden-bloomed.jpg) | ![Garden, Growing tab, including a seed, a first bud and a resting plant](images/03-garden-growing.jpg) | ![Garden showing three newly unlocked flowers](images/03-garden-unlocked.jpg) |

## Home, on the web and the iPhone

Home shows the ideas still growing, so the demo garden appears as buds and one first bud. Full flowers appear on the Bloomed tab, and on Home once an idea blooms.

**Web:** these are screenshots of the real web Home (demo garden), with the new plants swapped in at capture time. The card and the rest of the page are unchanged.

![Web Home on a computer, with the ink plants in the garden card](images/06-home-web-desktop.jpg)

**iPhone:** a mock of the app's Today screen (`home-iphone.html`), since the native app draws its plants in SwiftUI. There are two versions of the garden card. The page background, card shape and pink riso shadow are the same in both.

| Web on a phone | iPhone · A: today's sky and hills | iPhone · B: sky and hills painted to match |
| --- | --- | --- |
| ![Web Home at phone width](images/06-home-web-phone.jpg) | ![iPhone Home with today's flat sky, sun and hills](images/05-home-iphone-A-today-scene.jpg) | ![iPhone Home with the same sky, sun and hills as soft watercolour washes](images/05-home-iphone-B-painted-scene.jpg) |

**B** keeps the same composition (sky, sun, two hills) but paints it in the same hand as the plants, so the flat shapes don't clash with the brushwork.

## The iPhone Garden tab: three backgrounds to choose from

Today the iPhone Garden tab draws a landscape behind the plants: a sky that follows the time of day, a pink riso sun printed twice, a cloud, three hills, tufts of grass and a fine print grain. (The web garden is a plain card, with no landscape.) These mocks (`garden-iphone.html`) show the new plants on each option:

- **A:** today's landscape, unchanged.
- **B:** the same landscape, painted as watercolour.
- **C:** no landscape, just Bloom's paper.

![iPhone Garden tab, Bloomed and Growing, in versions A, B and C](images/07-garden-iphone-compare.jpg)

### Option D: the landscape behind, the flowers on a pale field

Feedback on A to C: the flowers are hard to see on the hills, because the green hills are the same tone and lightness as the leaves and the pale petals. The flowers are also spread thin, which won't work when someone grows many ideas at once.

D keeps today's landscape but pushes it back into a strip at the top: a shorter sky, a smaller sun, and the three hills as a horizon. The flowers stand on a pale field in front, so stems, leaves and petals all read clearly. When there are many ideas, the garden becomes a denser bed: four across, staggered rows that overlap like a real bed, and no names under the flowers. Tap a flower to see its name and progress, as the web garden already does.

![Today's landscape, then D with five ideas, D with sixteen ideas, and D on the Bloomed tab](images/08-garden-field-compare.jpg)

### Option E: a quiet watercolour pond

Tried after D and four grounds (soil beds, a line per row, a painted meadow, dusk), then two fully painted scenes (a lily pond and a garden path). The painted scenes were too busy. E says the pond quietly, in the way of Chinese watercolour:

- **Mostly paper,** with a pale sun and two far hills with soft rounded peaks, dissolving into mist.
- **A few broken strokes for water,** with three small lotus leaves to one side.
- **A handful of reeds in one corner.**
- **The flowers are the only thing said clearly.** Names sit straight on the paper, and with many ideas they appear on tap.

![The busy painted pond, then the quiet pond with five ideas, sixteen ideas, and the Bloomed tab](images/12-quiet-compare.jpg)

### Option F: the same quiet, less Chinese in its motifs

Keeps E's white space and restraint, but swaps the far mountain peaks, lotus leaves and reeds for gentler, everyday motifs:

- low rolling hills in sage and teal, with a few small trees;
- a peach sky and sun;
- a little periwinkle water with two lily pads;
- a corner of wildflowers.

![The Chinese-style quiet pond, then the calm version with five ideas, sixteen ideas, and the Bloomed tab](images/13-calm-compare.jpg)

### Option G: coloured-pencil hills

Drawn with coloured-pencil grain everywhere instead of watercolour washes. Rolling hills recede in layers, paler and bluer with distance, to a lilac ridge, with a few small things on the hills: two white houses, a cypress and a soft ploughed field. A path winds up from the front. The flowers grow in a pale meadow at the front, lighter than the hills behind, so they read clearly.

The stems are a little shorter than in the first round, the hills keep their full depth, and the flowers are planted low enough to stand wholly in the meadow. None of them reaches up into the hills; this was measured on each screen, not judged by eye. Squeezing the hills into a strip was also tried, but it lost the depth. The garden scrolls, so later rows are a swipe away.

![Earlier: flowers overlapping the hills. Then the squeezed hills. Now: full hills with the flowers lower, with five ideas, sixteen ideas, and the Bloomed tab](images/17-hills-compare.jpg)

### Option H: a dreamy pencil plain (newest)

Coloured pencil again, but dreamier:

- **A wide pastel sky** in cream, pink and lavender, with a crescent moon, a small glowing sun, soft clouds and a band of periwinkle cloud.
- **A low horizon** of blue-violet hills and teal fields.
- **A pale plain in front,** laid in broad horizontal strokes of pink, mint, lavender and cream that melt into each other.

The flowers grow on the plain. On every screen they stay clear of the horizon and the far fields; this was measured, not judged by eye.

![The pencil hills, then the dreamy plain with five ideas, sixteen ideas, and the Bloomed tab](images/18-dream-compare.jpg)

## Every species, every stage

![Contact sheet: 12 species across seed, first bud, growing and in bloom](images/01-contact-sheet.jpg)

- **In the app today, redrawn (5):** cosmos, dandelion, tulip, bellflower, aster.
- **New, could be unlocked (7):** lotus, plum blossom, orchid, iris, chrysanthemum, poppy, morning glory.

**Water plants grow in water.** The lotus stands in its own small pond at every stage: an oval of pale water, a few ripples, a floating pad and grass at the edge. Every other flower grows in grass. A species marked `water: true` in `flowers.js` gets the pond.

![The lotus in its pond at each stage, then a lotus growing and in bloom in the garden](images/20-lotus-compare.jpg)

## Idea colours

Flowers that take the idea's colour use watercolour versions of Bloom's five petal colours. Lotus, plum blossom and orchid keep their own colours.

![Cosmos, tulip and aster in cobalt, blush, periwinkle, plum and butter](images/02-colours.jpg)

## Collection (proposal)

![Collection: unlocked flowers in colour, locked flowers as faint pencil ghosts](images/04-collection.jpg)

People unlock a new species by keeping at it. Locked species show as a faint ghost so people can see what's coming.

**How unlocked flowers are used (decided):** each new idea grows a flower picked at random from the ones you've unlocked. You don't choose; the more you've collected, the more varied your garden becomes.

- **The flower is saved on the idea when it's planted.** Today the kind comes from the idea's id, out of five. If that pool simply grew, flowers already planted would change kind.
- **Older ideas keep their flower.** Ideas planted before this change, with no saved kind, keep using today's five-kind rule.
- **Web and iPhone stay in step.** Whichever one plants the idea saves the kind, so both show the same flower.

**Where it lives (iPhone mock, `collection-iphone.html`):**

1. **A clear way in, on the Garden tab:** a "Your flowers 8/12" button by the title.
2. **Your flowers:** what to unlock next, with progress; the flowers still to find, each with how to unlock it; and the ones you have.
3. **When a flower unlocks:** a sheet says what you unlocked and why, with "Plant an idea" and "See your flowers".

The You tab could also show a small "8 of 12 flowers" summary that opens the same page. The web would put the same button on its Garden page.

**In the newer style, the collection is a pressed-flower album** (`collection-iphone.html?view=album`). Each flower you've found is pressed on its own page, taped in, with its name in Bloom's handwriting font and the date you found it. Flowers still to find are dashed outlines with a faint pencil ghost, how to find them, and progress.

There are two kinds of "collected", and they live in different places:

- **Ideas you finished** stay in the garden, on the Bloomed tab.
- **Kinds of flower you've unlocked** go in the album.

![The Garden button on the dreamy plain, the pressed-flower album, and the unlock sheet](images/19-album-compare.jpg)

**Unlock rule (decided, and built in the web and iPhone apps):** each idea that blooms finds the next flower, in this order: Lotus, Plum blossom, Orchid, Iris, Chrysanthemum, Poppy, Morning glory. The album is at Garden → "Your flowers" (web: `/garden/flowers`), and the bloom moment says when a bloom found one. The rules live in `app/src/lib/flower-kinds.ts` and `native/BloomCore/Sources/BloomCore/Flowers.swift`.

**The sun and moon follow the time of day** on the phone's or computer's own clock: the sun is up from 6 am to 6 pm and the moon from 6 pm to 6 am, each rising low on the left, highest at noon or midnight, and setting on the right.

## How it's built

- [`flowers.js`](flowers.js) draws every plant as SVG. It holds the shared techniques (brush strokes, washes, ink dots, pencil grain) and one function per species for its sprout, bud and bloom.
- Each plant gets small differences from the idea's id, and the same idea always draws the same plant.
- Plants are transparent, so they sit on whatever paper colour the theme uses.
- The web app already draws its plants as SVG (`WaterPlant.tsx`), so moving this in means swapping the drawing, not the screens. For the iPhone app, either port the drawing to SwiftUI Canvas (as was done for today's plants) or export each species and stage as images.

**To see the live preview** (the page loads `flowers.js` as a module, so it needs a local server):

```bash
node docs/design-review/ink-garden-v3/serve.mjs
```

Then open http://localhost:4310. The iPhone mocks are `/home-iphone.html` (add `?scene=ink` for B) and `/garden-iphone.html` (`?scene=today`, `ink`, `paper`, `field`, `pond`, `path`, `quiet`, `calm`, `hills` or `dream`, `&ground=` for field, `&tab=bloomed` or `growing`, and `&many=1` for sixteen ideas).

## Questions for the team

1. **G or H** for the garden background (see the top of this page)?
2. Do the new flowers feel like Bloom? Is anything too dark or too busy at phone size?
3. Which new species should come first, and do the unlock rules feel encouraging rather than like pressure?
4. The flower collection as a pressed-flower album: does it work for you?
