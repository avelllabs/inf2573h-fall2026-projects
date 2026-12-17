# GRID design system

The rules GRID's UI follows, and why. Tokens live in `src/app/theme.css`; the button lives in
`src/components/ui/button.tsx`; shared controls in `src/components/ui/kit.tsx`.

## Principles

1. **One blue, used with intent.** Blue means "this is the action" or "this is where you are".
   Everything else is neutral. A view has one solid-blue action per region at most.
2. **Depth from edges and surfaces, not shadows.** Cards are flat with a hairline edge. Only things
   that float above the page cast a shadow: dialogs, sheets, toasts, popovers, the command palette.
3. **Precise geometry.** Controls 10px, cards 14px, overlays 16px. Pills only for tags and avatars.
4. **State is never colour alone.** Selected chips add a check, the current page adds weight and a
   tint, errors add text, and focus is a ring.
5. **Accessible by construction.** Text meets 4.5:1. Edges that are a control's only boundary meet
   3:1. Every interactive element has a visible focus ring.

## Colour

| Token | Light | Dark | Use |
|---|---|---|---|
| `brand` / `accent` | #1552d0 | #1f5ae0 / #7fa8ff | primary action, links, focus, current page |
| `accent-strong` | #0f3fa6 | #a3c0ff | hover and pressed for primary; text on `accent-soft` |
| `accent-soft` | #e3ecfd | #1b2a4d | selected and current states (tint, never solid) |
| `fg` / `muted` / `faint` | #0b1526 / #475467 / #5b6577 | #f5f7fb / #aab4c7 / #98a3b8 | text tiers |
| `line` | #e4e7ee | #243049 | dividers |
| `card-line` | #dde2ea | #26324c | card edges (now visible: cards have no shadow) |
| `line-strong` | #b4bdcc | #3b4a68 | secondary button edges, hover edges |
| `field-line` | #7d889b | #64759a | **new.** Input and select edges, 3.6:1 (light) / 4.1:1 (dark) |
| `danger`, `success` | #b42318, #1b7f4b | #ff8a80, #6fd49a | status only |

Measured contrast (WCAG): accent on white 6.7:1; white on brand 6.7:1 (5.8:1 dark); muted on bg
7.1:1; faint on bg 5.4:1; accent-strong on accent-soft 7.8:1. The old input edge was 1.9:1 and the
old faded-blue disabled button 2.5:1; both are fixed.

**Categorical colours** (`tint-*` for faces, scenario art, chips; `orbit-*` for the network map)
stay as they are: each is used for identity or category, never for status or actions. **To
consolidate:** the `tile-*` and `block-*` pastels overlap `tint-*`. New work should use `tint-*`
only, and the others should be retired as screens are touched.

**AI surfaces** (`card-insight`) keep a gradient, but only within the blue family, with no blur and
no glow. The gradient marks AI-written content; it isn't decoration. `card-feature` (hero) is
blue-on-blue with no purple and no glow.

## Shape and depth

| | Radius | Edge | Shadow |
|---|---|---|---|
| Buttons, inputs, selects, nav items, segmented | 10px (`--radius-control`, `--radius-field`) | as below | none |
| Segment thumbs | 8px | `line-strong` | none |
| Cards, sheets, panels | 14px (`--radius-card`) | `card-line` | none (`--shadow-card: none`) |
| Dialogs, command palette, Ask GRID panel | 16px | `line` | `--shadow-float` |
| Chips, tags, avatars, status dots | full | `chip-line` | none |

Dialog scrims are a plain 48% dim. Frosted-glass backdrops are retired.

## Buttons

| Variant | Look | When |
|---|---|---|
| `primary` | solid blue, white text | the one action the view exists for |
| `secondary` (= `outline`) | white, `line-strong` edge, ink text | every other real button |
| `ghost` | text, fills on hover | toolbars, dismissals, "Not now" |
| `link` | blue text | inline actions inside copy |
| `danger` | neutral, red text | destructive; never the loudest thing |
| `dark` | blue / light blue | on dark hero surfaces |

| Size | Height | Padding | Text |
|---|---|---|---|
| `sm` | 32 | 12 | 13.5 |
| `md` | 40 | 16 | 14.5 |
| `lg` | 48 | 20 | 15.5 |
| `icon` / `icon-sm` | 40 / 32 | – | – |

- **States:** hover darkens (primary) or fills (secondary and ghost). Pressed scales to 0.98.
- **Focus** is a 2px blue ring offset 2px, following the button's shape. The old global
  `rounded-[6px]` on focus reshaped elements and has been removed.
- **Disabled** is neutral grey (`surface-2` with `faint` text), not a faded blue that still looks
  pressable.
- **Touch targets:** `sm` is for desktop density. On phones, use `md` or larger, or give the row a
  larger hit area.

## Inputs and selection controls

- **Field** (`.field`): 44px minimum height, 10px radius, `field-line` edge.
  - Hover: ink edge.
  - Focus: blue edge plus a 3px `accent/20` ring.
  - Invalid: red edge plus a ring.
  - Disabled: grey fill, `faint` text, not-allowed cursor.
  - Text is 16px on phones (so iOS doesn't zoom) and 15px from `sm` up.
- **Segmented** (`Segmented`): a 10px track on `surface-2`, with an 8px white thumb and
  `line-strong` edge. The selected label is ink, not blue: it's a setting, not an action.
- **Toggle chips** (`Chip` with `onToggle`): selected is an `accent-soft` tint with a blue edge,
  blue text and a check. They no longer lift on hover. A page of filters no longer outweighs its
  primary action.
- **Tabs**: an ink underline on the current tab (unchanged; already precise).

## Navigation

- **Sidebar:** the current page is an `accent-soft` tint with `accent-strong` text. Other items
  fill on hover. Items are 40px tall with 10px corners. The solid blue pill and its blue glow are
  removed: the current page isn't a call to action.
- **Phone bar:** a solid surface with a top hairline, full width, respecting the safe area. The
  translucent floating pill with heavy shadow is retired. The add button keeps its blue, separated
  by a ring in the surface colour instead of a shadow. The current tab gets the same tint as the
  sidebar.
- **Phone header:** the "Grid AI" entry is tinted, not solid, so it doesn't compete with the
  page's primary action.

## Motion

- Interactive cards (`.interactive`) respond with their edge and fill. They no longer lift
  (`-translate-y`) or grow a shadow on hover.
- Press feedback is 0.98 scale over 150ms. Everything respects `prefers-reduced-motion`.

## Consolidate or replace next

These were found in the audit and left for when each screen is touched, to avoid churn now:

1. **`tile-*`, `block-*` → `tint-*`.** Three overlapping pastel systems.
2. **Hand-rolled buttons.** Several screens build buttons from raw classes (`rounded-full px-4
   ...`); they should use `<Button>` so they pick up these states.
3. **Remaining `rounded-full` containers** that aren't chips or avatars, for example search
   inputs and suggestion pills in Ask GRID. Move them to the 10px control radius.
4. **`chip-surface` vs `card`.** Two neutral surfaces with different edge tokens (`chip-line` vs
   `card-line`). Converge on one.
5. **Section headings.** Use one style per page (19px `h2`). Learn is done. Home still mixes
   uppercase eyebrows with headings.
6. **App shell resize.** The sidebar layout doesn't adapt when the window is resized without a
   reload.
