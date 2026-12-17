import assert from "node:assert/strict";
import { test } from "node:test";
import { AnalyticsIdentity } from "../src/lib/analytics-identity";
import { authIdentity } from "../src/lib/auth-identity";

function client() {
  let distinctId = "anonymous-0";
  let userId: string | undefined;
  let consent: "granted" | "denied" | "pending" = "pending";
  let capturing = true;
  const calls: { event: string; id?: string; properties?: object }[] = [];
  return {
    calls,
    get_distinct_id: () => distinctId,
    get_property: () => userId,
    get_explicit_consent_status: () => consent,
    is_capturing: () => capturing,
    identify: (id: string, properties?: object) => { calls.push({ event: "identify", id, properties }); userId = distinctId = id; },
    reset: () => { calls.push({ event: "reset" }); distinctId = `anonymous-${calls.length}`; userId = undefined; consent = "pending"; capturing = true; },
    opt_in_capturing: () => { consent = "granted"; capturing = true; },
    opt_out_capturing: () => { consent = "denied"; capturing = false; },
  };
}

const alice = { id: "alice-uuid", email: "alice@example.test", name: "Alice" };
const bob = { id: "bob-uuid", email: "bob@example.test", name: "Bob" };

test("identifies once across repeated renders and updates only changed auth properties", () => {
  const sdk = client();
  const identity = new AnalyticsIdentity();
  identity.sync(sdk, null, "signed_out");
  identity.sync(sdk, alice, "account");
  identity.sync(sdk, { ...alice }, "account");
  assert.deepEqual(sdk.calls, [{ event: "identify", id: alice.id, properties: { email: alice.email, name: alice.name } }]);
  identity.sync(sdk, { ...alice, name: "New Google name" }, "account");
  assert.equal(sdk.calls.length, 2);
});

test("logout and direct account switching reset identity before identifying the next user", () => {
  const sdk = client();
  const identity = new AnalyticsIdentity();
  identity.sync(sdk, alice, "account");
  identity.sync(sdk, bob, "account");
  identity.sync(sdk, null, "signed_out");
  assert.deepEqual(sdk.calls.map((call) => call.event), ["identify", "reset", "identify", "reset"]);
  assert.notEqual(sdk.get_distinct_id(), bob.id);
  identity.sync(sdk, alice, "account");
  assert.equal(sdk.calls.at(-1)?.id, alice.id);
});

test("a restored authenticated session identifies immediately; demos never identify", () => {
  const sdk = client();
  const identity = new AnalyticsIdentity();
  identity.sync(sdk, null, "demo");
  assert.equal(sdk.calls.length, 0);
  identity.sync(sdk, alice, "account");
  assert.deepEqual(sdk.calls.map((call) => call.event), ["reset", "identify"]);
  // A provider remount reuses the SDK identity and does not reset a matching user.
  new AnalyticsIdentity().sync(sdk, alice, "account");
  assert.equal(sdk.calls.filter((call) => call.event === "reset").length, 1);
});

test("reset preserves denied consent and never identifies an opted-out visitor", () => {
  const sdk = client();
  const identity = new AnalyticsIdentity();
  identity.sync(sdk, alice, "account");
  sdk.opt_out_capturing();
  const result = identity.sync(sdk, bob, "account");
  assert.equal(result.canCapture, false);
  assert.equal(sdk.get_explicit_consent_status(), "denied");
  assert.equal(sdk.calls.filter((call) => call.event === "identify").length, 1);
  sdk.opt_in_capturing();
  identity.sync(sdk, bob, "account");
  assert.equal(sdk.calls.at(-1)?.id, bob.id);
});

test("reset preserves an existing consent grant", () => {
  const sdk = client();
  const identity = new AnalyticsIdentity();
  sdk.opt_in_capturing();
  identity.sync(sdk, alice, "account");
  identity.sync(sdk, null, "signed_out");
  assert.equal(sdk.get_explicit_consent_status(), "granted");
});

test("auth projection selects Google name and email without exposing other auth fields", () => {
  const user = { id: "uuid", email: "test@example.test", user_metadata: { full_name: "Google name", name: "Fallback", access_token: "secret" } };
  assert.deepEqual(authIdentity(user), { id: "uuid", email: user.email, name: "Google name" });
  assert.equal(authIdentity({ ...user, user_metadata: { full_name: "", name: "Fallback" } }).name, "Fallback");
});
