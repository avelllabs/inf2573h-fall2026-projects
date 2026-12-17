# Fridge Inventory App — Class Project Concept

## Context

This is a semester-long INF2573H group project (larger team). Your folder already
contains Amplitude's *North Star Playbook*, which suggests the course wants project
work framed around a value-driven metric, not just a feature list — so this concept
includes a North Star Metric framing alongside the product/technical plan.

The starting idea: a fridge inventory app that tracks food expiry, in a
pixel-art + hand-drawn visual style, with three features — manual/auto inventory
tracking, receipt auto-scanning, and recipe recommendations. The goal here is to turn
that into something concrete enough to start building: a clear problem statement,
scoped features, a tech stack, a data model, and a phased build order for a full
semester with a larger team.

## Product framing

**Problem:** People lose track of what's in their fridge and let food expire
unused — wasted money and food waste.

**Value proposition:** A cozy, game-like fridge that always knows what's inside and
when it needs to be used — so nothing goes bad unnoticed.

**North Star Metric (candidate):** *Food items "saved" — logged items that get used/consumed
before their expiry date* (as opposed to logged-but-expired). This ties every feature back
to the same value:
- Expiry tracking → makes the problem *visible*
- Receipt scanning → lowers the *effort* to log items, so more of the fridge is tracked
- Recipe recommendations → gives the user a *reason to act* before food expires

**Input metrics to track toward that NSM:** items logged per week, receipt-scan
completion rate, expiry alerts opened, recipes viewed/cooked from "expiring soon"
ingredients. Worth a short slide/section in your writeup mapping these into a metrics
tree (input metrics → NSM → business/course goal), matching the Playbook's format.

## Target user

**Who they are:** someone who experiences food waste regularly — throws out food
that's gone bad weekly or bi-weekly — and buys groceries and cooks at home a few
times a week. They want to improve how well they use what they buy, but don't,
because of a busy schedule and/or poor planning.

**Cause:** low visibility of items in the fridge (a crowded fridge).

**Conditions (secondary — matter less for Sketch v0, may affect functions beyond
MVP):** sharing a fridge with others, bulk purchasing, inconsistent/unexpected
schedules. We're designing for the *behavior* above regardless of which conditions
produced it, so these don't need to be solved for in v0.

**Ties to evidence** (see [`opportunity-solution-tree.md`](../opportunity-solution-tree.md),
the current synthesis source — `Strategy/synthesis.md` is archived): low visibility /
crowded fridge matches **O2**, "keep food findable in a crowded fridge" (E2), and the
provisional target opportunity **O3**, "notice seldom-used food before it spoils"
(E3a/E3b — the cheese and cottage-cheese stories). Shared fridges and bulk buying
relate to **O1**, "know what is already at home before buying more" (E1). Busy
schedule matches **O6**, "fit fresh food use into a busy week" (E6), and is the
clearest rationale yet for receipt scanning and recipe recommendations — both lower
effort for a busy user — though the tree still lists those two features as untested
`[assumption]`s since no participant asked for them directly.

## North Star Statement Exercise (filled in)

Following the Playbook's four-tier exercise (North Star → Inputs → Opportunities →
Interventions), each column below is one vertical "lane" feeding the metric above it.

**Statement:** *Our path to medium-to-long-term sustainable growth is a function of
our ability to: minimize food waste and help people use ingredients in their fridge
more, in a fun way.*

### North Star

