---
provenance: llm-draft
status: proposed
template-version: 1.0.0
created: 2026-12-08
last-modified: 2026-12-08
work-unit: null
supersedes: []
superseded-by: null
related: [0011-attestation-managers-invites-timer, 0012-attestation-pdf-test-import]
tags: [attestation, invitations, roster, import, xlsx, google-sheets]
---

# ADR-0013 — Bulk invite teachers from a roster (Google Sheet link, Excel/CSV file, or paste)

## Context
Operator (2026-12-08): "bulk invite, where we can copy or import a google sheet link or excel file, with
names, emails and subjects", so that each teacher gets an email to create an account, then sees their tests
and starts when ready, knowing the time allowed before starting.

ADR-0011 already provides: emailed invitations that create accounts, per-test invitations, the tests page,
and a start screen that states the duration with the clock starting on "Start". What is missing is the
roster: today a manager picks subjects once and pastes emails, so a list where each teacher has their own
subject(s) needs one paste per subject, and names are never recorded.

## Decision
1. **One roster shape, three sources.** Columns: name, email, subject(s). Headers are recognised in
   Armenian, English and Russian (e.g. Անուն/Name/Имя, Էլ. փոստ/Email/Почта, Առարկա/Subject/Предмет); with
   no header row the email column is detected by content. Several subjects per cell are split on `,` `;` `/`
   or new lines.
   - **Paste**: text copied from Google Sheets / Excel (tab-separated) or CSV.
   - **File**: `.xlsx`, `.xls`, `.csv`, parsed **in the browser** with the `xlsx` package already in the
     project (first sheet).
   - **Google Sheet link**: a manager-only route extracts the spreadsheet id (and `gid`) from the link and
     fetches `https://docs.google.com/spreadsheets/d/<id>/export?format=csv&gid=<gid>` — the URL is rebuilt
     from the id, never fetched as given (no SSRF). Works when the sheet is shared "anyone with the link";
     otherwise the error says to share it that way or download it as Excel.
2. **Pure parser + matcher** (`lib/attestation-roster.ts`, unit-tested): rows → `{name, email, subjects}`;
   subjects matched to **published** tests by normalised subject (case, spaces, punctuation; exact match
   first, then a unique prefix/containment match), never fuzzy-guessed between two tests. Duplicate emails
   merge their subjects. Every row gets a status: ready / bad email / unknown subject / no subject.
3. **Preview before sending.** The manager sees every row with its matched subjects and problems, and only
   ready rows are invited. A row's subject can also be left blank and filled by a "subjects for rows without
   one" picker (the existing chips).
4. **Server: one invite path.** `POST /api/attestation/takers` accepts `rows: [{email, name, test_ids}]`
   (≤ 25 rows a request; the browser sends batches in sequence and shows progress) besides the old
   `{emails, test_ids}` body, which becomes rows with the same tests. Per-row tests, per-row email listing
   only that teacher's subjects, all ADR-0011 rules kept (managers skipped, 10-minute resend cooldown,
   300 new accounts/manager/day, member row rewritten).
5. **Names.** A new account gets the roster name (`user_metadata.full_name`, so `ensureProfile` writes it);
   an existing profile with an empty name gets it filled. An existing name is never overwritten.
6. **Time stated in the email too.** The invitation lists each subject with its time limit when one is set
   ("Ֆիզիկա — 90 րոպե"), in addition to the start screen (ADR-0011 §3).

## Alternatives Considered
- **Google Sheets API with OAuth / a service account.** Rejected: needs a Google Cloud credential and consent
  flow for a one-off list; the public CSV export plus "or upload Excel" covers it.
- **Parse Excel on the server.** Rejected: the file would have to be uploaded (size limits, middleware), and
  the browser already has everything needed; only the Sheet link needs the server (CORS).
- **Fetch any pasted URL server-side.** Rejected: SSRF; only a Google Sheets id is accepted.
- **Fuzzy subject matching (edit distance).** Rejected: a wrong match sends a teacher the wrong test with an
  email; an unknown subject is shown for the manager to fix instead.
- **A separate bulk endpoint/table of pending invitations.** Rejected: duplicates ADR-0011's rules; one path
  keeps resend/limit/manager behaviour identical.
- **Send everything in one request.** Rejected: 50-new-accounts and 60 s limits per request; batching in the
  browser keeps each call small and shows progress.

## Known limits
- `xlsx` 0.18.5 (npm) has published advisories for crafted files (prototype pollution, ReDoS). Parsing runs in
  the manager's own browser on a file they chose, not on the server, which bounds the impact. Upgrading to the
  SheetJS CDN build is TRACKED separately (it is a project-wide dependency).
- A private Google Sheet cannot be read by link; the manager downloads it as Excel instead.

## Consequences
- No migration. Old paste-emails flow unchanged in behaviour.

## Review dispositions (independent review, 2026-12-08)
- R1 major, substring matching sent the wrong test as Ready ("Կենսաքիմիա" → Քիմիա) — FIXED: approximate
  matches on whole words / word prefixes only, shown in blue as "Check: read X → Y" and named in the confirm. Tested.
- R2 major, a quoted cell after ", " split and dropped a subject — FIXED (quote opens after whitespace; rows with
  more cells than the header are not ready). Tested.
- R3 minor, separator guessed from `;` inside quoted cells — FIXED (quotes skipped; Sheet export forced to `,`). Tested.
- R4 major-ish, no header + unknown subjects → defaults applied silently — FIXED: the leftover text column is the
  subject column and its values are reported as unknown. Tested.
- R5 minor, roster names written onto managers'/admins' empty names — FIXED: only teachers invited in that request.
- R6/R7 minor, "Name of school"/"Test date" read as columns; header words read from data rows — FIXED. Tested.
- R8 minor, stale preview (paste on blur, defaults carried over, re-send after success) — FIXED: explicit
  "Preview pasted rows", defaults reset per list, preview cleared after sending.
- R9 minor, sheet body read fully before the size check — FIXED: capped stream read.
- Nits: xlsx row numbers (blank rows kept), duplicate React keys, workbook parsed past the cap (`sheetRows`),
  CSV codepage hint — FIXED.
- Discoveries (pre-existing, not changed): daily account quota spent when creation then fails; "already invited"
  list can include recently-sent addresses — TRACKED; `xlsx` advisories — TRACKED (Known limits).
