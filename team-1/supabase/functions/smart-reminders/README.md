# Smart Reminders

Session-bound Expo device registration, account preferences, and scheduled
item-specific delivery use the active-household contract. Settings → Nudges
loads and saves Smart Reminders for the signed-in account. Legacy repeating
digests are cancelled at startup and never count as Smart Reminders consent.

## Behavior

- Disabled by default. Legacy daily-nudge settings do not opt anyone in.
- Threshold: the final 20% of each item's set shelf life, measured in the account's
  local calendar days from `created_at` (date added) to `best_by`. Remaining days
  must be at most 20% of that span: 5 days allows 1 day left, 10 allows 2, and 20
  allows 4. Do not round the threshold up; spans shorter than 5 days qualify on
  the best-before day. Same-day or reversed spans also qualify only on that day.
  Items already inside the window qualify; expired dates do not.
- Deliver at the account's chosen hour/minute in its IANA time zone. The job runs
  every five minutes and catches up within the same local day after an outage.
- Items added or given a new expiry after today's chosen time wait until the next
  delivery time. `expiry_changed_at` is managed by a trigger, not supplied by the client.
- Resolve the recipient's active household, including food added by housemates.
- One logical event per user, item ID and expiry date; target the user's registered
  devices at enqueue time. New devices do not replay past alerts.
- Re-read preferences, current item status/date, membership and auth-session validity
  immediately before each push. Cancellation before any send can qualify again;
  accepted, failed or uncertain sends are not reset as new events for the same target.
- No eligible items means no notification.
- When all fridge ingredients for a built-in recipe are present, suggest a recipe
  that uses the alert item: **Make Green Pasta** / **With Spinach and Milk
  expiring soon!** Only ingredients inside their own 20% shelf-life window appear
  in that copy.
  Pantry staples use the recipe screen's existing assumptions. Prefer recipes using
  more expiring ingredients, then more fridge ingredients, then catalogue order.
- The app and worker share `mobile/src/data/recipeCatalogue.json`; suggestions use
  existing recipe IDs and instructions without calling the AI recipe service.
  If no complete match exists, retain the named-item reminder and recorded expiry.
- Recipe payloads include `recipeId`, `ingredientIds`, and `/quest/<recipeId>` as
  their destination. Taps refresh inventory and open only known item/recipe routes in the active fridge;
  resolved items, edited expiry dates and other households return to My Fridge.
  Delivery is still per item/expiry, so different items can suggest the same dish.

An account uses the time zone of its most recently foregrounded registered device.
Spring DST gaps shift forward; repeated fall times use the standard-time occurrence.
The database tests cover both cases.

## Registration and preferences

`mobile/src/lib/smartReminders.ts` exposes `loadSmartReminderPreferences()` and
`setSmartReminderPreferences({ enabled, hour, minute })` for the Nudges screen and onboarding.
Enabling requests OS permission, obtains an Expo token, registers the current auth
session, and saves preferences. The coordinator refreshes existing opt-ins on auth,
foreground and token changes without prompting for permission automatically.

Sign-out unregisters the current session before signing out. Revoked/deleted auth
sessions also cascade their registrations away; `not_after` is checked at delivery.
Token rotation updates the same session. RLS prevents users from inspecting other
users' registrations or preferences, and delivery RPCs are service-role only.

## Delivery outcomes

The queue claims rows with `FOR UPDATE SKIP LOCKED`. Explicit HTTP 429/5xx or
`MessageRateExceeded` rejections retry with five- then ten-minute backoff, up to
three attempts. Each attempt rechecks eligibility, and work never spills into a
different local delivery day. Invalid device tokens are retired.

Expo does not support idempotency keys. A network timeout, malformed success response,
or interrupted send is marked `unknown` rather than blindly replayed. This favors
avoiding duplicate alerts over retrying a possibly accepted request. A crash before
the send can therefore lose that alert. Provider-side duplicate delivery is still
possible and is outside this queue's control.

`accepted` means Expo returned a ticket. Receipts are checked after fifteen minutes;
`provider_delivered` means Expo reports handoff to APNs/FCM, not proof that the phone
displayed it. Unresolved tickets expire to `unknown` after 24 hours. Receipt updates
must match the current ticket, and token retirement must match the token actually
sent, so delayed receipts cannot affect newer attempts or rotated tokens.

## Validation

```sh
deno test --no-lock supabase/functions/smart-reminders/
deno check --no-lock supabase/functions/smart-reminders/index.ts
psql "$DISPOSABLE_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/smart-reminders.sql \
  -f supabase/tests/shelf-life-reminders.sql
```

The SQL test requires all migrations applied and a privileged connection to create
auth fixtures and switch roles. Everything in that test is rolled back. Push tests
mock HTTP and send no actual notifications.

## Deployment prerequisites

1. Apply the active-household, Smart Reminders, recipe-reminders, and shelf-life-reminders
   migrations in timestamp order. The threshold update replaces database functions;
   an existing Smart Reminders worker does not need to be redeployed for this change.
2. Deploy the `smart-reminders` Edge Function with JWT gateway verification disabled;
   its POST handler validates `x-reminder-secret` against the existing scheduled-job
   secret in `private.app_config`. Never expose that secret in the app.
3. Configure native APNs/FCM credentials and an EAS project ID. The app reads
   `extra.eas.projectId`, `Constants.easConfig.projectId`, or
   `EXPO_PUBLIC_EAS_PROJECT_ID`. Optionally set server-only `EXPO_ACCESS_TOKEN` if
   Expo push security is enabled. These values are not provisioned by this PR.
4. Release the app and verify opt-in, closed-app delivery,
   sign-out, token rotation and tapping a resolved item on a physical phone.

This PR does not deploy the database, function or phone build. With no explicit
Smart Reminders opt-in, the new worker sends nothing.

## Builds without push credentials

An EAS project ID and valid APNs/FCM credentials are required for delivery. iOS
requires a paid Apple Developer team; a Personal Team build without push signing
cannot register for remote notifications. The Nudges screen shows an unavailable
message and keeps opt-in off when no EAS project is configured. It does not fall
back to local/daily notifications. Choosing a time can still save the account's
preference while reminders are off. Email preferences are unchanged.