**Minimize food waste and help people use ingredients in their fridge more, in a fun
way.** Customer-centric (it's literally the outcome the user wants), mid/long-term,
not revenue.

*Measurement options:* count of items saved per week (ISW) · how many meals cooked ·
$ value of food saved per week (FSW)

### Inputs — "...which is a function of our ability to:"

| Items used, not thrown out | Expiry Awareness | $ amount from item values |
|---|---|---|
| Whether a logged item ends up used versus thrown out | How reliably users notice an item before it goes bad | The dollar value tied up in items, and how much of it is recovered versus lost |
| **Measurement options:** # items logged in kitchen vs. compost | **Measurement options:** expiry-alert open rate · % of expiring items viewed before expiry · median alert-to-view time | **Measurement options:** $ value of items consumed before expiry per week · $ value of food thrown out vs. saved (waste-cost ratio) · avg price per logged item (requires item price capture) |

### Opportunities — "...key leverage points to influence these inputs:"

| Lower the effort to log every item | Make freshness status impossible to miss | Make "using it up" the easiest next step |
|---|---|---|
| Solution-agnostic, directional; ties to Inventory Coverage above | Ties to Expiry Awareness above | Ties to Consumption Action above |
| **Measurement options:** avg time to log one item · receipt-scan accuracy rate · # taps to manually add an item | **Measurement options:** notification click-through rate · time spent on fridge home screen · usability pass on freshness color-coding | **Measurement options:** recipe-match relevance (ingredient overlap %) · recipe-to-cooked conversion rate · # recipe recs shown per expiring item |

### Interventions — "...tangible options to make progress:"

| Receipt OCR auto-scan + quick-add UI | Color-coded pixel-fridge UI + smart push notifications | "Use it up" recipe recs ranked by expiry urgency |
|---|---|---|
| Maps to Phase 3 build | Maps to Phase 1 + 2 build | Maps to Phase 4 build |
| **Measurement options:** scan-to-saved-item success rate · adoption rate of scan vs. manual entry | **Measurement options:** % of items viewed before expiry after a notification · notification opt-in rate | **Measurement options:** % of expiring items with a recipe suggested · recipe click-through rate · items saved attributable to a recipe view |

## Feature scope (all three, phased across the semester)

Given a larger team and a full semester, all three original ideas are workable, but
they have a hard dependency order — inventory data has to exist before scanning or
recipes can hook into it. Suggested phased build:

**Phase 1 (Weeks 1–3) — Core inventory**
- Manual add/edit/delete fridge items: name, category, quantity, expiry date
- Pixel-art fridge "home" screen (the shelf/container visualization)
- Hand-drawn icon set for common food categories (start with ~15–20 icons, expand later)
- Local data model + persistence

**Phase 2 (Weeks 4–6) — Expiry tracking + accounts**
- Color-coded freshness states (fresh / expiring soon / expired) on fridge items
- Local push notifications for items nearing expiry
- User auth + cloud sync (so the fridge persists across devices/team demos)

**Phase 3 (Weeks 7–9) — Receipt auto-scan**
- Camera capture → OCR → parsed line items
- Map parsed item names to a shelf-life reference (USDA FoodKeeper dataset is public
  and a good fit) to auto-estimate an expiry date
- A **review/edit screen before saving** — OCR and shelf-life guesses will be wrong
  often enough that this human-in-the-loop step is required, not optional

**Phase 4 (Weeks 10–12) — Recipe recommendations**
- Recipe API integration matching against current inventory
- Rank/surface recipes that use ingredients expiring soonest ("use it up" framing —
  this is the feature that most directly drives the North Star Metric)

**Phase 5 (Week 13+) — Polish & demo**
- Fridge/UI animations (door open, items popping in), onboarding flow
- Bug fixing, usability pass, demo script, and the metrics/strategy writeup if required

## Suggested tech stack

- **App:** React Native (Expo) — cross-platform (iOS + Android) from one codebase,
  large ecosystem for camera/OCR/notifications, and the easiest ramp-up for a larger
  team with mixed experience levels. Flutter is a reasonable alternative if the team
  has more Dart experience and wants tighter control over the pixel-art rendering.
- **Backend:** Firebase or Supabase — auth, database, and storage without a team
  member needing to own custom backend infra for a semester project.
- **OCR:** On-device text recognition (e.g. ML Kit) for receipts, or a receipt-parsing
  API (Mindee, Taggun, Veryfi) if line-item parsing needs to be more reliable than raw
  OCR text.
- **Shelf-life reference data:** USDA FoodKeeper dataset (public) for expiry estimates
  by food category.
- **Recipe API:** Spoonacular's "find by ingredients" endpoint (has a free tier suited
  to student projects) or Edamam as an alternative.
- **Notifications:** Local scheduled notifications (Expo Notifications) for expiry alerts.

## Data model (starting point)

- `User` — id, auth info
- `FridgeItem` — id, userId, name, category, quantity, addedDate, expiryDate,
  source (`manual` | `receipt`), status (`fresh` | `expiring` | `expired`)
- `Receipt` — id, userId, scanDate, rawText, parsedItems[] (links to created FridgeItems)
- `Recipe` (cached) — id, title, matchedIngredients[], missingIngredients[], sourceUrl

*Note:* this model assumes a single-user fridge for v0. Shared/multi-user fridges
(see Target user conditions) aren't in scope for Sketch v0 but would need a
household/shared-fridge concept added post-MVP.

## Art direction

Pixel-art fridge as the main home screen (retro, game-like — opening the "door" reveals
shelves of items), with hand-drawn illustrations for individual food items, recipe
cards, and onboarding — the warmer, sketchy style softens the pixel-art shell and is
easier to produce as a growing icon library than full pixel-art for every food item.

## Next steps / how to validate this

- Confirm this feature scope and phase breakdown against your actual assignment
  rubric/milestones (deliverable checkpoints, if the course has them)
- Assign feature owners per phase given team size
- Spoonacular and Mindee/Taggun/Veryfi all require checking free-tier limits before
  committing — verify quota is enough for a semester of team development + demo usage
- Once scope is confirmed, next concrete step is scaffolding the Phase 1 app (Expo
  project setup + data model + static fridge UI) before wiring up any external APIs
