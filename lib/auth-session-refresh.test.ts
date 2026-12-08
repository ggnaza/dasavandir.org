import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shouldRefreshSession } from "./auth/session-refresh.ts";

const session = ["sb-abc-auth-token.0", "sb-abc-auth-token.1"];

test("public pages refresh the session when one exists (no lost rotated refresh token)", () => {
  assert.equal(shouldRefreshSession("/", session), true);
  assert.equal(shouldRefreshSession("/courses/123", session), true);
  assert.equal(shouldRefreshSession("/checkout/9", session), true);
});

test("anonymous public pages, API routes and assets skip the auth round-trip", () => {
  assert.equal(shouldRefreshSession("/", []), false);
  assert.equal(shouldRefreshSession("/courses/123", ["other"]), false);
  assert.equal(shouldRefreshSession("/api/attestation/takers", session), false);
  assert.equal(shouldRefreshSession("/_next/data/x.json", session), false);
  assert.equal(shouldRefreshSession("/auth/callback", session), false);
  assert.equal(shouldRefreshSession("/auth/set-password", session), false);
});

test("protected areas and the auth pages always run it (unchanged)", () => {
  for (const p of ["/admin", "/learn/x", "/efficacy", "/gnahatum/a", "/attestation/manage", "/auth/login", "/auth/signup"]) {
    assert.equal(shouldRefreshSession(p, []), true, p);
  }
});

test("the middleware uses the shared rule", () => {
  const src = readFileSync(new URL("../middleware.ts", import.meta.url), "utf8");
  assert.match(src, /shouldRefreshSession\(/);
});
