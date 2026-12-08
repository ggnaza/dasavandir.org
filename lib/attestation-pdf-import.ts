/**
 * Import a test from its PDF (ADR-0012) — pure planning and merging. No I/O, so it
 * runs under `node --test` and in the browser.
 *
 * The browser renders the PDF's pages to images and sends them in small chunks to
 * the extraction route; each chunk returns the questions that START on its main
 * pages. This module plans those chunks and merges what comes back into the
 * existing JSON bundle shape, flagging anything a person must check.
 *
 * Answers are never read here: `correct` is always null. The key comes from the
 * mechanical key importer (ADR-0010).
 */
// Type-only import keeps this file loadable by `node --test` without a bundler.
import type { AnswerType } from "./attestation-core";

// Same list as ANSWER_TYPES in attestation-core; `satisfies` + the test keep them in step.
export const IMPORT_ANSWER_TYPES = ["single", "multi", "order", "match", "numeric", "short_text"] as const satisfies readonly AnswerType[];

/** Main pages per chunk. Two keeps one model call well inside the 300 s function limit. */
export const PAGES_PER_CHUNK = 2;
export const MAX_PDF_PAGES = 80;

export interface ChunkPlan {
  index: number;
  /** 1-based pages whose questions this chunk must return. */
  main: number[];
  /** 1-based neighbouring pages, sent only so text that crosses a page break can be read. */
  context: number[];
}

export function planChunks(pageCount: number, size = PAGES_PER_CHUNK): ChunkPlan[] {
  if (!Number.isInteger(pageCount) || pageCount < 1) return [];
  const step = Math.max(1, Math.floor(size));
  const plans: ChunkPlan[] = [];
  for (let first = 1; first <= pageCount; first += step) {
    const last = Math.min(pageCount, first + step - 1);
    const main = Array.from({ length: last - first + 1 }, (_, i) => first + i);
    const context = [first - 1, last + 1].filter((p) => p >= 1 && p <= pageCount);
    plans.push({ index: plans.length, main, context });
  }
  return plans;
}

export interface ExtractedChoice {
  id: string;
  text: string;
}

export interface ExtractedPassage {
  ref: string;
  label: string | null;
  body: string;
}

export interface ExtractedQuestion {
  number: string;
  answer_type: AnswerType;
  prompt: string;
  options: ExtractedChoice[];
  match_slots: ExtractedChoice[];
  passage_ref: string | null;
  needs_figure: boolean;
  figure_description: string | null;
  uncertain: boolean;
  uncertainty_note: string | null;
}

export interface ChunkResult {
  index: number;
  passages: ExtractedPassage[];
  questions: ExtractedQuestion[];
}

export interface MergedQuestion {
  number: string;
  answer_type: AnswerType;
  prompt: string;
  options: ExtractedChoice[];
  match_slots: ExtractedChoice[];
  passage_key: string | null;
  correct: null;
  points: number;
  scoring: "all_or_nothing";
  needs_review: boolean;
  review_note: string | null;
}

export interface MergedPassage {
  key: string;
  label: string | null;
  body: string;
}

export interface MergeResult {
  passages: MergedPassage[];
  questions: MergedQuestion[];
  /** Whole-test notes for the person importing (gaps, duplicates). */
  warnings: string[];
}

// Limits mirror bundleSchema, so a merged result always imports.
const LIMITS = { prompt: 20000, choiceText: 5000, choiceId: 20, choices: 40, passage: 50000, label: 200, note: 2000, number: 14 }; // number: 20 in the schema, minus room for a " (2)" suffix

const squash = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();

/** "2" < "10" < "29.1" < "29.2". Non-numeric parts compare as text. */
export function compareNumbers(a: string, b: string): number {
  const pa = a.split(/(\d+)/).filter(Boolean);
  const pb = b.split(/(\d+)/).filter(Boolean);
  for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
    const x = pa[i]!;
    const y = pb[i]!;
    const nx = /^\d+$/.test(x);
    const ny = /^\d+$/.test(y);
    if (nx && ny && Number(x) !== Number(y)) return Number(x) - Number(y);
    if (nx !== ny) return nx ? -1 : 1;
    if (!nx && x !== y) return x < y ? -1 : 1;
  }
  return pa.length - pb.length;
}

/** Highest question number treated as part of the sequence; larger ones are misreads (years, codes). */
export const MAX_SEQUENCE_NUMBER = 500;

