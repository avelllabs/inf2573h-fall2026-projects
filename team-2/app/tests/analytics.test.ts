import assert from "node:assert/strict";
import { test } from "node:test";
import { analyticsPath, demoAnalyticsPath, sanitizeAnalyticsEvent } from "../src/lib/analytics";

test("pageviews remove query strings, referrers, participant content, and account identifiers", () => {
  const event = sanitizeAnalyticsEvent({ uuid: "event-id", event: "$pageview", $set: { email: "private@example.test" }, properties: {
    token: "phc_project", distinct_id: "anonymous-id", page_path: "/today", session_mode: "demo",
    $current_url: "https://bloom.example/today?code=oauth-secret#access_token=secret",
    $referrer: "https://example.test/?email=private@example.test", idea: "Private participant idea", user_id: "account-id",
  } });
  assert.deepEqual(event?.properties, {
    token: "phc_project", distinct_id: "anonymous-id", page_path: "/today", $pathname: "/today",
    session_mode: "demo", $current_url: "https://bloom.example/today",
  });
  assert.equal(event?.$set, undefined);
});

test("idea routes are grouped without exposing idea ids or unknown paths", () => {
  assert.equal(analyticsPath("/garden/private-idea-id"), "/garden/:idea");
  assert.equal(analyticsPath("/unexpected/private-person-name"), "/other");
});

test("unknown events and ineligible recordings are rejected", () => {
  assert.equal(sanitizeAnalyticsEvent({ uuid: "event-id", event: "unknown_event", properties: { idea: "private" } }), null);
  assert.equal(sanitizeAnalyticsEvent({ uuid: "event-id", event: "$snapshot", properties: {} }), null);
});

test("identify preserves the anonymous link and only the requested person properties", () => {
  const result = sanitizeAnalyticsEvent({ uuid: "identify-id", event: "$identify", properties: {
    token: "phc_project", distinct_id: "supabase-uuid", $anon_distinct_id: "anonymous-id",
    $process_person_profile: true, access_token: "secret-access", refresh_token: "secret-refresh",
    $set: { email: "test@example.test", name: "Fallback name", password: "secret-password" },
  }, $set: { name: "Google name", user_metadata: { access_token: "secret-metadata" } } });
  assert.equal(result?.properties.distinct_id, "supabase-uuid");
  assert.equal(result?.properties.$anon_distinct_id, "anonymous-id");
  assert.equal(result?.properties.$process_person_profile, true);
  assert.deepEqual(result?.$set, { email: "test@example.test", name: "Google name" });
  assert.doesNotMatch(JSON.stringify(result), /secret-|user_metadata|password/);
});

test("same-user metadata updates preserve the SDK set event without leaking extra properties", () => {
  const result = sanitizeAnalyticsEvent({ uuid: "set-id", event: "$set", properties: {
    token: "phc_project", distinct_id: "supabase-uuid", $set: { email: "new@example.test", name: "Updated", refresh_token: "secret" },
  } });
  assert.deepEqual(result?.$set, { email: "new@example.test", name: "Updated" });
  assert.equal(result?.properties.$set, undefined);
});


test("the study participant answer passes only as a boolean person property", () => {
  const set = (value: unknown) => sanitizeAnalyticsEvent({ uuid: "set-id", event: "$set", properties: {
    token: "phc_project", distinct_id: "supabase-uuid", $set: { study_participant: value, participant_code: "P01" },
  } })?.$set;
  assert.deepEqual(set(true), { study_participant: true });
  assert.deepEqual(set(false), { study_participant: false });
  assert.deepEqual(set("yes"), {});
  assert.deepEqual(set(1), {});
});

test("virtual demo URLs keep their prefix and redact private paths and URL parameters", () => {
  assert.equal(demoAnalyticsPath("/today"), "/demo");
  assert.equal(demoAnalyticsPath("/new"), "/demo/new");
  assert.equal(demoAnalyticsPath("/garden/private-id"), "/demo/garden/:idea");
  assert.equal(analyticsPath("/demo/private-path"), "/demo/other");
  assert.equal(analyticsPath("/demo/demo/private-path"), "/demo/other");
  const result = sanitizeAnalyticsEvent({ uuid: "demo-event", event: "$pageview", properties: {
    page_path: "/demo/garden/private-id", session_mode: "demo",
    $current_url: "https://bloom.example/demo/garden/private-id?token=secret#private",
  } });
  assert.deepEqual(result?.properties, {
    page_path: "/demo/garden/:idea", $pathname: "/demo/garden/:idea", session_mode: "demo",
    $current_url: "https://bloom.example/demo/garden/:idea",
  });
});

test("new pages since the redesign get their own redacted names instead of /other", () => {
  assert.equal(analyticsPath("/welcome"), "/welcome");
  assert.equal(analyticsPath("/privacy"), "/privacy");
  assert.equal(analyticsPath("/oauth/consent"), "/oauth/consent");
  assert.equal(analyticsPath("/join"), "/join");
  assert.equal(demoAnalyticsPath("/welcome"), "/demo/welcome");
});
