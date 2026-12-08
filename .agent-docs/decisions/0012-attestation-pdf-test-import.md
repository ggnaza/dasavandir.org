---
provenance: llm-draft
status: proposed
template-version: 1.0.0
created: 2026-12-08
last-modified: 2026-12-08
work-unit: null
supersedes: []
superseded-by: null
related: [0010-attestation-tests-native-questions, 0011-attestation-managers-invites-timer, attestation-tests-recreatability-audit-2026-11]
tags: [attestation, import, ai, pdf, claude]
---

# ADR-0012 — Import a new attestation test straight from its PDF

## Context
ADR-0010 made the JSON bundle the only way to create a whole test; the bundles were produced offline by
agents reading page images. Managers (operator request, 2026-12-08) need to add new tests themselves from the
test PDF, without a developer. The audit showed two hard facts this must respect:
1. The Armenian PDFs use ArmSCII-8 font encoding — the text layer is garbage for questions; page **images**
   are what has to be read (the audit read images at 110 dpi).
2. AI-read **answer keys** were wrong 8 times; the key PDF's text layer is exact. Keys stay mechanical.

Platform limits: Vercel request bodies ≤ 4.5 MB, functions ≤ 300 s (`maxDuration = 300`). A 60-question test
transcribed in one model call takes longer than that.

## Decision
1. **Questions only, never answers.** The AI step transcribes questions, options, passages and answer types.
   `correct` is always empty; the manager then uses the existing mechanical key importer (ADR-0010 §5).
2. **Pages rendered in the browser** with the pdf.js already shipped for the PDF viewer, as JPEG images (≤ 1 MB
   each), so the garbled text layer is never used and no request carries the whole PDF. Pages travel as
   **multipart** files: `middleware.ts` rejects JSON bodies over 1 MB (multipart is exempt), and 4 pages × 1 MB stay
   under Vercel's 4.5 MB request limit.
3. **Chunked, client-driven extraction.** The browser sends 2 "main" pages plus the page before and after as
   *context only* to `POST /api/attestation/import/pdf-pages`. The model returns only questions that start on a
   main page (passages it needs may come from context pages). Chunks run 3 at a time; a failed chunk is retried
   once automatically and can be retried by hand. The SDK call has 1 retry and a 270 s timeout (inside the route's
   300 s), and the browser's Stop aborts the model stream.
4. **Model**: `claude-opus-5-5` (project default for new Claude code), structured output (Zod schema → JSON
   schema), streamed, `max_tokens` 32000. Effort `medium`. A refusal, truncation or any other non-`end_turn` stop
   fails that chunk visibly and is not retried automatically.
5. **Pure merge** (`lib/attestation-pdf-import.ts`, unit-tested): dedupe passages and questions across chunks,
   natural-sort by number, report numbering gaps, flag items. Output is the existing `bundleSchema`, imported
   through the existing `/api/attestation/import` — one create path, still a **draft**.
6. **Everything AI-read is reviewable**: items the model marks uncertain, items that need a figure, and
   duplicate numbers land `needs_review = true` with a note; publishing is already blocked until they are cleared
   and every key is set. The preview screen says plainly that the text must be checked against the PDF.
7. Managers only; per-manager rate limit of 300 chunk calls a day (one 20-page test = 10 calls).
8. **Nothing printed is dropped silently.** A number read twice keeps both questions (the later one renumbered
   "N (2)"), choices removed because of the answer type are noted, and both cases are marked for review. The
   prompt tells the model not to copy answer marks (ticks, circles, highlighted choices) from a marked-up copy.

## Alternatives Considered
- **Send the whole PDF as a `document` block in one call.** Rejected: over 4.5 MB bodies for larger PDFs, over
  300 s for 60 questions, and the model would also see the ArmSCII text layer, which is wrong text.
- **Background job / Batches API.** Rejected for now: needs job storage and polling for a task that finishes in a
  few minutes when chunked; batch latency (up to 24 h) is poor UX.
- **Server-side page rendering.** Rejected: needs a native canvas in the Vercel function; the browser already has pdf.js.
- **Let the AI fill answer keys too.** Rejected by audit evidence (ADR-0010).
- **Mechanical text-layer parsing of questions.** Rejected: ArmSCII-8 text layer, formulas and layouts make it
  unreliable; no decoder exists in the repo.
- **Auto-cropping figures.** Deferred: flag the question with a description; the manager uploads the figure in
  the existing question editor.
- **Server-side refusal `fallbacks`.** Not used: the installed SDK (0.94) does not type the parameter; a refusal
  surfaces as a chunk error the manager can retry. Revisit on an SDK upgrade.

## Known limits
- A passage printed more than one page before its questions is not seen by that chunk. If the model still sets
  `passage_ref`, the question is flagged; if it does not, the passage is lost silently — the review against the
  PDF has to catch it.
- Passage dedupe merges readings when one is a ≥ 40-character prefix of the other; two genuinely different
  passages sharing a long opening would be merged.
- The rate limit falls back to a per-instance in-memory counter when Upstash is not configured.

## Review dispositions (independent review, 2026-12-08)
- Body over 4.5 MB (major) — FIXED: multipart JPEG files, 1 MB/page cap on both sides.
- Options dropped silently on numeric/short_text (major) — FIXED: review note + flag, tested.
- Huge misread number hangs the gap loop (major) — FIXED: numbers > 500 excluded and flagged, gap list capped, tested.
- Create stuck on network error — FIXED (try/catch, back to review).
- Cost: Stop not passed to the SDK, retries outliving 300 s, refusal auto-retried — FIXED (signal, maxRetries 1,
  270 s timeout, non-end_turn stops not retryable, 504 not retried). Upstash presence — TRACKED: check on deploy.
- Duplicate passage refs in one chunk collide — FIXED (generated keys, ambiguity flagged, tested). Prefix dedupe
  and far passages — WONTFIX for now, listed under Known limits. Label from the shorter reading — FIXED.
- Duplicate numbers drop questions — FIXED (kept and renumbered, tested). Number trim after cut — FIXED.
- Client: stale plan list after a failed re-render, beforeunload `returnValue`, page/canvas/doc memory, subject
  `maxLength` — FIXED. No Stop during rendering; "Failed (200)" race after Stop — WONTFIX (cosmetic).
- Markdown `img` allowed by the sanitiser in AI text — DEFER: same sanitiser renders all test text; change it
  separately if needed.
- Answer marks on a marked-up PDF copied into options — FIXED in the prompt; still part of the human review.
- ADR call count wrong — FIXED. `tsconfig.tsbuildinfo` — not committed.

## Consequences
- Needs `ANTHROPIC_API_KEY` on the deployment (already used by other AI features).
- Cost per 20-page test ≈ ESTIMATED[$0.5…$2] (images + overlap + output); not yet MEASURED.
- No migration. No change to the key path, grading or publishing rules.
