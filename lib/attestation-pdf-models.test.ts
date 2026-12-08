import { test } from "node:test";
import assert from "node:assert/strict";
import { PDF_IMPORT_MODELS, availablePdfModels, resolvePdfModel } from "./attestation-pdf-models.ts";

const none = { anthropic: false, google: false, openai: false };

test("only models whose provider has a key are offered, in preference order", () => {
  const got = availablePdfModels({ anthropic: false, google: true, openai: true }).map((m) => m.id);
  assert.deepEqual(got, ["gemini-pro", "gemini-flash", "gpt-sol", "gpt-astra"]);
  assert.deepEqual(availablePdfModels(none), []);
});

test("no id picks the first available model; none available gives null", () => {
  assert.equal(resolvePdfModel(undefined, { anthropic: true, google: true, openai: true })?.id, "claude-opus");
  assert.equal(resolvePdfModel(null, { anthropic: false, google: false, openai: true })?.id, "gpt-sol");
  assert.equal(resolvePdfModel(undefined, none), null);
});

test("an unknown id, or a model whose key is missing, is refused rather than swapped", () => {
  const keys = { anthropic: false, google: true, openai: false };
  assert.equal(resolvePdfModel("claude-opus", keys), null);
  assert.equal(resolvePdfModel("gpt-5.6-sol", keys), null); // provider id, not ours
  assert.equal(resolvePdfModel("nope", keys), null);
  assert.equal(resolvePdfModel("gemini-flash", keys)?.model, "gemini-3.8-flash");
});

test("ids are unique and every provider has at least one model", () => {
  assert.equal(new Set(PDF_IMPORT_MODELS.map((m) => m.id)).size, PDF_IMPORT_MODELS.length);
  for (const p of ["anthropic", "google", "openai"] as const) {
    assert.ok(PDF_IMPORT_MODELS.some((m) => m.provider === p), p);
  }
});
