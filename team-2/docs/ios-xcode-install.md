# Bloom on iPhone (free Xcode install)

The iPhone app is a native shell around the live site, https://inf2573-group-two.vercel.app. It uses Capacitor, and the Xcode project is in `app/ios`. Everything Bloom does on the web works the same in the app: Google sign-in, the demo garden, AI suggestions and PostHog. A change merged into `main` reaches every phone the next time Bloom opens, with no reinstall.

Using Claude Code? Give it [`iphone-setup-with-claude.md`](iphone-setup-with-claude.md) and it does these steps for you, stopping whenever it needs your Apple ID, your password or your phone.

We install with **free Apple IDs**, so there's no TestFlight and no $99 fee. That comes with Apple's limits:

| Limit | What it means for us |
| --- | --- |
| About 3 iPhones per Apple ID | 4 Apple IDs × 3 = 12 phones |
| The app stops opening after **7 days** | Plug the phone in and press Run again every week. It takes a minute, and gardens stay saved. |
| The phone must be plugged into the Mac to install | Testers bring their phone to one of us |
| No Sign in with Apple | We use Google sign-in and the demo garden |

## Who installs which phones

Four of us have a Mac. Each one signs with **their own** Apple ID and installs on their own phone plus up to 2 testers' phones. A group member without a Mac counts as one of those phones.

| Mac owner (Apple ID) | Bundle ID | Phone 1 | Phone 2 | Phone 3 | Last installed |
| --- | --- | --- | --- | --- | --- |
| | `ca.inf2573.bloom.<name>` | own phone | | | |
| | `ca.inf2573.bloom.<name>` | own phone | | | |
| | `ca.inf2573.bloom.<name>` | own phone | | | |
| | `ca.inf2573.bloom.<name>` | own phone | | | |

## One-time setup for the whole team (done once)

In Supabase, go to **Authentication → URL Configuration → Redirect URLs** and add:

```text
bloom://auth-callback
```

Without it, Google sign-in in the app finishes in Safari instead of returning to Bloom. The web redirect stays as it is.

## One-time setup on each Mac

1. Install **Xcode** from the Mac App Store (free, about 10 GB) and open it once to finish installing.
2. Install **Node.js 20 or newer** from https://nodejs.org.
3. Get the code and prepare the iOS project:

   ```bash
   git clone https://github.com/kehansun/inf2573-group-two.git
   ```

   ```bash
   cd inf2573-group-two/app && npm ci && npx cap sync ios
   ```

4. Open the project in Xcode:

   ```bash
   npx cap open ios
   ```

5. In Xcode, go to **Settings → Accounts → +** and sign in with your Apple ID.
6. In the left panel, click **App**, then the **App** target, then **Signing & Capabilities**:
   - Tick **Automatically manage signing**.
   - **Team:** choose *Your Name (Personal Team)*.
   - **Bundle Identifier:** change it to `ca.inf2573.bloom.<yourname>`, for example `ca.inf2573.bloom.kehan`. Each person needs a different one.
   - Don't commit this change. Run `git checkout ios/App/App.xcodeproj/project.pbxproj` before pulling.

## Installing on a phone

1. Plug the iPhone into the Mac with a cable, unlock it and tap **Trust This Computer**.
2. On the iPhone, open **Settings → Privacy & Security → Developer Mode**, turn it on and restart. This only has to be done once per phone.
3. In Xcode, pick the iPhone in the device menu at the top, then press **▶ Run**. The first build takes a few minutes.
4. The first time, the iPhone says the developer is untrusted. Open **Settings → General → VPN & Device Management**, tap your Apple ID, then tap **Trust**.
5. Open Bloom on the phone, then check that:
   - **Continue with Google** opens a Google sheet and comes back signed in
   - **Try the demo garden** works
   - turning on notifications shows the iPhone permission prompt

You can try Bloom without a phone too: choose an **iPhone simulator** in the device menu and press **Run**.

## Every week (before the 7 days run out)

Plug each phone in and press **▶ Run** again. The garden is stored in the cloud (or is a demo), so nothing is lost. If Bloom already won't open, the same step fixes it.

## When the code changes

- **Web changes** (screens, text, features): merge to `main`. Vercel deploys them and the app shows them next time it opens. No reinstall.
- **iPhone shell changes** (anything under `app/ios`, `capacitor.config.ts` or a new Capacitor plugin): `git pull`, then `npm ci && npx cap sync ios`, then **Run** again on each phone.

## How it fits together

| Piece | File |
| --- | --- |
| App settings (name, live site URL) | `app/capacitor.config.ts` |
| Xcode project, icon, permission text, `bloom://` link | `app/ios/App/App/Info.plist` and `Assets.xcassets` |
| Google sign-in in a Safari sheet, notifications, notification taps | `app/src/lib/native.ts` |
| "No internet" page | `app/ios-shell/index.html` |

In PostHog, filter by the event property **`app_platform`**: `ios-app` for iPhone app testers and `web` for browser testers.

## If something goes wrong

- **"Untrusted Developer":** do step 4 under "Installing on a phone".
- **"Unable to install… maximum number of apps/devices":** that Apple ID is full. Use another member's Mac or Apple ID.
- **Google sign-in ends in Safari or shows an error:** check that `bloom://auth-callback` is in the Supabase redirect URLs.
- **White screen or "Bloom needs the internet":** check the phone's connection, and open https://inf2573-group-two.vercel.app in Safari to make sure the site is up.