/** Whole numbers below the highest one found that no question carries. */
export function missingNumbers(numbers: string[]): number[] {
  const whole = new Set<number>();
  for (const n of numbers) {
    const m = /^(\d+)/.exec(n.trim());
    if (m && Number(m[1]) <= MAX_SEQUENCE_NUMBER) whole.add(Number(m[1]));
  }
  if (whole.size === 0) return [];
  const max = Math.max(...Array.from(whole));
  const gaps: number[] = [];
  for (let i = 1; i <= max; i++) if (!whole.has(i)) gaps.push(i);
  return gaps;
}

function clip(s: string, max: number, notes: string[], what: string): string {
  if (s.length <= max) return s;
  notes.push(`${what} was longer than ${max} characters and was cut`);
  return s.slice(0, max);
}

function cleanChoices(list: ExtractedChoice[], notes: string[], what: string): ExtractedChoice[] {
  const out: ExtractedChoice[] = [];
  const seen = new Set<string>();
  for (const c of list.slice(0, LIMITS.choices)) {
    const id = c.id.trim().slice(0, LIMITS.choiceId);
    if (!id) {
      notes.push(`an ${what} had no label`);
      continue;
    }
    if (seen.has(id)) notes.push(`${what} label "${id}" appears twice`);
    seen.add(id);
    out.push({ id, text: clip(c.text, LIMITS.choiceText, notes, `${what} ${id}`) });
  }
  if (list.length > LIMITS.choices) notes.push(`more than ${LIMITS.choices} ${what}s; the rest were dropped`);
  return out;
}

/**
 * Merge chunk results into bundle-ready passages and questions.
 * Chunks may arrive in any order; they are processed by `index`.
 */
