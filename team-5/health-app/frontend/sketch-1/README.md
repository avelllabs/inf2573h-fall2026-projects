# Gym Buddy — sketch 1

A dependency-free, browser-based prototype for the team's first sessions with real people. It tests one decision: **when time changes, can someone understand, adapt, and own their next gym plan?** The study protocol and strategy critique live in `docs/eddie/sketch-1.md`.

## Run

Open `index.html` in a modern browser. No build step, dependency installation, API key, server, or account is needed. All assets are local.

Alternatively, serve the repository with an existing static server. For example, **if Python is installed**, from the repository root:

```sh
python -m http.server 8765 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8765/health-app/frontend/sketch-1/`. The server is for local preview only.

## Included flow

- Begin with a fixed synthetic 45-minute strength plan and a fictional meeting-ran-late scenario.
- Choose available time, a focus, and usual/gentle preference. These are scenario controls, not a personal health profile.
- Preview a deterministic candidate. The active plan stays unchanged. A comparison, sample blocks, and explicit reasons connect the proposal to the inputs actually used.
- Edit the candidate duration or focus. A manual duration can exceed the available-time input, which remains intact; the explanation visibly identifies the mismatch. This supports testing whether a user notices, corrects, or accepts it.
- Apply, keep the current plan, choose rest, or undo. Undo restores the preceding active plan, including its steps. Changing context invalidates the old preview, without altering the active plan.
- Optionally record confidence, fit, and reasons after a decision. Both ratings must be selected to save a reflection; declining the whole reflection is allowed.
- Opt into a synthetic meal reminder and report whether it helps or adds work. The card starts hidden. No calories, macros, nutrition prescriptions, or medical personalization.
- Simulate completed/skipped logging and start another sample day without a penalty. These buttons never claim to record actual exercise.

## Session data

The event array exists only in memory. There is no fetch, analytics SDK, cookie, local storage, or backend. Page reload and **Reset and clear session** discard it. Reset cannot erase a file someone has already exported.

The deliberate **Export session JSON** button downloads the current session with:

- `schemaVersion`, prototype/synthetic flags, and measurement limits;
- events containing `type`, `elapsedMs` since page load/reset, sample `scenario`, and current `context`;
- proposal snapshots, manual edits, decision IDs and actions, restorations, chosen plans, self-reported confidence/fit and selected reasons, and optional meal-reminder reactions where relevant;
- explicitly simulated sample-outcome records.

No participant identity, health measurement, free-text input, wall-clock timestamp, device fingerprint, or persistent identifier is collected. A session still contains someone's choices; explain the local export to participants before retaining or sharing it.

Event elapsed times can help reconstruct the interface sequence. They **cannot measure** time saved against someone's usual process, real workout completion, longitudinal adherence, health benefit, causal improvement, or the proposed north-star metric. A facilitator must separately observe hesitation, ask what explanations meant, and compare against a separately observed baseline using the study protocol. A small prototype session supplies directional evidence, not validated outcome claims.

## Scope and limits

This is a scripted interaction sketch, not an AI coach or exercise prescription. Exercise blocks and timings are synthetic fixtures; no intensity, load, progression, readiness, or medical suitability is calculated. The gentle input reserves an extra pause (2 minutes in a 20-minute plan, 4 in longer plans), reduces activity-block time accordingly, and updates the displayed descriptions and explanation. Focus chooses a fixture set; duration determines the number and allocation of blocks. The outcome controls simulate a logging flow, not a workout history.

There are no integrations, accounts, backend contracts, loading requests, nutrition calculations, notifications, streaks, or production error-recovery claims. The existing project scaffold and any teammate's sketch remain separate.

## Verification checklist

Use the browser to verify these behaviors before facilitating a session:

1. Start at the 45-minute baseline, preview 20 minutes, and verify active stays 45 until **Use this plan**.
2. Change context after a preview: the old proposal disappears and active stays unchanged.
3. Edit a candidate to 60 minutes while available time is 20; verify the explicit 40-minute mismatch, then apply or reject it.
4. Apply, choose rest, and undo twice; verify the earlier plans and steps return in order. Keeping current must not modify active.
5. Save optional ratings/reasons. Verify the form distinguishes confidence from fit and only saves once per decision.
6. Toggle the optional meal card, report both reactions, and hide it.
7. Log a simulated skip, start the next sample day, and verify the baseline and neutral language. The old simulated entry remains until reset/reload.
8. Export JSON, inspect its events, and reset; the event count, outcomes, active plan, and inputs must start fresh.
9. Check keyboard operation, announced status, focus movement, and a narrow viewport. No horizontal scrolling should be necessary.

This checklist describes intended checks; it does not itself claim that a browser, screen reader, or participant study has run. Record actual verification in the project action log.
