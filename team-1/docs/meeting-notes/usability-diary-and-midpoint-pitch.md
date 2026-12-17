# Usability findings, diary study and midpoint pitch discussion

**Recorded:** October 18, 2026. The supplied summary does not specify the meeting or session dates.

**Source:** User-supplied meeting summary, preserved below. Findings and counts are reported by the team; proposed fixes and roadmap ideas are not completed implementation.

# James’s Interview Findings

- Participant: lives with 2 roommates, shares fridge, shops and meal-preps regularly
- Pros:
  - Liked colorful aesthetic, illustrations, visual branding
  - Liked gamification: Sprouts, XP, unlockable fridge skins
  - Receipt scanning worked; correctly identified and ignored a discount line
  - Could see himself using it for essentials (milk, eggs, cheese, vegetables)
- Cons:
  - Expiry dates not visible at a glance on the main screen; wants best-before dates without opening each item
  - Setting expiry date counter tedious (tapping +30 times); suggested a calendar picker instead
  - Confusion around partial item usage (used half a milk jug, but item remained unchanged)
  - Editing an item doesn’t save changes
  - Preferred manual entry over scanner for unfamiliar products and produce
  - Unclear terminology: didn’t understand “food rescue”
  - “Item rescued” XP screen flashed for ~1 second and disappeared (possible bug)

# Jackie’s Interview Findings

- Participant: lives alone, used HelloFresh that week
- Diary log feedback:
  - Hardest part was writing rationale behind decisions (e.g. why she tossed something)
  - Logged right away after meals but re-read at end of day and added forgotten items
  - Most forgotten entries: tossing things out
  - Grocery reminders triggered by tasks throughout the day (ran out of milk while making coffee)
- Usability test:
  - Couldn’t find receipt scanning; first instinct was the empty-fridge “manually add” prompt
  - Too many entry points: bottom bar scan button, empty-fridge add button, top-of-screen scan button
  - Understood “use soon” indicators immediately
  - Couldn’t save an item after editing
  - Used half of raspberries; entire item disappeared from fridge view
  - Manually added apple was categorized as “Other,” not Produce
- Positives:
  - Found app fun and interactive; liked gamification
  - Receipt scanning and recipes were the most useful features
  - Suggested: history/calendar view on profile to track past usage and saved recipes with photos

# Diary Study Findings

- 5 participants tracked over roughly a week (3 grocery or cooking occasions on average)
- Key patterns:
  - 5 of 7 tossed items had been forgotten or kept for months
  - 2 of 5 knew an item had expired but left it anyway (e.g. P4’s margarine sat for a month)
  - 0 of 5 consistently tracked fridge contents
  - 3 of 5 had meal plans fall through, leaving food unused
  - 5 of 5 had leftovers as a regular meal component
  - Shopping styles: planned (know what to make) or top-up (buy when staples run out)
- Most common waste: butter/spreads, fruit, oats, yogurt, items bought in bulk and never finished
- People leave expired items in the fridge rather than deal with them
- P4 (margarine example): threw it out, then needed butter for a recipe the next day and had to find a substitute, reinforcing the value of reminders and grocery lists
- Core insight: no one keeps a list because it’s too tedious; they’d rather forget than track
- Opportunity: logging builds a grocery list and fridge inventory simultaneously, reducing two tasks to one

# Slides Discussion

- Current tagline iterated through several versions:
  1. “Stop paying for food you throw away” (original, felt punitive)
  2. “Stop throwing away food you pay for”
  3. “Save food, save money, save the planet”
  4. Final: “Eat what you bring home”
- Narrative framing decision: center on saving food and reducing waste; money is a secondary benefit
  - App doesn’t currently have money-saving tracking, so leading with money feels inaccurate
  - Identity framing preferred: pride in not wasting food, lifestyle choice