export function mergeChunks(chunks: ChunkResult[]): MergeResult {
  const warnings: string[] = [];
  const passages: MergedPassage[] = [];
  const bySquashed = new Map<string, MergedPassage>();

  // A passage read twice (once as context, once as main) keeps one copy: the longer reading.
  // Keys are generated, never taken from the model's ref, so they are always unique.
  const addPassage = (p: ExtractedPassage, chunk: number, i: number): string => {
    const body = p.body.slice(0, LIMITS.passage);
    const key = `c${chunk}-p${i}`;
    const s = squash(body);
    const exact = bySquashed.get(s);
    if (exact) return exact.key;
    for (const existing of passages) {
      const e = squash(existing.body);
      const shorter = Math.min(e.length, s.length);
      if (shorter >= 40 && (e.startsWith(s) || s.startsWith(e))) {
        if (s.length > e.length) {
          bySquashed.delete(e);
          existing.body = body;
          bySquashed.set(s, existing);
        }
        if (!existing.label && p.label) existing.label = p.label.slice(0, LIMITS.label);
        return existing.key;
      }
    }
    const merged: MergedPassage = { key, label: p.label ? p.label.slice(0, LIMITS.label) : null, body };
    passages.push(merged);
    bySquashed.set(s, merged);
    return key;
  };

  const questions: MergedQuestion[] = [];
  const byNumber = new Map<string, MergedQuestion>();

  for (const chunk of [...chunks].sort((a, b) => a.index - b.index)) {
    const refMap = new Map<string, string>();
    const dupRefs = new Set<string>();
    chunk.passages.forEach((p, i) => {
      if (refMap.has(p.ref)) dupRefs.add(p.ref);
      refMap.set(p.ref, addPassage(p, chunk.index, i));
    });

    for (const q of chunk.questions) {
      const read = q.number.trim().replace(/^№\s*/, "").replace(/[.)]+$/, "").replace(/\s+/g, " ").slice(0, LIMITS.number).trim();
      if (!read) {
        warnings.push(`A question without a number was skipped (part ${chunk.index + 1})`);
        continue;
      }
      const notes: string[] = [];
      // A number read twice (a misread, or numbering that restarts per section) keeps
      // both questions: the later one gets a suffix and both are marked for review.
      let number = read;
      const first = byNumber.get(read);
      if (first) {
        let k = 2;
        while (byNumber.has(`${read} (${k})`)) k++;
        number = `${read} (${k})`;
        first.needs_review = true;
        first.review_note = joinNotes(first.review_note, "Import: this number was read more than once; check it against the PDF");
        notes.push(`number ${read} was read more than once; renumbered ${number}`);
        warnings.push(`Question ${read} was read more than once; the extra one is kept as ${number}`);
      }
      if (/^\d+/.test(read) && Number(/^(\d+)/.exec(read)![1]) > MAX_SEQUENCE_NUMBER)
        notes.push(`unusual question number "${read}"`);
      const answer_type: AnswerType = (IMPORT_ANSWER_TYPES as readonly string[]).includes(q.answer_type) ? q.answer_type : "single";
      if (answer_type !== q.answer_type) notes.push(`unknown answer type "${String(q.answer_type)}", set to single`);

      let options = cleanChoices(q.options, notes, "option");
      let match_slots = cleanChoices(q.match_slots, notes, "match item");
      // Never drop what was printed without saying so: a choice question misread as
      // numeric would otherwise lose its options silently.
      if (answer_type === "numeric" || answer_type === "short_text") {
        if (options.length || match_slots.length)
          notes.push(`read as ${answer_type} but ${options.length + match_slots.length} choices were printed; they were removed, check the answer type`);
        options = [];
        match_slots = [];
      } else if (answer_type !== "match") {
        if (match_slots.length) notes.push(`read as ${answer_type} but a second list (${match_slots.length} items) was printed; it was removed, check the answer type`);
        match_slots = [];
      }
      if ((answer_type === "single" || answer_type === "multi" || answer_type === "order") && options.length < 2)
        notes.push("fewer than 2 options were read");
      if (answer_type === "match" && (options.length === 0 || match_slots.length === 0))
        notes.push("the matching lists were not both read");

      let passage_key: string | null = null;
      if (q.passage_ref) {
        passage_key = refMap.get(q.passage_ref) ?? null;
        if (!passage_key) notes.push(`refers to a passage that was not read ("${q.passage_ref}")`);
        else if (dupRefs.has(q.passage_ref)) notes.push("its passage reference was ambiguous; check the passage");
      }

      const prompt = clip(q.prompt, LIMITS.prompt, notes, "the question text");
      if (!prompt.trim()) notes.push("no question text was read");

      const flags: string[] = [];
      if (q.needs_figure)
        flags.push(`Needs a figure${q.figure_description ? `: ${q.figure_description}` : ""}. Upload it in the question editor`);
      if (q.uncertain) flags.push(`AI was unsure${q.uncertainty_note ? `: ${q.uncertainty_note}` : ""}`);
      if (notes.length) flags.push(`Import: ${notes.join("; ")}`);

      const merged: MergedQuestion = {
        number,
        answer_type,
        prompt,
        options,
        match_slots,
        passage_key,
        correct: null,
        points: 1,
        scoring: "all_or_nothing",
        needs_review: flags.length > 0,
        review_note: flags.length ? flags.join(". ").slice(0, LIMITS.note) : null,
      };
      byNumber.set(number, merged);
      questions.push(merged);
    }
  }

  questions.sort((a, b) => compareNumbers(a.number, b.number));

  // Drop passages no question uses (e.g. read only from a context page).
  const used = new Set(questions.map((q) => q.passage_key).filter(Boolean));
  const keptPassages = passages.filter((p) => used.has(p.key));

  const gaps = missingNumbers(questions.map((q) => q.number));
  if (gaps.length) {
    const shown = gaps.slice(0, 40).join(", ") + (gaps.length > 40 ? ` and ${gaps.length - 40} more` : "");
    warnings.push(`No question was read for number${gaps.length > 1 ? "s" : ""} ${shown}`);
  }

  return { passages: keptPassages, questions, warnings: Array.from(new Set(warnings)) };
}

function joinNotes(a: string | null, b: string): string {
  return (a ? `${a}. ${b}` : b).slice(0, LIMITS.note);
}

export interface TestMeta {
  subject: string;
  title: string;
  year?: string | null;
  source_note?: string | null;
}

/** The body for POST /api/attestation/import (bundleSchema). */
export function toBundle(meta: TestMeta, merged: MergeResult) {
  return {
    test: {
      subject: meta.subject.trim(),
      title: meta.title.trim(),
      year: meta.year?.trim() || null,
      source_note: meta.source_note ?? null,
    },
    passages: merged.passages.map((p, i) => ({ key: p.key, label: p.label, body: p.body, position: i })),
    questions: merged.questions.map((q, i) => ({ ...q, position: i })),
  };
}
