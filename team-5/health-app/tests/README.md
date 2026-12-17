# Verification

Run `npm test` from `health-app/mobile`.

- `database.test.mjs`: original plan/history, ownership, idempotent logging and rewards.
- `coach-database.test.mjs`: actual SQL migrations in embedded PostgreSQL; draft/confirmation separation, ownership, atomicity, conflict detection, request limits and structured snapshots.
- `coach-history.test.mjs`: preserves confirmed receipts when refresh fails, replaces stale pending cards, and handles replay ordering.
- `coach-provider.test.mjs`: actual provider adapter and runtime contract with synthetic HTTP responses. These are not live model calls.

Use only synthetic health profiles. Typecheck/lint and Expo JS exports do not prove signed native builds work. Real cloud and browser/device results must be reported separately in ACTION_LOG.md.

- wellness-database.test.mjs: profile patches, sleep idempotence, progress ownership/version/item snapshots and clear operations; full-month pagination and Toronto DST boundaries against the real client module.
- journal-data.test.mjs: local calendar dates, leap days, current-version item counts and unstructured-plan semantics.
- locale.test.mjs: device primary language, supported-language fallback and manual overrides.

The October 9 wellness follow-up passes 74 test results. Provider tests now include strict scope decisions, fixed redirects, mixed-request routing and profile context bounds.
