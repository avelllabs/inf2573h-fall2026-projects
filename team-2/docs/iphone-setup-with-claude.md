# Install Bloom on my iPhone (instructions for Claude)

> **For group mates:** open Claude Code on your Mac (the desktop app's Code tab, or `claude` in Terminal), then paste everything below the line, or attach this file and say "Follow these instructions." Claude does the technical parts and stops whenever it needs you: your Apple ID, your Mac password, a licence, or something on the phone.
>
> **Updated Nov 14:** this now installs the **new native Bloom app** (SwiftUI, in `native/`). It's a real iPhone app: the screens are built into it, with Google sign-in, AI planting, reminder notifications and your garden synced with the website. The older website-in-a-shell version (`app/ios`) still works; see `docs/ios-xcode-install.md`.

---

Please set up the **Bloom** native iPhone app on this Mac and install it on my iPhone for free with Xcode. Work step by step, tell me what you're doing in plain language, and **stop and tell me exactly what to do** whenever a step needs me.

## About the app
- Repository: `https://github.com/kehansun/inf2573-group-two` (public), branch `main`. The project's own guide is `docs/ios-native.md`.
- It's a SwiftUI app in `native/` (Xcode project `native/Bloom.xcodeproj`, scheme `Bloom`), iOS 17 or later, with no third-party packages and no npm.
- It shares my garden with the website through Supabase. Google sign-in uses the redirect `bloom://auth-callback`, which is already allowed.
- It installs with a **free Apple ID**, so there's no TestFlight. The app stops opening after 7 days until it's run from Xcode again.

## Rules
- Don't type my passwords or Apple ID, accept licences or agreements for me, or approve anything on my phone. Tell me what to tap and wait.
- Don't commit, push or change anything on GitHub, Vercel or Supabase. This is install-only.
- Don't use `sudo` yourself. If a command needs it, give it to me to run.
- My signing settings (team and bundle ID) are personal. Never commit them. Pass them on the `xcodebuild` command line rather than editing the project file.
- `native/Config.xcconfig` (step 3) must **never** be committed. It's already in `native/.gitignore`.
- Don't put the project in an iCloud Drive folder (`~/Library/Mobile Documents/…`). Use `~/Developer/inf2573-group-two`.

## Steps

### 1. Check this Mac
Check `git --version`, `xcode-select -p` and `xcodebuild -version`.
- **No full Xcode** (only Command Line Tools): open the Mac App Store page for Xcode (`open "macappstore://apps.apple.com/app/xcode/id497799835"`) and ask me to install it, open it once, and accept the licence myself.
- **Xcode installed but `xcode-select` points at CommandLineTools:** give me `sudo xcode-select -s /Applications/Xcode.app/Contents/Developer` to run.
- Check that an iOS platform is installed (`xcodebuild -showsdks | grep -i ios`). If not, ask me to add it in Xcode → Settings → Components.

### 2. Get the code
```bash
mkdir -p ~/Developer && cd ~/Developer && git clone https://github.com/kehansun/inf2573-group-two.git
```
If the folder already exists, run `git pull` on `main` instead. Don't delete anything.

### 3. Turn on Google sign-in (Config.xcconfig)
The app needs two **public** Supabase values: the project host and the **publishable** key, which the website already ships to every visitor.
1. Download `https://inf2573-group-two.vercel.app/` and its `/_next/static/…js` files.
2. Find the host (`<20 letters>.supabase.co`) and the key (`sb_publishable_…`).
3. Write them to `native/Config.xcconfig` in this format, based on `native/Config.example.xcconfig`:
   ```
   SUPABASE_HOST = xxxxxxxxxxxxxxxxxxxx.supabase.co
   SUPABASE_KEY = sb_publishable_...
   ```
4. Check `git check-ignore native/Config.xcconfig` says it's ignored.

Never use or ask for any secret or `service_role` key. If the values can't be found, skip this step: the app still installs with the demo garden only. Then tell me.

### 4. My Apple ID in Xcode (needs me)
Run `open ~/Developer/inf2573-group-two/native/Bloom.xcodeproj`, then ask me to:
1. Go to **Xcode → Settings → Apple Accounts (Accounts) → +** and sign in with my Apple ID.
2. Click my **Personal Team**, then **Manage Certificates… → + → Apple Development**, and close the window. This prevents a "Missing private key" signing error.

Then find my **Team ID**: ask me to read it in Xcode (Settings → Accounts → my team), or find it in `security find-identity -v -p codesigning` (the 10-character code in brackets). Pick a **unique bundle ID** for me: `ca.inf2573.bloom.native.<my first name in lowercase>`. Each group member needs a different one; `ca.inf2573.bloom.native` is taken by Kehan.

### 5. Get my iPhone ready (needs me)
Ask me to:
1. Plug my iPhone into the Mac with a cable, unlock it and tap **Trust This Computer**.
2. Turn on **Settings → Privacy & Security → Developer Mode** and restart the phone (one time only).

Then find the phone with `xcrun devicectl list devices` (note its identifier) and `xcrun xctrace list devices` (note its UDID for `xcodebuild`).

### 6. Build and install
Build signed for my phone, passing my team and bundle ID on the command line so the project file isn't changed:
```bash
cd ~/Developer/inf2573-group-two/native && xcodebuild -project Bloom.xcodeproj -scheme Bloom -configuration Debug -destination 'id=<PHONE_UDID>' -derivedDataPath ~/Developer/bloom-native-build -allowProvisioningUpdates DEVELOPMENT_TEAM=<TEAM_ID> PRODUCT_BUNDLE_IDENTIFIER=ca.inf2573.bloom.native.<name> build
```
Then install and launch:
```bash
xcrun devicectl device install app --device <DEVICE_ID> ~/Developer/bloom-native-build/Build/Products/Debug-iphoneos/Bloom.app
```
```bash
xcrun devicectl device process launch --device <DEVICE_ID> ca.inf2573.bloom.native.<name>
```
- **Signing error about a certificate or "Missing private key":** go back to step 4.2.
- **"Maximum number of apps/devices":** a free Apple ID can only have a few apps and phones. Tell me so I can remove an old test app or use another group member's Mac.
- **Launch fails with "untrusted developer" or "not trusted":** ask me to open **Settings → General → VPN & Device Management**, tap my Apple ID, then **Trust**. Then launch again.
- **"Device locked":** ask me to unlock the phone and try again.
- If the command-line build keeps failing, fall back to Xcode: select the **Bloom** target → **Signing & Capabilities**, tick **Automatically manage signing**, choose my Personal Team, set the bundle ID, pick my iPhone at the top and press **▶ Run**. Remind me not to commit that change.

### 7. Check it works (ask me to look at the phone)
- The app icon is Bloom's lily. The first screen shows three drawn flowers, **Continue with Google** and **Try the demo garden**.
- **Continue with Google** opens a Google sheet. After I approve, I see **my garden, the same as on the website**.
- Ticking a step on the phone and then reloading the website shows the change there.
- **+** plants an idea with an AI-suggested step. Setting a reminder asks to allow notifications.
- To just look around: **Try the demo garden** (nothing is saved).

### 8. Before you finish, tell me
- Every **7 days**: plug the phone in and run step 6 again (or press ▶ Run in Xcode). My garden lives in the cloud, so nothing is lost.
- This app does **not** update by itself: when the team merges changes to `native/`, run `git pull`, then step 6 again.
- Without an iPhone, I can use Bloom at https://inf2573-group-two.vercel.app.
