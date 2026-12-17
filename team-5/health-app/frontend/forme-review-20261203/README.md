# Forme review prototype — 2026-12-03

An isolated, interactive design proposal. This directory does not import or replace the mobile application. All records and AI replies are synthetic, in-memory fixtures; reloading resets them. There are no provider requests, account writes, real health permissions or wearable connections.

## Run

Use an available Node.js runtime:

```powershell
node health-app/frontend/forme-review-20261203/serve.mjs
```

The default URL is `http://127.0.0.1:8843`. Set `FORME_REVIEW_PORT` to override the port. The review session used port **8864** because the sandbox's local network was unavailable. The server binds only loopback, accepts GET/HEAD, serves an explicit file/asset allowlist, and disallows network connections in its Content Security Policy. It does not serve repository documentation, credentials, arbitrary paths or directory listings.

## Review routes

- `/?screen=today`, `train`, `journal`, `wins`, `collection`, `onboard`, `ai`, `meals`, `me`, `plans`, `health`, `watch`, `prepare`.
- Fixture views: `gender`, `photo`, `history`, `allbadges`, `reverse`, `settings`, `live`, `demo`, `plansyear`.
- `?embed=1&screen=…` removes the review wrapper for mobile-size checks.
- `?board=core`, `flows`, `badges`, `account`, `updates`, `demoPlans` show four-screen overview boards. `?board=badgecatalog` shows all 30 full-color designs, explicitly separate from earned account badges.

## What can be tried

1. Start a workout, use +/− to change the number of sets for this session, replace a movement, and switch kg/lb. Minus removes only the last unfinished set; completed sets retain their original movement after replacement. Canonical loads stay in kg. Blank/unknown, bodyweight and no-load work are distinct, and replacement weights start blank. The original plan is unchanged. Finish/save includes only completed sets; the wrapper's failure checkbox demonstrates retry without duplicate records.
2. Open Explore movement's Cardio, Strength, HIIT or Mobility card. Search, favorite, and inspect a movement in the same overlay.
3. Swipe earned badges horizontally or use keyboard/arrow controls; flip a badge. Filter 30 designs across four series. Four existing reward rules and 26 proposals are represented. Locked designs only explain criteria. Squat progress counts the three exact squat IDs in this catalog; milestones extend to 1,000 reps. Only newly earned badges appear after a save.
4. Complete onboarding. Gender has no default, can be skipped, and is not retained without optional health-storage consent. AI health-context consent is separate. The prototype's adult/terms controls are non-binding demonstrations.
5. Attach a sample photo, or tap the microphone to try simulated voice typing. Review the resulting draft and explicitly send; no microphone is accessed, audio captured or message automatically sent. Cancel or leave chat to discard the pending sample transcription. The header plus is removed; New conversation remains in History. Sample plans still support manual and canned-AI edits and explicit saving; conversations support delete/Undo.
6. Open Me's five category cards and adjust local demonstration controls. Health permission screens and both watch shapes are proposals; the watch simulates set completion, rest, pause and reconnection.
7. Meals retains Menu / Recipes / Shopping, dates, separate planned/consumed nutrition, Breakfast/Lunch/Dinner/Snack, food diary, 100 existing recipes, 198 local food choices, serving review and shopping ingredients. All data remains synthetic/in memory. No new nutrition service, remote barcode lookup, camera recognition or provider integration was built. The prior single breakfast card was an incomplete prototype, not a deletion from the mobile app.
8. During training, tap the current movement thumbnail/title or **View demo**. The overlay reuses the app's existing per-ID movement studies and catalog cues, with automatic looping and 1×/0.5× speed. There are no demo play/pause buttons. Reduced motion exposes static positions; hidden/offscreen/closed demos stop. Closing restores the training screen without changing its draft or completion state; the session timer continues normally.
9. Open **Me → Plans**. Free includes the initial workout plan, workout logs and 3 AI plan changes each month. Plus includes weekly plan updates and up to 30 AI plan changes each month, for **CA$7.99/month or CA$59.99/year**. Yearly billing does not turn the quota into an annual quota. Preview Plus opens a non-purchasing confirmation; it leaves the sample account Free.

## Files and provenance

- `app.js`: shell, navigation, sample records, workout, Journal, rewards, movement overlay, settings and watch simulations.
- `ai.js` / `ai.css`: isolated chat/photo/editor/history state and presentation.
- `onboard.js`: eight-step local onboarding state.
- `catalog.js`: 60 source-bound movements and exact artwork atlas crop boundaries.
- `badges.js`: 30 original vector designs and treasure chest; rendering never grants a reward.
- `training-model.js` / `training-model.test.mjs`: isolated session editing, completed-only snapshots, canonical weight conversion and focused invariant tests.
- `meals.js` / `meals.css`: local demonstration of existing meal functions, sourced from the app recipe and CNF food catalogs. Nutritional unknowns remain unknown.
- `subscription.js` / `subscription.css`: supplied Free/Plus prices, period toggle and explicit non-purchasing preview.
- `movement-demo.js` / `movement-demo.css`: focused current-exercise overlay and lifecycle of one visible animation.
- `motion-svg.js`: minimal SVG serialization and theme bridge for the existing figure; it is not a React runtime.
- `motion-data.js` / `motion-figure.js`: generated snapshots of the existing `mobile/src/lib/exerciseMotion.ts` and `mobile/src/components/ExerciseMotionFigure.tsx`, with source digests. Rebuild using `node health-app/frontend/forme-review-20261203/build-motion.mjs`; this uses the already-installed mobile TypeScript development dependency, not a new runtime dependency or downloaded asset. Preserve the originals' simplified-motion scope; this is not newly validated training footage.
- `motion-preview.test.mjs`: 60-ID coverage, finite SVG coordinates/references in both themes, movement/hold behavior, and source provenance checks.
- `styles.css` / `extensions.css`: approved Forme palette, material and responsive layouts.
- Existing generated artwork is served from `health-app/mobile/assets/forme/`, with its original provenance files. The F symbol uses the exact two paths in `app-icon-source.svg` / `FormMark.tsx`, without the app-icon tile.
- Screenshots in `docs/eddie/forme-review-20261203/` are captures of this prototype, not generated mockups or production app captures.

No new dependencies were installed. Native camera, physical watch sensors, hosted authorization, provider responses, and store packages are outside this prototype's verification scope.
