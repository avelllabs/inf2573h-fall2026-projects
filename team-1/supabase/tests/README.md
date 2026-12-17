# Active household contract

`household_preferences` stores one active fridge per user. Its composite foreign key
requires that user to be a member of the selected household. Preferences are only
readable and writable by their owner; server jobs use the service role.

- Mobile: `get_active_household()` resolves the signed-in user.
- Trusted server jobs: `get_active_household(target_user_id)` resolves that user.
- `set_active_household(target_household_id)` selects an existing membership.
- `join_household(code)` adds membership and selects it atomically, including repeat joins.

The migration backfills the latest membership and initializes new accounts to their
starter fridge. If a selected membership is deleted, its preference is deleted and
the resolver falls back to the latest remaining membership (or null). Joining and
switching preserve other memberships and do not move inventory.

## Validation

Run this against a **disposable database with the preceding migrations applied**,
before applying `20261019000955_active_household.sql`:

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/active-household.sql
```

The script creates pre-upgrade fixtures, applies the migration, checks backfill,
new accounts, selection, RLS, direct-write constraints, atomic joins, service-role
resolution and membership removal, then rolls the whole transaction back. It
requires a privileged database connection that can create auth fixtures and set
`authenticated` / `service_role`. Do not run it against production.

## Deployment order

Apply the migration before releasing the updated app or deploying `recipes`,
`lifecycle`, and `weekly-recap`. All updated consumers use the same resolver and
report lookup errors instead of silently choosing a different fridge.

Apply `20261019001426_shared_fridges.sql` after the active-household migration.
It mirrors explicit selection into the old membership ordering for installed clients,
and publishes an RLS-protected inventory-version signal. The item trigger covers
insert, update, use/toss, and hard delete. The client coalesces these signals into
canonical loads and defers refreshes around pending writes.

The current UI exposes shared fridges in the **My Fridge dropdown**. Profile opens
the same dropdown. Existing food stays in its original fridge and the starter
membership remains available. Fridge invitations are separate from progress sharing.

The signed-in inventory cache is memory-only, scoped to account and household;
legacy unscoped disk data is discarded. The server selection survives relaunch.

## Shared-fridge regression suite

From the repository root, against an empty **disposable** PostgreSQL database:

```sh
SHARED_FRIDGES_TEST_DATABASE_URL=postgresql://postgres:postgres@localhost/shared_fridges \
  bash supabase/tests/test-shared-fridges.sh
```

This bootstraps only the required auth roles/schema, runs the original active-household
checks, then applies both migrations and checks legacy ordering, RLS, repeat joins,
original inventory, signup, publication membership, and every inventory change signal.
The bootstrap is never intended for a hosted Supabase project.

Client and shared server-resolver regressions:

```sh
cd mobile
bun test tests ../supabase/tests/household-resolver.test.ts
npm run typecheck
npm run lint
```

Before release, verify with two signed-in devices against the migrated backend:
share an invite, join, switch to both starter fridges, relaunch, and test add/edit/use/toss,
reconnection and foreground/manual catch-up. Also check the native keyboard, long
names, screen-reader labels, invalid codes, and offline retry in the dropdown.
