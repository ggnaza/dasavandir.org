// Run: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { ANSWER_TYPES } from "./attestation-core.ts";
import {
  compareNumbers,
  IMPORT_ANSWER_TYPES,
  mergeChunks,
  missingNumbers,
  planChunks,
  toBundle,
  type ChunkResult,
  type ExtractedQuestion,
} from "./attestation-pdf-import.ts";

const q = (number: string, extra: Partial<ExtractedQuestion> = {}): ExtractedQuestion => ({
  number,
  answer_type: "single",
  prompt: `Question ${number}`,
  options: [
    { id: "1", text: "a" },
    { id: "2", text: "b" },
  ],
  match_slots: [],
  passage_ref: null,
  needs_figure: false,
  figure_description: null,
  uncertain: false,
  uncertainty_note: null,
  ...extra,
});

test("answer type list matches attestation-core", () => {
  assert.deepEqual([...IMPORT_ANSWER_TYPES], [...ANSWER_TYPES]);
});

test("planChunks: 2 main pages, neighbours as context, last chunk short", () => {
  assert.deepEqual(planChunks(5, 2), [
    { index: 0, main: [1, 2], context: [3] },
    { index: 1, main: [3, 4], context: [2, 5] },
    { index: 2, main: [5], context: [4] },
  ]);
  assert.deepEqual(planChunks(1), [{ index: 0, main: [1], context: [] }]);
  assert.deepEqual(planChunks(0), []);
});

test("compareNumbers sorts naturally, sub-questions after their parent", () => {
  const sorted = ["10", "2", "29.2", "29.1", "1", "29"].sort(compareNumbers);
  assert.deepEqual(sorted, ["1", "2", "10", "29", "29.1", "29.2"]);
});

test("missingNumbers reports gaps below the highest number", () => {
  assert.deepEqual(missingNumbers(["1", "2", "5", "5.1"]), [3, 4]);
  assert.deepEqual(missingNumbers([]), []);
});

test("merge sorts chunks by index and questions by number, answers stay empty", () => {
  const chunks: ChunkResult[] = [
    { index: 1, passages: [], questions: [q("3"), q("4")] },
    { index: 0, passages: [], questions: [q("2"), q("1")] },
  ];
  const m = mergeChunks(chunks);
  assert.deepEqual(m.questions.map((x) => x.number), ["1", "2", "3", "4"]);
  assert.ok(m.questions.every((x) => x.correct === null && !x.needs_review));
  assert.deepEqual(m.warnings, []);
});

test("a number read twice keeps both questions, renumbers the second, flags both", () => {
  const m = mergeChunks([
    { index: 0, passages: [], questions: [q("1"), q("2", { prompt: "first" })] },
    { index: 1, passages: [], questions: [q("2", { prompt: "second" }), q("2", { prompt: "third" })] },
  ]);
  assert.deepEqual(m.questions.map((x) => [x.number, x.prompt]), [["1", "Question 1"], ["2", "first"], ["2 (2)", "second"], ["2 (3)", "third"]]);
  assert.ok(m.questions.slice(1).every((x) => x.needs_review));
  assert.match(m.warnings.join(" "), /kept as 2 \(2\)/);
});

test("options printed on a question read as numeric are dropped only with a review flag", () => {
  const m = mergeChunks([
    { index: 0, passages: [], questions: [q("1", { answer_type: "numeric" }), q("2", { match_slots: [{ id: "A", text: "x" }] })] },
  ]);
  assert.deepEqual(m.questions[0]!.options, []);
  assert.match(m.questions[0]!.review_note!, /2 choices were printed/);
  assert.deepEqual(m.questions[1]!.match_slots, []);
  assert.match(m.questions[1]!.review_note!, /second list/);
});

test("a misread huge number does not explode the gap list", () => {
  const started = Date.now();
  const m = mergeChunks([{ index: 0, passages: [], questions: [q("1"), q("2"), q("99999999999999")] }]);
  assert.ok(Date.now() - started < 200);
  assert.deepEqual(m.warnings, []);
  assert.match(m.questions[2]!.review_note!, /unusual question number/);
  assert.deepEqual(missingNumbers(["1", "300"]).length, 298);
  const many = mergeChunks([{ index: 0, passages: [], questions: [q("1"), q("200")] }]);
  assert.match(many.warnings[0]!, /and 158 more$/);
});

test("the same passage ref twice in one chunk gets distinct keys and flags its questions", () => {
  const m = mergeChunks([
    {
      index: 0,
      passages: [
        { ref: "P1", label: null, body: "First passage, long enough to be a real passage text." },
        { ref: "P1", label: null, body: "Second, different passage with its own long body text here." },
      ],
      questions: [q("1", { passage_ref: "P1" })],
    },
  ]);
  assert.equal(new Set(m.passages.map((p) => p.key)).size, m.passages.length);
  assert.match(m.questions[0]!.review_note!, /ambiguous/);
});

