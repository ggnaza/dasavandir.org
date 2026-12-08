---
provenance: kit-template
created: 2026-07-03
last-modified: 2026-08-13
tags: [meta, index, routing, decisions]
related: [CONVENTIONS]
---

# decisions/ — routing catalog

Decision records (`ADR-NNNN`): why we chose what. **`ADR-NNNN` is the canonical decision ID**, stable
forever; **supersession, not deletion**. Every ADR carries a mandatory `## Alternatives Considered`
field (the dead-ends ARE the value — a rejected option + why is the record's reason to exist). Entries
here carry the claim-as-carry-away **plus status**. Route by status first (don't act on a
`superseded`/`rejected` ADR), then by topic. Schema authority: `../CONVENTIONS.md`.

> **Why a decision ledger.** A non-trivial choice with its rejected alternatives written down *before*
> acting is the antidote to re-litigating settled questions and to reverse-engineering rationale after
> the fact. An ADR whose `## Alternatives Considered` was filled in afterwards is lint-incomplete.

## Entry purpose + naming

- **Purpose:** one settled decision, with the alternatives weighed and why they lost.
- **Filename:** `decisions/NNNN-<kebab-slug>.md` (zero-padded, monotonic; IDs never reused).
- **Write-discipline:** APPEND-ONLY for new ADRs; an existing ADR changes `status:` in place, never
  moves. Supersession via frontmatter (`superseded-by:` + `status: superseded`), not deletion.

## Entry SCHEMA (front-matter + body)

- Front-matter: `provenance` × `status` (`proposed` → `accepted` / `rejected` / `superseded`) ×
  `tags` × `related`. An `accepted` ADR may **not** be `provenance: llm-draft`/`llm-autonomous` — a
  human signs off before accept.
- Body: Context · Decision · **Alternatives Considered** (non-empty, authored before the work) ·
  Consequences · (optional) the work-unit (`WU-NNNN`) or open question (`OQ-NNN`) it resolves.

## Decisions (route by status, then topic)

- ⭐ `0001-role-to-course-access-via-three-link-tables.md` — **Open when:** "why not one shared
  enrollments table for all roles?" or adding/editing any code that attaches a user to a course.
  **Carry-away:** each role links through its own table (`course_creator_access` /
  `course_manager_access` / `enrollments`); a shared table breaks role visibility *silently*.
  *(status: accepted.)*

- `0002-break-rls-recursion-with-security-definer-is-admin.md` — **Open when:** touching any RLS policy
  that resolves a role, hitting `42P17` recursion, or wondering why the app reads everything via the
  service-role client. **Carry-away:** break RLS recursion with a `SECURITY DEFINER` `is_admin()`
  helper and rewrite only the 4 back-edge policies (semantically identical) — do NOT rewrite the whole
  policy graph on a live DB. *(status: accepted — applied to staging + prod, verified live.)*

- ⭐ `0003-course-phases-within-a-single-course.md` — **Open when:** working on TLA phases, group
  phase-scoping, the phased submissions queue, phase-aware reviewer routing, or "why not a separate
  course for Regional Orientation, or why not a bare smallint?" **Carry-away:** a course runs in ordered
  phases via a `course_phases` table + `lessons.phase_id` + `course_groups.phase_id` (`NULL`=untagged;
  a course with no phase rows behaves exactly as today); one group per learner per `(course, phase_id)`;
  a moderator's queue is phase-scoped with untagged lessons visible to all; reviewer attribution follows
  the assignment lesson's phase; timetable hidden pending rework. *(status: accepted.)*

- ⭐ `0004-multi-tenancy-organizations-spaces-shopify-model.md` — **Open when:** touching anything
  tenant/org-scoped, adding a new table (does it need `org_id`?), designing spaces/domains/billing, or
  asking "why not just a category column / one org per user / join-derived RLS?" **Carry-away:**
  two-level tenancy — `organizations` (billing+security boundary) + owner-named `spaces` — on the
  Shopify console/storefront model; one global identity + `org_members` (many-to-many); denormalized
  `org_id` + flat `auth_org()` RLS (NOT join-derived — avoids the ADR-0002 recursion class). Rolled out
  in phases: **0** invisible backbone (build now), **1** spaces feature (build now), **2** GTM
  domains/billing/white-label (DEFERRED → `memories/phase-2-multi-tenant-gtm-deferred.md`).
  *(status: proposed — operator agreed in principle; not yet human-signed to accepted.)*

- ⭐ `0005-space-manager-role.md` — **Open when:** touching roles/access-control, adding a course-level
  admin view (does it route through `checkCourseAccess`?), or asking "why not reuse `space_members.role`
  for space managers?" **Carry-away:** `space_manager` = admin-of-a-space, linked via a dedicated
  `space_manager_access(manager_id, space_id)` table (parallels `course_manager_access` one level up),
  NOT `space_members` (that stays learner-only). Access = course's `space_id` ∈ managed spaces, via the
  shared `checkCourseAccess` guard. Global aggregate views (submissions/learners/analytics) NOT yet
  space-scoped (slice 2) → nav is Courses-only. *(status: proposed — operator-directed; shipped to prod
  foundation.)*

- ⭐ `0006-landing-page-cms-structured-blocks.md` — **Open when:** editing the public marketing site,
  adding a landing block type, or "how is the homepage rendered?" **Carry-away:** the public homepage/
  pages/menu are DB-backed **structured blocks** (not freeform drag-drop), org-scoped, bilingual (en/hy),
  Zod-validated (`lib/landing/blocks`). Public renderer (`app/page.tsx`, `app/[slug]`) **falls back to
  `DEFAULT_HOME_BLOCKS`/`DEFAULT_MENU` when tables/rows are absent** → safe before the migration + zero
  visual regression. Admin editor at `/admin/pages`; migration `landing_pages.sql` (`pages` + `menu_items`).
  *(status: proposed — shipped to prod; homepage renders defaults until edited.)*

- ⭐ `0007-course-payments-pluggable-provider.md` — **Open when:** working on payments/checkout/
  enrolment/subscription, or "why doesn't the pay button work?" **Carry-away:** paid course → order →
  `/checkout/[orderId]` → pay → `lib/enroll.enrollUserInCourse`; gated by `PAYMENTS_MODE` env (`disabled`
  default+prod-safe / `mock` staging-only / `arca`+`stripe` future seam). Fixes the free-paid hole (paid
  was self-enrollable free). **Revises ADR-0004's catalog rule** — public/paid courses are storefront-open
  (all registered users see them), space scoping is for private/assigned content only. `courses.subscription_available`
  added for the later subscription phase. *(status: proposed — shipped to prod; PAYMENTS_MODE=disabled
  until a gateway is wired.)*

- ⭐ `0008-gnahatum-two-pass-scoring.md` — **Open when:** touching `lib/gnahatum/scorer.ts`, or asking
  "why two model calls per scan?" / "can the grader see the teacher's marks?" **Carry-away:** pass 1
  transcribes from the image knowing only question structure (never the answers); pass 2 grades the
  transcript + key + learned block and **never receives the image**. Structural independence from
  red ink; hand-graded papers become a safe gold set. `scripts/check-gnahatum-prompt.mjs` guards it.
  *(status: accepted — shipped to staging 2026-09-08.)*

- `0009-efficacy-rehost-vahe-original.md` — **Open when:** working on the Efficacy tool, its repo,
  its login, or the LMS⇄Efficacy data views. **Carry-away:** Vahe's original (React/Vite + Express)
  moves nearly unchanged into its own repo + Vercel project. Mongoose is swapped for a Supabase model
  layer in schema `efficacy_app`, login is swapped for LMS Supabase Auth, the video evaluation is
  restructured into background steps, the LMS and Efficacy integrate only through two read-only views,
  and the August rebuild is deleted after cutover.
  *(status: accepted 2026-10-15 — on condition: never write to Vahe's repo/deploy; LMS changes additive only until cutover.)*
- `0010-attestation-tests-native-questions.md` — voluntary-attestation tests as native questions in a new
  `attestation` module. **Open when:** working on `/attestation`, its tables, key import or grading.
  **Carry-away:** native markdown+KaTeX questions with optional private figure; keys imported mechanically
  from the key PDF text layer (never AI); scoring mode and points are per-question data; teachers see only
  "submitted", results go to admins + module managers. *(status: proposed 2026-11-25 — operator chose C.)*
- `0011-attestation-managers-invites-timer.md` — admin-only attestation managers panel, per-test teacher
  invitations, frozen per-attempt deadline. **Open when:** changing who can enter or take attestation tests,
  or the timer. **Carry-away:** only admins grant `ldm`; a `member` sees only tests in `attestation_invites`;
  each attempt stores `deadline_at` at start, null = untimed; inviting an email with no account creates it and emails a set-password link that lands on the tests. *(status: proposed 2026-11-28.)*
- `0012-attestation-pdf-test-import.md` — managers create a draft test from the test PDF: pages rendered in the
  browser, read by Claude in 3-page chunks, merged into the existing JSON bundle. **Open when:** changing PDF
  import, its model or prompt. **Carry-away:** AI reads questions only, never answer keys (those stay
  mechanical); uncertain and figure items land `needs_review`; result is always a draft. *(status: proposed 2026-12-08.)*

## Maintenance

APPEND-ONLY for new ADRs; existing ADRs change `status:` in place, never move (supersession via
`superseded-by:`). Adding/retiring an ADR updates this index in the SAME change. `status: accepted`
⇒ may not be `llm-draft`/`llm-autonomous`.
