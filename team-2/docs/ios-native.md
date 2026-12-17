# Bloom native iPhone app (SwiftUI)

`native/` is a SwiftUI version of Bloom, written from scratch. It sits beside the other two versions and doesn't replace them:

| Version | Where | What it is |
| --- | --- | --- |
| Web | `app/` | The Next.js site at https://inf2573-group-two.vercel.app |
| Capacitor app | `app/ios` | The website inside an iPhone shell (see [ios-xcode-install.md](ios-xcode-install.md)) |
| **Native app** | `native/` | SwiftUI screens on the phone, sharing the web's data |

All three use **the same garden**: one Supabase row per person in `bloom_gardens`, so a change in one shows in the others.

- Bundle ID: `ca.inf2573.bloom.native`. It installs next to the Capacitor app.
- iOS 17 and up. No third-party packages.
- The app logic lives in `native/BloomCore`, a Swift package with unit tests. The screens are in `native/Bloom`.

## Build and run

1. Install Xcode, then open `native/Bloom.xcodeproj` and choose the **Bloom** scheme.
2. **For Google sign-in**, copy `native/Config.example.xcconfig` to `native/Config.xcconfig` and fill in:
   - `SUPABASE_HOST`: the project URL **without** `https://`, for example `abcd1234.supabase.co`
   - `SUPABASE_KEY`: the **publishable** key (`sb_publishable_…`)

   Both values are public: they're `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in Vercel, and also appear in Supabase → Project Settings → API. **Never commit `Config.xcconfig`**; it's in `.gitignore`. Without it, only the demo garden is offered.
3. Run on an iPhone simulator, or run the logic tests:

   ```bash
   cd native/BloomCore && swift test
   ```

## Install on your iPhone (free Apple ID)

Same steps as the Capacitor app: Xcode → Settings → Accounts with your Apple ID, Developer Mode on the phone, then trust your Apple ID on the phone the first time. Pass your own team on the command line, so nothing personal ends up in the project file:

```bash
cd native && xcodebuild -project Bloom.xcodeproj -scheme Bloom -configuration Debug -destination 'id=<PHONE_UDID>' -allowProvisioningUpdates DEVELOPMENT_TEAM=<YOUR_TEAM_ID> build
```

Then install the built `Bloom.app` with `xcrun devicectl device install app --device <DEVICE_ID> <path to Bloom.app>`, or simply press **▶ Run** in Xcode with your Personal Team chosen (and don't commit that change). Free signing expires after **7 days**; run it again to renew.

## How sign-in and sync work

- **Sign-in:** Google through Supabase, using PKCE in `ASWebAuthenticationSession`. The redirect is `bloom://auth-callback`, the same one the Capacitor app uses (already allowed in Supabase). Tokens are kept in the Keychain and refreshed automatically. See `Bloom/Cloud/SupabaseAuth.swift`.
- **Reading:** `bloom_gardens` (the document and its revision). A new account gets the same first garden the web would create.
- **Saving:** every change is one BloomCore `GardenEdit`. Changes are queued and saved shortly after through the RPC `save_bloom_garden(garden_user_id, garden_document, expected_revision)`.
- **Conflicts:** if the web saved meanwhile, the RPC answers `garden_revision_conflict`. The app then re-reads the garden, replays its own unsaved edits on top, and saves again (up to 3 tries). If that still fails, it keeps the changes on the phone and shows **Retry**; it never overwrites the cloud silently.
- **Web-only fields** (materials, team garden and so on) are kept exactly as they were, because BloomCore edits the JSON in place.
- **Coming back to the app** re-reads the garden, so changes made on the web show up.
- **Kept per device, not shared:** the theme look and Light / Dark, exactly as on the web.

## Features

- **Today:** blocks in the order chosen in You → Home (shared with the web's home page).
- **Planting:** the idea, then Bloom's AI suggestion, a breakdown into small steps (the live site's `/api/suggest` and `/api/breakdown`, falling back to built-in rules offline), or your own step, then a reminder.
- **Reminders:** real iPhone notifications, planned by BloomCore's `planNotifications`. Tapping one opens its idea.
- **Idea pages:** a timeline, open steps, rename / bloom / let go / keep growing, and the full-screen bloom moment.
- **You:** profile and photo, Today's blocks, four themes, notifications, the morning note, Garden sounds, AI credits, add the demo, start over.

## Rules

- Never commit `native/Config.xcconfig`, signing changes (team or bundle ID), keys or `.env.local`.
- Gaegu only for big titles; SF Pro for everything else.
- Flowers need room: they never touch an edge.
- Actions are clear buttons.
