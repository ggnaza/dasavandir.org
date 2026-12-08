import { test } from "node:test";
import assert from "node:assert/strict";
import { toOpenAIStrictSchema } from "./openai-strict-schema.ts";

test("converts Gemini-dialect schemas to OpenAI strict mode", () => {
  const out = toOpenAIStrictSchema({
    type: "OBJECT",
    properties: {
      a: { type: "STRING" },
      b: { type: "STRING", nullable: true },
      c: { type: "ARRAY", items: { type: "OBJECT", properties: { x: { type: "BOOLEAN" } }, required: ["x"] } },
      d: { type: "STRING", enum: ["p", "q"] },
      opt: { type: "NUMBER" },
    },
    required: ["a", "b", "c", "d"],
  });
  assert.deepEqual(out, {
    type: "object",
    properties: {
      a: { type: "string" },
      b: { type: ["string", "null"] },
      c: { type: "array", items: { type: "object", properties: { x: { type: "boolean" } }, required: ["x"], additionalProperties: false } },
      d: { type: "string", enum: ["p", "q"] },
      opt: { type: ["number", "null"] },
    },
    required: ["a", "b", "c", "d", "opt"],
    additionalProperties: false,
  });
});
