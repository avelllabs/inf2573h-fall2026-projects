# App Vision and Sketch Zero Meeting Notes

[Meeting transcript](https://notes.granola.ai/t/0ea32bd1-265b-48a7-8364-d03406620252)

## App Vision and Core Problem

- Goal: reduce food waste by surfacing forgotten or soon-to-expire fridge items.
- Real value proposition: visibility into fridge contents, not universal food waste elimination.
- Target behavior: inform users so they can act, not force behavior change.
- North Star metric: increase weekly food items marked used before expiry.

## Expiry Threshold Logic

- Trigger a “use soon” alert at the last 20% of an item's shelf life.
- Use a percentage rather than a fixed day count, since shelf life varies by item.
- Edge case: 20% of a three-day apple's shelf life is about 12 hours, which may be too tight.
- Refine the exact threshold later, possibly with AI assistance.

## Product Scope and MVP Boundaries

These are historical meeting decisions. The current [V0 scope and Monday evening milestone](../product/v0-scope.md) supersede conflicting exclusions below, including the earlier recipe deferral.

- MVP 1 focuses on fridge visibility and expiry notifications.
- Recipe suggestions were discussed but deferred from MVP 1.
- Freezer tracking is future development, outside the current scope.
- Shared fridge and household inventory are complex and also deferred.
- Differentiators from existing apps:
  - Pixel art or illustrated visual aesthetic.
  - Gamification, such as Duolingo-style points and a leaderboard.
  - System-initiated prompts to re-engage users who rarely open the app.

## User Persona

- Primary user: money-conscious, food-motivated people who cook at home.
- Key trait: they want to manage their fridge but lack organization or are not home often.
- People who do not care about their fridge at all are not the target; they are unlikely to download the app.
- Initial living situation: solo or with one other person. Shared fridges add complexity.
- The visibility problem applies to organized and disorganized users alike:
  - Even organized users forget items pushed to the back.
  - Infrequent time at home, such as being away four of seven evenings, compounds the issue.

## Validation Approach

- Validate the core assumption: will users act on expiry alerts, or ignore them?
- Each member builds an individual Sketch Zero, then the team collaborates on one shared version.
- User testing follows collaboration, rather than testing each individual sketch, to keep conditions consistent.
- Ask participants to photograph their fridge, build a screen from their real items, and observe their reactions.

## Sketch Zero and Workflow

- Each team member builds an individual Sketch Zero on a separate branch.
- Use a one-shot prompt with the North Star and opportunity tree as context for Claude.
- After the individual sketches, choose one and fork from it.
- Define the workflow and contribution process once one version is chosen.
- The professor expects branch collaboration to be demonstrated.

## Repo and Tooling Setup

- Store Markdown documentation in the repository's `/docs` folder.
- Obsidian can use `/docs` as a local vault.
- VS Code or Cursor are recommended for editing and building.
- The logbook is individual, not shared; connect readings to a team decision each week.
- Week 4 reading is important for systems thinking and app architecture.

## Next Steps

- Build an individual Sketch Zero on a personal branch.
- Set up `/docs` in the repository and point an Obsidian vault to it.
