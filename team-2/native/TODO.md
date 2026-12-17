# Bloom native iPhone app: status and to-do

A SwiftUI rewrite of the iPhone app. It's separate from the web app and Kehan's Capacitor shell in `app/ios`, which stay unchanged. It shares the same Supabase garden document with the web, so a change on either side shows on both.

- Bundle id: `ca.inf2573.bloom.native`, so it installs next to the Capacitor app.
- iOS 17 and up. No third-party packages.
- The full plan is in the session plan: "Bloom 原生 iPhone app（SwiftUI）— 第一阶段方案".

## How to run

- Open `native/Bloom.xcodeproj`, choose the `Bloom` scheme and run it on an iPhone simulator.
- Tap "Try the demo garden". The demo lives only on the phone and is never saved.
- Logic tests: `cd native/BloomCore && swift test`. All 22 pass.
- Cloud sign-in needs `native/Config.xcconfig`. Copy `Config.example.xcconfig` and fill in `SUPABASE_HOST` (no `https://`) and `SUPABASE_KEY`, both public values from Vercel. **Never commit this file**; it's gitignored.

## What's done

- **BloomCore** (pure Swift logic, tested):
  - Reading and writing the garden document. Unknown fields are kept exactly as they are.
  - Every edit is replayable, ready for conflict handling.
  - Growth stages and resting.
  - Today's steps and the week's activity.
  - Rule-based suggestions.
  - The demo garden.
  - The notification plan.
  - Settings and account edits: home layout, sound, name, email, avatar, start over, add the demo.
  - AI credits left this month.
  - An idea's timeline.
- **App:**
  - Entry screen, and a tab bar: Today · Growing · Garden · You, with + to plant.
  - Gaegu page titles and the riso palette in light and dark.
  - Drawn flowers, matching the web's five shapes.
  - Garden scene with hills.
  - Week strip with rings.
  - Step cards with ticks.
  - Growing list with swipe actions.
  - Garden grid.
  - A basic plant sheet.

## To do, in order

