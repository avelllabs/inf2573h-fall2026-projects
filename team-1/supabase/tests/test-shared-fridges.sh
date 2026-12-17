#!/usr/bin/env bash
set -euo pipefail
: "${SHARED_FRIDGES_TEST_DATABASE_URL:?Set a disposable empty PostgreSQL database URL}"
psql "$SHARED_FRIDGES_TEST_DATABASE_URL" -X -v ON_ERROR_STOP=1 \
  -f supabase/tests/shared-fridges-bootstrap.sql \
  -f supabase/migrations/20261008224832_init_fridge_schema.sql \
  -f supabase/migrations/20261008224857_move_rls_helpers_to_private_schema.sql \
  -f supabase/migrations/20261008234306_gamification_household_shopping.sql \
  -f supabase/tests/active-household.sql \
  -f supabase/tests/shared-fridges-before.sql \
  -f supabase/migrations/20261019000955_active_household.sql \
  -f supabase/migrations/20261019001426_shared_fridges.sql \
  -f supabase/tests/shared-fridges.sql
