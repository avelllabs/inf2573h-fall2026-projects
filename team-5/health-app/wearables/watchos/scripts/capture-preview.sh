#!/usr/bin/env bash
set -euo pipefail

# CI-only fixture: install the real compiled app and seed its existing local archive.
# Never download a runtime, request sensor access, or modify app behavior for a screenshot.
app_path=${1:?Pass the built watch simulator .app path}
output_dir=${2:?Pass the preview artifact directory}
bundle_id=com.eddie.form.watchkitapp
mkdir -p "$output_dir"

cat > "$output_dir/README.txt" <<'TEXT'
Native watchOS simulator preview with synthetic local workout data.
The fixture is sample practice: 5 manually counted repetitions toward a target of 8.
Heart-rate collection is disabled; no BPM, zone reading, account credential, or real health data is injected.
A screenshot proves rendered simulator UI, not physical-watch, sensor, or paired-phone acceptance.
TEXT

xcrun simctl list devices available --json > "$output_dir/available-devices.json"
python3 - "$output_dir" <<'PY'
import json
import pathlib
import re
import sys

output = pathlib.Path(sys.argv[1])
inventory = json.loads((output / "available-devices.json").read_text())
candidates = []
for runtime, devices in inventory.get("devices", {}).items():
    if ".watchOS-" not in runtime:
        continue
    version = tuple(int(n) for n in re.findall(r"\d+", runtime.rsplit("watchOS-", 1)[1]))
    for device in devices:
        if not device.get("isAvailable", False):
            continue
        size = re.search(r"(\d+)mm", device.get("name", ""))
        candidates.append((version, int(size.group(1)) if size else 999, runtime, device))

# Use the smallest existing device on the newest available runtime. No setup/download.
if candidates:
    newest = max(item[0] for item in candidates)
    _, _, runtime, device = min((item for item in candidates if item[0] == newest), key=lambda item: item[1])
    (output / "selected-device.json").write_text(json.dumps({"runtime": runtime, **device}, indent=2) + "\n")
    (output / "selected-device.txt").write_text(device["udid"] + "\n" + device["state"] + "\n")
PY

if [[ ! -f "$output_dir/selected-device.txt" ]]; then
  reason="Skipped native screenshot: this runner has no existing available watchOS simulator device. No runtime was downloaded."
  printf '%s\n' "$reason" | tee "$output_dir/status.txt"
  printf '::notice::%s\n' "$reason"
  if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then printf '\n%s\n' "$reason" >> "$GITHUB_STEP_SUMMARY"; fi
  if [[ -n "${GITHUB_OUTPUT:-}" ]]; then printf 'status=skipped\n' >> "$GITHUB_OUTPUT"; fi
  exit 0
fi

if [[ ! -d "$app_path" ]]; then
  printf 'Built simulator application was not found: %s\n' "$app_path" >&2
  exit 1
fi
device_id=$(sed -n '1p' "$output_dir/selected-device.txt")
device_state=$(sed -n '2p' "$output_dir/selected-device.txt")
booted_here=false
cleanup() {
  if [[ "$booted_here" == true ]]; then xcrun simctl shutdown "$device_id" >/dev/null 2>&1 || true; fi
}
trap cleanup EXIT
if [[ "$device_state" != Booted ]]; then
  xcrun simctl boot "$device_id"
  booted_here=true
fi
xcrun simctl bootstatus "$device_id" -b
xcrun simctl install "$device_id" "$app_path"
container_path=$(xcrun simctl get_app_container "$device_id" "$bundle_id" data)

# ArchiveDisk reads Library/Application Support/FormeWatch/workout.json before starting.
python3 - "$container_path" <<'PY'
import json
import pathlib
import sys
import time

now = int(time.time() * 1000)
exercise_id = "preview-squat"
sets = [{"id": f"preview-set-{i}", "kind": "working", "reps": 8,
         "weightKg": None, "durationSeconds": None, "restSeconds": 45,
         "completed": False, "load": None} for i in range(1, 4)]
plan = {"schemaVersion": 1, "kind": "plan",
        "ownerId": "10000000-0000-4000-8000-000000000001",
        "pairingId": "20000000-0000-4000-8000-000000000002",
        "sessionId": "30000000-0000-4000-8000-000000000003",
        "title": "Sample workout",
        "exercises": [{"id": exercise_id, "exerciseId": None, "catalogVersion": None,
                       "name": "Bodyweight squat", "trainingMode": "strength", "note": "Synthetic preview",
                       "activeSeconds": 65, "energyReferenceId": None, "sets": sets}]}
key = f"{exercise_id}/preview-set-1"
draft = {"plan": plan, "demo": True, "heartRateEnabled": False, "phase": "active",
         "startedAtMs": now - 65000, "finishedAtMs": None, "activeMs": 65000,
         "lastTickMs": now, "selectedExercise": 0, "rest": None,
         "exerciseActiveMs": {exercise_id: 65000}, "lastCompleted": None,
         "frozenResultJSON": None, "cloudConfirmed": False,
         "manualRepCounts": {key: 5}, "repTargets": {key: 8}, "maximumHeartRate": None}
archive = {"schemaVersion": 1, "draft": draft, "revokedPairings": [], "consumedSessions": []}
path = pathlib.Path(sys.argv[1]) / "Library" / "Application Support" / "FormeWatch" / "workout.json"
path.parent.mkdir(parents=True, exist_ok=True)
path.write_text(json.dumps(archive, separators=(",", ":")), encoding="utf-8")
PY

xcrun simctl launch "$device_id" "$bundle_id"
sleep 3
xcrun simctl io "$device_id" screenshot "$output_dir/active-5-of-8.png"
printf 'Captured real SwiftUI simulator rendering from synthetic practice data; no heart-rate measurement.\n' > "$output_dir/status.txt"
if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  printf '\nNative watchOS screenshot: `forme-watch-native-preview/active-5-of-8.png`. Synthetic practice: 5 counted / 8 target, heart rate off. Inspect the artifact before claiming visual acceptance.\n' >> "$GITHUB_STEP_SUMMARY"
fi
if [[ -n "${GITHUB_OUTPUT:-}" ]]; then printf 'status=captured\n' >> "$GITHUB_OUTPUT"; fi