> **Update (Nov 14, Kehan):** every build task is done (✅ marks who finished it and when). Two checks are still open (⏳): two-way sync with a real account, and a full VoiceOver walk-through. Also not yet tried on a real phone: reminder notifications and Garden sounds. Sections 3–5 added AI planting, reminder notifications, Google sign-in with two-way sync of the shared garden (conflicts replayed), the bloom moment, an accessibility pass and `docs/ios-native.md`. The notes below describe sections 1 and 2.
> - `FlowLayout` wraps the line under a step.
> - `IdeaDetailView` is the idea page with its timeline and ⋯ menu, opened from Garden tiles, Resting rows and "Open idea" in step menus.
> - The You tab has Profile (photo saved as a 256 px JPEG data URL like the web's cropper), Home blocks (and Today follows their order), Theme (four looks plus Light / Dark / Match system, kept on the device), Notifications, Morning note with a test note, Sound with Garden sounds (`SoundEngine.swift`, a port of `lib/sound.ts`), the plan's AI credits and Start over.
> - Everything shared goes through `GardenEdit` with the web's keys, so the web and the app read the same garden.
> - Still to check on a real phone: the test morning note and Garden sounds.

### 1. Fixes asked for in the last review
- [x] **Step row cuts off text.** The line under a step (time · AI badge · idea name) is one `HStack` with `lineLimit(1)`, so a long idea name gets cut off ("Knit a scarf fo…"). Replace it with a wrapping flow layout (a custom `Layout`) so everything shows. File: `Bloom/Views/StepRow.swift`.  ✅ *Done by Kehan · 2026-11-14 15:16 EST*
- [x] **Tapping a flower must open the idea's timeline again** (the web had this). Add an `IdeaDetailView` with:  ✅ *Done by Kehan · 2026-11-14 15:16 EST*
  - the plant large, with room around it;
  - the title in Gaegu, the note, and facts: Planted, Steps done, Last watered or Bloomed;
  - the finish note;
  - a **vertical timeline**, from `timeline(of:steps:)` in BloomCore: Planted → each done step with its date and AI mark → Bloomed;
  - open steps with ticks, and an "Add a step" field;
  - a "⋯" menu: Rename, Mark as bloomed (with a note), Let this idea go (confirm), Keep growing / Bring it back.

  Link to it from:
  - Garden tiles;
  - Resting rows on Today;
  - "Open idea" in the step long-press menu (use a `NavigationStack(path:)` and an `openIdea` environment action).
- [x] **Port the web's Settings and Profile into the You tab.** Web sources: `app/src/app/(app)/settings/page.tsx`, the profile page, `components/HomeEditor.tsx`, `lib/look.ts`, `lib/credits.ts`, `lib/sound.ts`. Sections:  ✅ *Done by Kehan · 2026-11-14 15:16 EST*
  - **Profile:** photo (PhotosPicker → small JPEG data URL in `account.avatar`), name, email, Save; stats: Growing / In bloom / Steps done / Materials.
  - **Home:** turn Today's blocks on or off and reorder them (`settings.home`; BloomCore `home` and `.setHome`), and make Today follow that order. Add a "Morning note" block: "Every morning at 8:00, Bloom sends you today's list." with "Preview the morning note".
  - **Theme:** the looks Riso, Sage, Clay and Plum, with swatches and one-line blurbs, plus Appearance: Light / Dark / Match system.
    - Keep these per device, as the web does.
    - Colour values are in `app/src/app/globals.css`: `:root[data-look=…]`, plus the `[data-mode="dark"]` sets.
    - Make the palette read the current look through an `@Observable` so views redraw.
    - In `PlantView`, read the look in `body` so its Canvas redraws.
  - **Notifications:** permission status, Allow, and a link to Settings when it's denied.
  - **Morning note:** toggle, time, "Send a test morning note" (a local notification using `morningDigest`).
  - **Sound:** Sound effects (`settings.soundOff`) and Garden sounds. Port `lib/sound.ts` to `AVAudioEngine`: the tones are listed there, and Garden sounds is soft wind plus an occasional note.
  - **Your plan:** Free. "N of 14 AI breakdowns left this month" (`breakdownsLeft`), a bar, and the reset date (the 1st of next month).
  - **Your garden:** "Add the demo garden" (`.addDemo`) and "Start over" → "Delete everything", with a confirmation (`.clearGarden`, which keeps settings and the account).
  - Privacy Policy, then Sign out / Leave the demo.

### 2. Smaller polish
- [x] Growing: the page title sits further in than on Today; line it up with the 20pt margin.  ✅ *Done by Kehan · 2026-11-14 15:16 EST*
- [x] Entry screen: draw real flowers instead of plain circles, and let the cobalt reach under the status bar.  ✅ *Done by Kehan · 2026-11-14 15:16 EST*

### 3. Planting with AI, and reminders
- [x] Plant sheet:  ✅ *Done by Kehan · 2026-11-14 15:43 EST*
  - step 1, the idea;
  - step 2, the next step: an AI suggestion from `POST {site}/api/suggest` with `{idea, existing}`, or "Break it into small steps" from `POST /api/breakdown` with `{idea}`;
  - reminder presets plus a date picker;
  - an "Your idea buds" confirmation at the end.

  Fall back to `ruleSuggestion` / `rulePlan` when offline, and count breakdowns in `settings.aiCredits`.
- [x] Local notifications with `UNUserNotificationCenter`:  ✅ *Done by Kehan · 2026-11-14 15:43 EST*
  - schedule from `planNotifications` after every change;
  - ask for permission the first time a reminder is set;
  - tapping a notification opens the idea.

### 4. Sign-in and cloud sync (needs Config.xcconfig)
- [x] Google sign-in through Supabase PKCE with `ASWebAuthenticationSession`:  ✅ *Done by Kehan · 2026-11-14 15:43 EST*
  - redirect to `bloom://auth-callback`, which is already allowed;
  - keep the tokens in the Keychain and refresh them.
- [x] Read and write the garden:  ✅ *Done by Kehan · 2026-11-14 15:43 EST*
  - read `bloom_gardens` (document and revision);
  - save with the RPC `save_bloom_garden(garden_user_id, garden_document, expected_revision)`;
  - on `garden_revision_conflict`, re-read, replay the unsaved `GardenEdit`s and save again (up to 3 tries).
- [ ] Check with a real account that the web and the app show the same garden, and that the web-only fields survive a save. (Nov 14: Google sign-in on a real iPhone opens the person's real web garden. Still to confirm: a change made on the phone shows on the web after a reload, and the web's materials still load after the app saves.)  ⏳ *Partly done by Kehan · 2026-11-14 15:43 EST*

### 5. Finish
- [x] The bloom moment: a full-screen animation with haptics, then "See it in your garden" / "Stay here".  ✅ *Done by Kehan · 2026-11-14 15:43 EST*
- [ ] Check dark mode, large text sizes and VoiceOver on every page. (First pass done: the large-text overlap on the entry screen is fixed, titles wrap, and flower tiles, theme swatches and the week strip have labels. A full VoiceOver walk-through is still to do.)  ⏳ *First pass by Kehan · 2026-11-14 15:43 EST*
- [x] Write `docs/ios-native.md` for the team: building, installing on a phone, and filling in the config.  ✅ *Done by Kehan · 2026-11-14 15:43 EST*

## Rules to keep
- Don't commit `native/Config.xcconfig`, signing settings (team or bundle id changes), keys or `.env.local`.
- Type: Gaegu only for big titles, SF Pro for everything else. No new fonts, no italics, no extra type levels.
- Flowers need room: they never touch an edge or sit in a tight box. Check at 375pt wide.
- Actions should be obvious buttons, not quiet links.