- Slide structure to follow the midpoint demo brief order:
  1. Product (what it is, who it’s for)
  2. Need (problem + evidence)
  3. Value (why AI, why now, alternatives)
  4. Live demo (~3 min, real workflow end to end)
  5. How we measure it (North Star: items saved before expiry)
  6. Risk, ask, next steps
- AI framing: brief asked “why AI is valuable in building,” not in the product itself; remove AI-in-product angle from slides
- Monetization (if asked): Pal Plus premium tier, HelloFresh integration, branded recipes, store discounts; these are ideas to mention if dragons ask, not slide content
- No new prototype changes for the presentation; usability findings feed into next steps only
- Skit concept: open with “Gary the yogurt” (or cheese) going into the fridge and coming out moldy
  - James volunteers to be the fridge (cape/drape mechanic)
  - Cheese costume: 3 yellow Bristol boards taped into a triangle, circles drawn on, germ cutouts added
  - Deadpan delivery required; keep it absurd but simple
  - Too Good To Go skit idea discussed but dropped as too niche and unrelatable for the audience

# Quick UI Fixes (Short Term)

- Manual add entry point: too hard to find; user tried scan groceries first, then searched for manual add
  - Consolidate to one clear entry point; remove redundant add buttons
- Receipt scan button looks like a video record button (it’s red); replace with camera icon or use native camera API
  - Scan flow: users didn’t know to tap “take photo”; they held the phone thinking it was live video
- Item editing: no save function after editing; changes are lost
- Partial item usage: using half an item removes it entirely from the fridge view
  - Fix the item details page path for partial use
  - Long-press drag-to-toss/use interaction (Pinterest-style) is a good mobile pattern but only works for whole-item actions; partial usage logic needs separate resolution
- Visual feedback when using or tossing an item: users couldn’t tell which item was affected
  - Suggestion: item shakes or fades on action; show “+XP” system feedback on use/toss
- “Item rescued” XP screen: flashes for ~1 second then disappears (likely a bug; James has usability recording to check)
- Recipe cooking: “use recipe” button stays disabled until all checkboxes are ticked
  - Users want to mark a recipe cooked without checking every step
- Expiry date input: replace free-text or tap-to-increment with a calendar date picker
  - Also add quick-select pills (e.g. “5 days,” “10 days,” “15 days”) for ballpark entries
  - Allow both specific date and approximate duration
- Manual item categorization: manually added items default to “Other” instead of correct category (e.g. apple → Produce)
  - Options: let user select category on add, or run a Gemini classifier automatically

# Feature Roadmap (Long Term)

- Partial usage tracking: figure out how item state is represented after partial use (display, quantity, expiry)
- History/calendar view: log of what was used, saved, or tossed over time (requested by Jackie’s participant)
  - Include recipe history with photos
- Saved recipes: ability to bookmark and revisit liked recipes
- Shared fridge feature: already added to prototype for monetization narrative; treat as next-step roadmap item
- HelloFresh / meal kit integration: surface as a possible future partnership, not a current feature

# Presentation Logistics

- Midpoint pitch: Thursday, October 22, 5:00–8:00 PM, UTSU Student Commons, Room SU 444
  - 10-minute pitch + 10-minute discussion per team
  - Guest judges include a potential Autodesk senior designer (Maciej’s contact)
- Practice session: Wednesday
- Accessibility report: already drafted by Jackie; team to review and finalize by Monday (October 19)
  - Focus: reword the remediation plan and complete the SME interviews section

# Next Steps

- **Review and comment on Figma slides individually**
- **Work session to edit slides (Monday 19th October, 7:30 PM)** (Jacklyn)
- **Review and finalize accessibility report (by Monday 19th October)**
- **Send full UI fix list from usability sessions** (James)
- **Check usability recording for "item rescued" XP screen bug** (James)
- **Fix receipt scan camera button and flow** (Junaid)
- **Procure cheese costume materials for skit**

---

Chat with meeting transcript: https://notes.granola.ai/t/5a721056-621e-41bd-939c-929a95416298