test("numbers are normalised: trailing dot, № sign, spaces", () => {
  const m = mergeChunks([{ index: 0, passages: [], questions: [q("№ 1."), q(" 2) ")] }]);
  assert.deepEqual(m.questions.map((x) => x.number), ["1", "2"]);
});

test("figure and uncertainty become review notes", () => {
  const m = mergeChunks([
    {
      index: 0,
      passages: [],
      questions: [
        q("1", { needs_figure: true, figure_description: "circuit diagram" }),
        q("2", { uncertain: true, uncertainty_note: "faint subscript" }),
      ],
    },
  ]);
  assert.match(m.questions[0]!.review_note!, /Needs a figure: circuit diagram/);
  assert.match(m.questions[1]!.review_note!, /unsure: faint subscript/);
  assert.ok(m.questions.every((x) => x.needs_review));
});

test("passages dedupe across chunks, keep the longer reading, unused ones are dropped", () => {
  const long = "Կարդացեք տեքստը և պատասխանեք հարցերին. ".repeat(4);
  const partial = long.slice(0, 80);
  const m = mergeChunks([
    { index: 0, passages: [{ ref: "A", label: "Text 1", body: partial }], questions: [q("1", { passage_ref: "A" })] },
    {
      index: 1,
      passages: [
        { ref: "A", label: "Text 1", body: long },
        { ref: "B", label: null, body: "context-only passage nobody uses, long enough to count" },
      ],
      questions: [q("2", { passage_ref: "A" })],
    },
  ]);
  assert.equal(m.passages.length, 1);
  assert.equal(m.passages[0]!.body, long);
  assert.equal(m.questions[0]!.passage_key, m.questions[1]!.passage_key);
});

test("unknown passage refs, missing options and odd types are flagged, not fatal", () => {
  const m = mergeChunks([
    {
      index: 0,
      passages: [],
      questions: [
        q("1", { passage_ref: "nope" }),
        q("2", { options: [{ id: "1", text: "only one" }] }),
        q("3", { answer_type: "essay" as never }),
        q("4", { answer_type: "numeric", options: [] }),
      ],
    },
  ]);
  const [a, b, c, d] = m.questions;
  assert.equal(a!.passage_key, null);
  assert.match(a!.review_note!, /passage that was not read/);
  assert.match(b!.review_note!, /fewer than 2 options/);
  assert.equal(c!.answer_type, "single");
  assert.match(c!.review_note!, /unknown answer type/);
  assert.deepEqual(d!.options, []);
  assert.equal(d!.needs_review, false);
});

test("gaps in numbering are reported", () => {
  const m = mergeChunks([{ index: 0, passages: [], questions: [q("1"), q("4")] }]);
  assert.match(m.warnings.join(" "), /numbers 2, 3/);
});

// bundleSchema itself imports through "@/" paths node --test cannot resolve; the shape it
// requires is asserted field by field here and exercised for real by the import route.
test("toBundle output has the import route's shape and limits", () => {
  const m = mergeChunks([
    {
      index: 0,
      passages: [{ ref: "P", label: "Text", body: "A shared passage." }],
      questions: [
        q("1", { passage_ref: "P" }),
        q("2", { answer_type: "match", match_slots: [{ id: "A", text: "x" }], options: [{ id: "1", text: "y" }] }),
        q("3", { answer_type: "numeric", needs_figure: true }),
        q("4", { prompt: "x".repeat(25000) }),
      ],
    },
  ]);
  const bundle = toBundle({ subject: " Ֆիզիկա ", title: "Ֆիզիկա · 2025", year: "" }, m);
  assert.equal(bundle.passages.length, 1);
  assert.equal(bundle.questions[0]!.passage_key, bundle.passages[0]!.key);
  assert.ok(bundle.passages[0]!.key.length <= 50);
  assert.deepEqual(bundle.questions.map((x) => x.position), [0, 1, 2, 3]);
  assert.ok(bundle.questions.every((x) => x.correct === null && x.points === 1 && x.scoring === "all_or_nothing"));
  assert.deepEqual(bundle.questions[1]!.match_slots, [{ id: "A", text: "x" }]);
  assert.equal(bundle.test.subject, "Ֆիզիկա");
  assert.equal(bundle.test.year, null);
  assert.equal(bundle.questions[3]!.prompt.length, 20000);
  assert.equal(bundle.questions[3]!.needs_review, true);
});
