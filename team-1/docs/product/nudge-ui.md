# Nudge banners and home-screen widgets

Status: phases 1 and 2 built on branch `nudge-ui`. Phases 3 and 4 are not built. Design mockups: the "FridgePal Nudge Mockups" page shared in chat.

## What exists

| Piece | Where | Notes |
| --- | --- | --- |
| Wording, picture and buttons for all 10 banners | `mobile/src/lib/nudgeCopy.ts` | One source. The phone planner, the in-app banner and the gallery all read it. Facts, not instructions: "Good for ~5 days". |
| Reminders that use it | `mobile/src/lib/nudgePlan.ts` | Food reminder (one item, several items, or "Dinner idea"), usual grocery day, plus two new ones: **last day** (6 pm on the expiry day) and **check-in** (9 am after the date, for food still in the fridge, up to 3 days late). |
| Recipe ideas with "what's missing" | `mobile/src/lib/recipeIdeas.ts` | Shared by banners and widgets. |
| What each widget shows | `mobile/src/lib/widgetData.ts` | Pure functions: use today, cook tonight, this week, past their date, before you shop, all calm, Shopping mode. |
| Shopping mode switch | `mobile/src/lib/shoppingMode.ts`, `settingsStore.shoppingMode` | Turns itself off after 3 hours. |
| In-app banner | `mobile/src/components/nudge/` | `NudgeBanner`, shown at the top of the app by `NudgeBannerHost` when a nudge arrives while the app is open. |
| Widgets as components | `mobile/src/components/widgets/` | Real size and style, no buttons. The Shopping mode widget is the one control. |
| Gallery | `/nudge-gallery` (Settings > Nudge gallery, development builds only) | Sample fridge or your own. "Try the pop-up banner" shows the in-app banner. |
| Native widgets (iOS) | `mobile/src/widgets/`, `mobile/src/lib/widgetSync.ios.ts`, `widgetProps.ts`, `app.json` plugin list | Seven widgets (use today, cook tonight, this week, past their date, before you shop, Shopping mode, lock-screen use first) via `expo-widgets`. One shared layout; the app writes 7-day timelines each time food or the day changes. Sprites are exported to `mobile/assets/sprites` by `npm run sprites:export`. The Shopping mode widget button flips the widget's own value and the app adopts it on next open. |
| Notification buttons and picture | `mobile/src/lib/nudgeCategories.ts`, `nudgeNative.ts`, `nudgeActions.ts` | Each local nudge carries its buttons (a category) and the food picture (iOS attachment). A tap on a button opens the right screen; Used it / Tossed / Still good open that item instead of changing it, so rewards and toss reasons still happen in the app. Snooze, Not now and Not tonight only dismiss. |

## Wording changed on purpose

The phone-side wording for food reminders and the grocery-day reminder changed (see `tests/nudgePlan.test.js`). **The server's push copy did not change.** `supabase/functions/smart-reminders/recipe.ts` and `delivery.ts` still say "Make Green Pasta" (recipe names now come from the shared catalogue, so they follow it) and "Use your X soon". The phone code says it mirrors the server, so update those two files and their tests together, then deploy.

## Not built yet

- **Verification on a phone.** Widgets and notification buttons/pictures need a development build (`expo-widgets` is not in Expo Go). Nothing native has been run. The widget layout was compiled with Expo's Babel preset and run in a sandbox for every widget and Lock Screen size, which only proves it builds a valid tree. Still unknown until a build: whether the pixel font (widgets use the system monospaced font), pictures inside widgets, the Shopping mode button's state and widget deep links behave as designed, and App Group set-up through EAS.
- **Server pushes.** Pushes from the server are plain text with no picture or buttons.
- **Snooze.** The button only dismisses; rescheduling needs the notification scheduler.
- **Triggers that need something new:** Arrive home, Arrive at the store and Leaving the store need a location permission (iOS allows 20 places and "Always" access). Shop for a recipe and Running low need the shopping list, which is only on the `shopping-list` branch. All four banners exist in the gallery with real wording.

## Theme skins for widgets and notifications

Widgets and notification pictures follow the app theme (Pixel Art, Paper, Play Mode, Paper Dark).

- **Widgets:** `mobile/src/lib/widgetSkin.ts` holds each theme's widget look (edge colour, card tints, tags, outlines, type design). It travels inside the widget props, and `widgets/layout.js` draws from it. Pixel keeps the original values exactly. Paper and Paper Dark draw a page with a rule under the heading and no tile boxes. Play Mode draws an electric-blue edge, rounded stickers and round type.
- **Pictures:** widgets and notification attachments use the theme's food art (`lib/themeArtFiles.ts`): pixel sprites, Paper riso prints, or Play characters (`npm run theme-art:export`).
- **When it updates:** changing the theme redraws the widgets straight away and reschedules local nudges, so new notification pictures match.
- **Gallery:** the widget previews in the Nudge gallery follow the theme too.
- **Not themed:** Lock Screen widgets keep the system look, and notification text is drawn by iOS.

## Checks

`npm run typecheck`, `npm run lint` and `bun test tests` pass. The widgets and banners were reviewed in the web preview only. Nothing was run on a phone.

## Notification settings (Apple guidelines)

Notifications are a per-phone choice stored in `settingsStore.notifications` (`src/lib/notificationPrefs.ts`).

- **Master switch** "Allow notifications": off by default. Nothing is scheduled unless it is on *and* iOS allows notifications.
- **Three topics**, each switchable in onboarding and in Settings › Notifications:
  - *Food expiry* (on by default): final-20% reminders, last-day, next-morning check-in. Android channel `food-expiry`.
  - *Grocery nudges* (on by default): usual grocery day, empty fridge. Channel `grocery`.
  - *New updates* (off by default, App Review 4.5.4: promotional notifications need explicit opt-in): new features, tips, streaks, weekly look back. Sent as iOS `passive` (no sound, no screen wake). Channel `updates`.
- **Asking for permission**: the system prompt only appears when the person taps "Turn on notifications" on the onboarding screen that explains each topic, or flips the switch in Settings. "Not now" and "Skip" never trigger it. Badge permission is not requested.
- **After a refusal** iOS won't prompt again, so the app shows that notifications are off in iOS and links to the Settings app. Permission is re-read whenever the app comes back to the foreground.
- **Account copy**: when signed in, `smart_reminder_preferences.enabled` is set to master && food && permission, so server pushes follow the same switches. Older opt-ins are carried over once (`adoptAccountReminders`).
- Not used: `providesAppNotificationSettings` (expo-notifications doesn't route the "open settings" callback yet), time-sensitive alerts (needs an entitlement; expiry reminders aren't urgent enough), provisional authorization.
- Server-sent "New updates" pushes don't exist yet; when they're built they must check this preference.
