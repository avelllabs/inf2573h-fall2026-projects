# Changelog

What changed each week, taken from our decision log, meeting notes and commit history. Decision numbers (D01–D42) refer to the [decision log](../docs/team-logbook.md). Weeks with no recorded work are left out.

## Week of September 21

- Framed the project around food that gets forgotten at home, not food wasted at the store (D01).
- Interviewed classmates about their fridge habits, then wrote up the transcript, a synthesis and an opportunity solution tree (D02).
- Chose a North Star tied to food actually being used: food items marked used before they expire, each week (D03).
- Wrote the first app concept.

## Week of September 28

- App vision meeting: set the first audience and MVP boundaries, and proposed warnings that scale with each food's shelf life (D04, D05).
- Each member made a Sketch Zero, then the team built a shared pixel-fridge prototype in Expo to test whether people can see what's in their fridge at a glance (D06–D08).
- Explored a separate prototype in Figma Make (D09).
- Defined the target user and refreshed the North Star exercise.

## Week of October 5

- Turned V0 from an experiment into a connected app: fridge inventory, scanning, recipes, accounts and saved data. Prices, discounts and spending were left out (D12).
- Set measurable constraints for reading receipts (D10).

## Week of October 12

- Built the connected app on Supabase, with sign-in, receipt and grocery-photo scanning, and a review step to fix misread items before they're added (D14, D18).
- Sent every scan through Gemini and dropped on-device text reading for now (D22).
- Added recipes built from what's in the fridge (D17), and XP, streaks and progress feedback (D15).
- Added an analytics funnel, lifecycle emails and ways to bring people back (D19).
- Simplified the app's wording, for example "Use soon" and "Scan groceries" (D23).
- Made a web build and fresh test accounts for remote usability testing (D20, D24).
- Ran usability tests and a diary study, with a facilitation guide and a shared notes sheet.
- Explored a shopping list with store handoff, and a shared-fridge chat (D25, D26).
- Added smart reminders and shared fridges for households.
- From the test results: kept the playful style, fixed core inventory problems first, and reduced the effort of keeping track (D27, D28).

## Week of October 19

- Fixed food entry, item editing and cooking flows after testing.
- Added a "Cooked it?" sheet to mark which items a recipe used, and different XP for food rescued, saved or used late.
- Added a library of 114 pixel food icons and a new app icon.
- Smart reminders now fire in the last 20% of an item's shelf life and suggest a recipe.
- Added "Tonight's rescue", a Live Activity on iPhone for food that's due.
- Midpoint pitch: led with forgotten food and feeling in control, compared alternatives in one row, and drew a control map of where the AI proposes and the person decides (D32–D36, D38).
- Chose receipt scanning after a grocery run as the main way to add food, and rejected an in-fridge camera (D37).

## Week of November 2

- Reviewed the midterm feedback: narrow the audience towards busy people and students, with saving money as the clearest hook, and let people personalize the app (D40).
- Set a direction to reduce how often people need to open the app, through notifications, widgets and the Dynamic Island (D39).
- Explored easier ways to update the fridge, such as voice. Agreed that food missing from a photo isn't proof it was used (D41).
- Each member picked a feature to own (D42).

## Week of November 9

- Added four app themes (Pixel, Paper, Play Mode and Paper Dark), picked during onboarding. They replace the old fridge skins.
- New onboarding asks about routine, cooking and diet, then lets people pick a fridge style.
- Added home-screen widgets and in-app nudge banners.
- Added achievements: tiered badges, share cards, and household and community goals.
- Added a fridge check to review items past their date in one swipeable pass.
- Built scan evals: 8 made-up receipts with known answers, scored on items found, category and storage. Every real scan is now saved as a test case.
- Added tracing of AI calls in LangSmith and PostHog.
- Removed the estimated dollars saved.

## Week of November 16

- Wrote the notifications plan, with themed emails across the funnel and a push when a housemate adds groceries.
- Widgets and notification pictures now follow the app theme, and Sprout got new expressions.
- Tuned Gemini's time limits and thinking settings for scans.
- Added per-phone switches for each kind of notification.

## Week of November 23

- Prototyped on-device receipt reading: the phone reads the text and a lighter Gemini model cleans it up, cutting scan time from about 15 seconds to about 3.
- Set up EAS builds for TestFlight.
- Planned the final presentation: ads inside recipes as the business model, and leaning on the live demo over slides.
- Added a README to the repo.

## Week of November 30

- Made scans faster by cutting Supabase latency.
- Shopping mode now turns on automatically at your grocery stores, with a test notification.
- Added store-sponsored recipes, with a red SPONSORED badge and store logos, shown only when they match food you already have.
- Brought the web app up to date, with install prompts.
- Fixed a blank screen for new accounts, sign-in colours, and recipe scrolling on the web.
- Gave the final presentation and live demo.
