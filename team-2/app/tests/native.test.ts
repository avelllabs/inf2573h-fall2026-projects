import { test } from "node:test";
import assert from "node:assert/strict";
import { authReturnPath, createLinkMemory, isNativeApp } from "../src/lib/native";

test("Google sign-in returns are handed back to the page as /?code=", () => {
  assert.equal(authReturnPath("bloom://auth-callback?code=abc123"), "/?code=abc123");
});

test("sign-in errors from the query or fragment are passed through", () => {
  assert.equal(authReturnPath("bloom://auth-callback?error=access_denied"), "/?error=access_denied");
  assert.equal(authReturnPath("bloom://auth-callback#error_description=Nope"), "/?error_description=Nope");
});

test("other links are ignored", () => {
  assert.equal(authReturnPath("https://inf2573-group-two.vercel.app/?code=abc"), null);
  assert.equal(authReturnPath("bloom://auth-callback"), null);
  assert.equal(authReturnPath("not a url"), null);
});

test("outside the iPhone app, nothing native runs", () => {
  assert.equal(isNativeApp(), false);
});

test("a sign-in link is handled once per launch, even though the page reloads after handling it", () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  const link = "bloom://auth-callback?code=abc123";
  // first page load: new link
  let memory = createLinkMemory(storage);
  assert.equal(memory.seen(link), false);
  memory.remember(link);
  // after the reload (new page, same session storage): Capacitor reports the same link again
  memory = createLinkMemory(storage);
  assert.equal(memory.seen(link), true);
  // the stored memory never contains the code itself
  assert.ok(![...store.values()].some((v) => v.includes("abc123")));
});

test("getLaunchUrl is only consulted on the first page load of an app launch", () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  assert.equal(createLinkMemory(storage).firstLoadOfLaunch(), true);
  assert.equal(createLinkMemory(storage).firstLoadOfLaunch(), false);
});
