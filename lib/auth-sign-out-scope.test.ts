import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SIGN_OUT_SCOPE } from "./auth/sign-out-scope.ts";

test("sign out ends this session only (ADR-0014)", () => {
  assert.equal(SIGN_OUT_SCOPE, "local");
});

test("the logout route uses the shared scope, not a literal", () => {
  const src = readFileSync(new URL("../app/api/auth/logout/route.ts", import.meta.url), "utf8");
  assert.match(src, /signOut\(\{\s*scope:\s*SIGN_OUT_SCOPE\s*\}\)/);
  assert.doesNotMatch(src, /scope:\s*["']global["']/);
});
