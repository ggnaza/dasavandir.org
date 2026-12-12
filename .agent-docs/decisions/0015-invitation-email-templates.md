# ADR-0015 — Editable invitation emails (block builder)

Status: Accepted (design reviewed before implementation — see "Review")
Date: 2026-12-11

## Context

The operator asked for "a section to customize invitation text and formatting with rich text, images,
building blocks — something like Mailchimp", for both LMS course invitations and attestation test
invitations.

Today every invitation email is a hard-coded HTML string:

| Email | Built by | Sent from | Recipient state |
|---|---|---|---|
| Course invitation (not yet a user) | `invitationEmail` in `lib/email.ts` | `POST /api/invitations/invite` | no account; link = signup |
| Course enrollment notice | `enrollmentEmail` in `lib/email.ts` | `POST /api/admin/learners/bulk` (enroll) | has account; link = course |
| Attestation test invitation | `attestationInviteEmail` in `lib/attestation-invite-email.ts` | `POST /api/attestation/takers` | new account (set-password link) **or** existing account (tests page link) |

Out of this ADR (not invitations to a course or test): activation, platform invite-link (admin creates
user), moderator-added, lesson/reminder/announcement/verdict/DM emails. They keep their hard-coded HTML
(DEFER — same machinery can take them later by adding a kind).

## Decision

### 1. A template is a list of blocks plus a subject, stored per kind and optionally per course

Table `email_templates`:
`id uuid pk, kind text, course_id uuid null → courses(id) on delete cascade, subject text,
design jsonb, updated_by uuid null, updated_at timestamptz`.
A generated `scope` column (`coalesce(course_id::text,'global')`) with unique `(kind, scope)` — one
global row per kind, one override per course, upsert-friendly on any Postgres version. RLS enabled with **no policies** — only the service role reads/writes (all access goes through
our API routes, which do the authorization).

Kinds: `course_invite`, `course_enrolled`, `attestation_invite`.

Resolution at send time: course override → global row → built-in default (code). The built-in defaults
are written *as block designs* and rendered by the same renderer, so there is one render path; a missing
or invalid stored design falls back to the default (sending never breaks because of a bad template).

### 2. Blocks (the "building blocks")

`design = { version: 1, settings: { background, accent }, blocks: Block[] }`, each block has `id` and
`type`:

- `header` — brand bar: text or logo image, bar colour.
- `heading` — text, alignment, colour.
- `text` — rich text (bold, italic, underline, links, colour, bulleted/numbered lists), alignment.
- `image` — uploaded or https URL, alt text, width %, optional link, alignment.
- `button` — label, URL (usually `{link}`), colour, alignment.
- `list` — the recipient's own list (attestation: their tests with time limits). Kind-specific.
- `divider`, `spacer` (height).

Every block also has `show: "all" | "new" | "existing"`. Only meaningful for `attestation_invite`, where
a new teacher needs "create your password" and an existing one needs "sign in"; the editor shows the
control only for that kind. This replaces the code's `newAccount` branch, so one template covers both.

Limits (validated by zod on save): ≤ 60 blocks, text ≤ 20 000 chars per block, subject ≤ 200, design
JSON ≤ 200 KB.

### 3. Variables

Written as `{name}` in subject, headings, text, button labels/URLs, image links.

| Kind | Variables |
|---|---|
| course_invite | `{name}` `{email}` `{course}` `{link}` |
| course_enrolled | `{name}` `{email}` `{course}` `{link}` |
| attestation_invite | `{name}` `{email}` `{subjects}` `{link}` |

Unknown `{tokens}` are left as typed. An empty `{name}` becomes a per-kind fallback ("there" for the
English course emails, empty-safe greeting for Armenian).

### 4. Rendering — pure, server-side, email-safe

`lib/email-template.ts` (pure, unit-tested) turns `(design, subject, vars, audience)` into
`{subject, html}`: nested 600px tables, inline styles only, no `<style>`/scripts, web-safe font stack.

Safety:
- Rich text is sanitized with `sanitize-html` (already a dependency) to an allowlist
  (`p br strong b em i u s a ul ol li span`, `href` on `a`, `style` limited to `color` and
  `text-align`) **on save and again at render**.
- Variables are substituted **after** sanitizing, and their values are HTML-escaped (attribute-escaped
  in URLs), so a learner's name like `<img onerror>` is inert.
- URLs (button, image, image link, text links after substitution) must be `https:`, `http:` or `mailto:`;
  anything else (e.g. `javascript:`) is dropped. Colours must match `#rgb`/`#rrggbb`.
- The preview the editor shows is the **server's** render (`POST /api/email-templates/preview`),
  displayed in a sandboxed `iframe srcdoc` — what you see is byte-for-byte what is sent.

