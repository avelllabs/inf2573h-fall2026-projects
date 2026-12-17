# Receipt OCR replay

FridgePal previously removed PaddleOCR, OpenCV, and the Jev review service in `532a76e4e` after that native stack did not meet the app's needs. This prototype uses Google's Latin text recognition SDK on iPhone. It sends the purchase lines to the existing `haul` function when the visible receipt balances. Ambiguous and partial reads go through the image route. [ML Kit iOS documentation](https://developers.google.com/ml-kit/vision/text-recognition/v2/ios)

Gemini uses the existing server-side `GEMINI_API_KEY`. Clear text starts with the configured lighter Gemini model (default `gemini-flash-lite-latest`). ML Kit runs locally with its bundled model. The pinned SDK supports physical iPhones and lacks an Apple Silicon simulator slice, so the dependency is opt-in. To enable it, generate iOS from the `mobile/` directory and build for a device.

```sh
FRIDGEPAL_MLKIT_RECEIPTS=1 npx expo prebuild --platform ios
FRIDGEPAL_MLKIT_RECEIPTS=1 npx expo run:ios --device
```

If the generated project already has Pods from an image-only build, run `FRIDGEPAL_MLKIT_RECEIPTS=1 pod install` in its generated `ios/` directory. An Edge Function built from this branch accepts both request formats. Its image-only predecessors return `bad_image` for text, which the prototype retries with the image. Android, web, and iOS builds without the pod use the image route.

## Capture device OCR samples

From the repository root, generate the synthetic fixtures in a temporary directory. The fixtures add a long receipt, repeats, a blurred receipt, and a crop to the existing answer-key cases. The generator also prepares the 1,024 px JPEGs used to approximate the current image path.

```sh
replay_dir=$(mktemp -d)
python3 -B supabase/evals/haul/native/prepare.py "$replay_dir"
cp supabase/evals/haul/native/{Replay.swift,setup.rb} "$replay_dir/"
cp mobile/modules/receipt-text/ios/ReceiptTextReader.swift "$replay_dir/"
```

In the temporary directory, set `REPLAY_BUNDLE_ID` to a unique development bundle ID. CocoaPods supplies the `xcodeproj` Ruby gem. Set `REPLAY_APPLE_TEAM` and `REPLAY_DEVICE` for your development team and paired iPhone.

```sh
ruby setup.rb
pod install
xcodebuild -workspace ReceiptReplay.xcworkspace -scheme ReceiptReplay \
  -configuration Release -destination 'generic/platform=iOS' -derivedDataPath build \
  -allowProvisioningUpdates DEVELOPMENT_TEAM="$REPLAY_APPLE_TEAM" IPHONEOS_DEPLOYMENT_TARGET=16.4
xcrun devicectl device install app --device "$REPLAY_DEVICE" \
  build/Build/Products/Release-iphoneos/ReceiptReplay.app
xcrun devicectl device process launch --device "$REPLAY_DEVICE" --console \
  "$REPLAY_BUNDLE_ID" > phone.log
```

Wait for `RECEIPT_REPLAY_DONE` in the log, then stop the console session and copy the measurements. Keep logs and receipts out of Git.

```sh
xcrun devicectl device copy from --device "$REPLAY_DEVICE" \
  --domain-type appDataContainer --domain-identifier "$REPLAY_BUNDLE_ID" \
  --source Documents/receipt-replay.json --destination receipt-replay.json
```

## Compare the routes with Gemini

From the repository root, supply an ignored env file with `GEMINI_API_KEY`. Run against the same Gemini client, model defaults, schema, and cleanup as the app. Tracing is disabled for the replay. The last argument sets the number of device passes to compare. To use the same model on both routes, set `GEMINI_FALLBACK_MODEL` to the same value as `GEMINI_MODEL` for the replay.

```sh
deno run -A --no-lock --env-file="$gemini_env_file" supabase/evals/haul/replay.ts \
  "$replay_dir" "$replay_dir/receipt-replay.json" "$replay_dir/results.jsonl" 2
```

Each row records the iPhone OCR time, image baseline, chosen route, model results, and estimated OCR-to-list time. For an OCR rejection, the estimate adds the device OCR time to the paired image time. For a model rejection, it also adds the text request time. Production authentication, photo storage, camera capture, and review animation are outside this replay. Check quantities manually for repeats because the existing scorer matches individual receipt lines and Gemini may combine purchases into one row.