### 5. Editor

One client component `components/email-templates/template-editor.tsx`, used in three places:

- `/admin/email-templates` (admin): global course invite + course enrolled templates.
- `/admin/courses/[id]/invitations` → "Customize email" (anyone with course access via
  `checkCourseAccess`): per-course override of course invite / enrolled; "Use default" deletes it.
- `/attestation/manage` → "Invitation email" panel (attestation managers): the attestation template.

Layout: block list on the left (add from a palette, drag to reorder with the existing `@dnd-kit`,
duplicate, delete), properties of the selected block, live preview on the right (desktop/mobile width
toggle). Rich text uses the existing Tiptap packages (StarterKit + Underline + Link + Color/TextStyle +
TextAlign). Variable chips insert `{token}` at the cursor. "Send test to me" emails the current user a
render with sample values (rate-limited 20/h). "Reset to default".

### 6. API (`/api/email-templates`)

- `GET ?kind&course_id` → `{stored, design, subject, isDefault, variables}`.
- `PUT {kind, course_id?, subject, design}` → validate + sanitize + upsert.
- `DELETE ?kind&course_id` → drop the override/global row (falls back).
- `POST /preview` → render with sample vars (no DB write).
- `POST /test` → render + send to the caller's own profile email.
- `POST /upload` → image to public `site` bucket under `email/`; JPEG/PNG/GIF/WebP ≤ 5 MB (no SVG:
  email clients don't show it and a public SVG can run script when opened directly).

Authorization (one helper `canEditTemplate(kind, courseId)`):
- `attestation_invite` → attestation manager (`getAttestationUser` + `denyUnlessManager`); no course_id.
- course kinds with `course_id` → `checkCourseAccess` (admin/creator/manager/space manager of it).
- course kinds without `course_id` → admin only.
- upload → anyone allowed by any of the above.

### 7. Wiring the senders

Each sender loads the template once per request (`loadTemplate(admin, kind, courseId)`) then renders
per recipient. `course_enrolled` in bulk enroll uses the course override for that course.
`attestation_invite`: `{subjects}` = comma list of the recipient's tests (with "— N րոպե"), `list` block
= the same as bullets, audience = new/existing.

## Alternatives Considered

1. **Unlayer / react-email-editor (hosted drag-and-drop).** Most Mailchimp-like out of the box. Rejected:
   loads the editor from Unlayer's servers (designs and uploaded images pass through a third party),
   free tier shows their branding and needs a project id; paid for removal. Adds an external runtime
   dependency to an admin surface for three emails.
2. **GrapesJS + newsletter preset.** Self-hostable, powerful. Rejected: ~1 MB editor, its own component
   model and CSS-inliner to maintain, produces arbitrary HTML that we would then have to sanitize as a
   whole document — far larger attack surface than a fixed block schema; poor fit with the app's
   Tailwind admin UI.
3. **MJML / EasyEmail.** Great email output. Rejected: MJML compiler is heavy on serverless and EasyEmail
   is a large React editor with its own JSON; our fixed block set renders to tables in ~200 lines.
4. **One free-form rich-text (WYSIWYG) body per email.** Cheapest. Rejected: not "building blocks"; no
   buttons/images layout control; users paste Word/Docs HTML that renders badly in Outlook; nothing to
   keep header/footer consistent.
5. **Store rendered HTML instead of blocks.** Rejected: can't re-edit structurally, can't re-sanitize
   safely, and variable substitution in arbitrary HTML is fragile.
6. **Per-test attestation templates.** Rejected for now: one invitation email covers several tests
   (the takers route sends one email per teacher listing all their tests), so a per-test template has no
   single owner. Global attestation template only.

## Consequences

- One manual, idempotent migration (`supabase/migrations/email_templates.sql`) — operator applies it.
  Until applied, `loadTemplate` errors are treated as "no row" and the built-in defaults send, and the
  editor shows "templates table missing — apply the migration" on save.
- The built-in defaults become block designs; the sent HTML changes slightly in markup (same text,
  colours, button) — the existing attestation email tests are rewritten against the new renderer.
- `invitationEmail`/`enrollmentEmail` remain in `lib/email.ts` only for their existing (unused) single-send
  wrappers; callers move to the template path.

## Review

Independent design review (clean-context subagent, 2026-12-11) before implementation. 17 findings;
dispositions:

1. MAJOR staff can send arbitrary content from our sender — FIXED: rate limit on
   `/api/invitations/invite` (20 req/h/user), `logAudit` on save/reset (kind, course, subject, block
   count, content hash), and a fixed "Sent via Dasavandir · dasavandir.org" line the editor cannot
   remove. Restricting link hosts on course overrides — TRACKED (OQ: do we want an allowlist?).
2. MAJOR template can drop `{link}` — FIXED: the renderer always appends the link as a plain line when no
   visible button/link carries it for that audience; the editor shows a warning per audience.
3. MAJOR authorization unspecified — FIXED: one `authorizeTemplate` guards GET/PUT/DELETE/preview/test;
   `course_id` on attestation → 400 + DB CHECK; kind CHECK; EDITOR_ROLES pre-filter before
   `checkCourseAccess`; upload = EDITOR_ROLES or attestation manager, rate-limited 30/h.
4. MAJOR variables in URL fields / sanitize order — FIXED: only `{link}`/`{email}` allowed in button,
   image, logo addresses (rejected on save); rich text renders clean → fill escaped values → sanitize
   again as the final pass (scheme check sees substituted URLs). Tests cover `javascript:` and tag names.
5. MAJOR non-text props into styles — FIXED by design: every prop is a zod enum / bounded int / anchored
   hex colour.
6. MAJOR NULLS NOT DISTINCT — FIXED differently: generated `scope` column (`coalesce(course_id,'global')`)
   with a plain unique (kind, scope) — works on any PG version and with PostgREST upsert;
   `updated_by … on delete set null`.
7. MAJOR Outlook/Gmail — FIXED: bulletproof `<td bgcolor>` button, pixel `width` on images, `bgcolor`
   attributes, 600px table with max-width, render > 90 KB refused on save, plain-text alternative on
   every send (`BatchEmail.text`).
8. MINOR http images — FIXED: images https only; links https/mailto only.
9. MINOR MIME trust on upload — FIXED: `lib/image-sniff.ts` magic bytes decide type; SVG refused.
10. MINOR subject escaping — FIXED: subject not HTML-escaped, control chars stripped, capped at 200.
11. MINOR attestation `{name}` source — FIXED: roster name, else profile full_name, else empty.
12. MINOR fallbacks hide errors — FIXED: load errors logged (missing table told apart); invalid course row
    falls back to the global row before the default. Per-recipient render can't throw on validated input.
13. MINOR enrolled override only admin-triggered — FIXED in copy ("Sent when an admin enrolls…").
14. MINOR other senders — DEFER: `admin/users/create` (+`resend-invite`) send an account-setup email with a
    password link, not a course invitation; needs its own kind ("account invite"). Same machinery.
15. NIT StarterKit already has Link/Underline — FIXED (configured via StarterKit).
16. NIT test placement — FIXED (lib root, relative/npm imports).
17. NIT iframe — FIXED: `sandbox=""`, 400 ms debounce, note that preview links don't open.

Discoveries (not acted on, TRACKED): course invite/enroll links use `NEXT_PUBLIC_SITE_URL` not the
request origin (staging invites may point at production); unescaped URLs in activation/invite-link emails;
SVG accepted by the landing upload into the public bucket; `checkCourseAccess` doesn't re-check role
for creators (mitigated here by the pre-filter). Pre-existing dead code: `sendInvitationEmail`,
`sendEnrollmentEmail` (+ their builders) have no callers — left in place, out of lane.

### Code review (independent, after implementation)

No blockers. Dispositions:

1. MINOR non-https `{link}` (e.g. `http://localhost:3000` fallback) dropped the link silently — FIXED: the
   recipient's own `{link}` may be http (it's ours); fallback line uses it too. Test added.
2. MINOR any token allowed in rich-text hrefs — FIXED: hrefs in text blocks go through the same
   `{link}`/`{email}`-only check on save; the render-time sanitizer stays as defence in depth. Test added.
3. MINOR image upload finishing overwrote edits made meanwhile — FIXED: all mutators are functional
   state updates.
4. MINOR `{link}` guard beaten by an empty/"." anchor — FIXED: needs ≥2 visible characters. A link
   coloured like the background still passes — WONTFIX (only staff author templates; audited).
5. MINOR http/www links silently stripped from text — FIXED: editor warning. Test added.
6. MINOR invite rate limit spent before validation — FIXED: moved after parse + ownership check.
7. NIT open text field kept pre-save HTML — FIXED (remount after save).
8. NIT bare `https://` accepted — FIXED (`safeUrl` requires a host). Test added.
9. NIT unsaved edits lost on tab switch / leave — FIXED (confirm on tab switch, beforeunload).
10. NIT no `lang` attribute; list/audience accepted on course kinds — WONTFIX (harmless: renders nothing
    / shows every block; `lang` is cosmetic for clients).
11. Process: sender glue untested — FIXED for the attestation name/subjects logic
    (`attestationInviteVars`, tested); course senders are a single `renderEmail` call each — covered by
    the staging test send.
