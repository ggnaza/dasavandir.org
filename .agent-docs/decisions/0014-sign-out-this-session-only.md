---
provenance: llm-draft
status: proposed
template-version: 1.0.0
created: 2026-12-08
last-modified: 2026-12-08
work-unit: null
supersedes: []
superseded-by: null
related: [staging-shares-the-production-database, 0012-attestation-pdf-test-import]
tags: [auth, sessions, logout, staging]
---

# ADR-0014 — Sessions that drop mid-use: sign out this session only, and never lose a rotated refresh token

## Context
2026-12-08: on staging, a fresh Google login stopped working within minutes. Every `/api/*` call returned 401
at once (a PDF import failed on pages 9–16), and the next page load went to `/auth/login`. The same thing had
happened earlier that day between visits.

Two mechanisms in the code each end a session everywhere at once. Which one fired on 2026-12-08 is NOT proven:
the Supabase auth logs (not readable with the keys here) would show `/logout?scope=global` vs
`refresh_token_already_used` at the incident time — TRACKED for the operator (Dashboard → Authentication → Logs,
and Auth → Sessions settings: single session per user / time-box / inactivity timeout).

1. **Global sign-out.** `app/api/auth/logout/route.ts` called `signOut({ scope: "global" })` (since #11,
   2026-04-26). That revokes every session of the user: all browsers, all devices, and — staging and production
   share one Supabase project — both sites. Signing out anywhere logs the user out everywhere mid-work.
2. **Lost rotated refresh token.** The middleware refreshed the session only for the protected areas. Public
   server pages (`/`, `/courses/[id]`, `/checkout/[orderId]`) call `getUser()` through `lib/supabase/server.ts`,
   whose `setAll` cannot write cookies in a server component (the error is swallowed). Near token expiry such a
   page rotates the refresh token without saving it; the browser keeps the old one; its next use falls outside
   Supabase's reuse window, reuse detection revokes the whole session, and every request is 401 at once. The
   nav's "Sign out" and many links land on `/`.

Measured on staging (does not rule out 2, which needs the expiry boundary): token lifetime 3600 s; parallel
API calls every 15 s for 10 minutes kept the same token pair; no browser Supabase client on the attestation pages.

## Decision
1. **Sign out with `scope: "local"`.** Supabase still revokes **this** session's refresh token on the server (a
   copied refresh token is dead; a copied access token lives until its expiry, as before), and other sessions stay
   signed in. One exported constant (`lib/auth/sign-out-scope.ts`), test-guarded. A failed sign-out now returns 500
   and the nav says so instead of pretending.
2. **Middleware refreshes the session on every page request that carries a session cookie**
   (`lib/auth/session-refresh.ts`, unit-tested), so a rotated token is always written back. Unchanged: the
   protected areas and login/signup (redirect rules identical); excluded: `/api/*` (route handlers write cookies
   themselves), `/_next/*`, and `/auth/*` (OAuth callback keeps its own handling — CLAUDE.md). Anonymous visitors
   pay no extra auth call.

## Alternatives Considered
- **Keep `global`.** Rejected: one click anywhere logs the user out of every device and of the other site
  (staging ↔ production) mid-work; that is the bug.
- **`scope: "others"` / a separate "Sign out everywhere" button.** Not now: no one has asked for it; it can be
  added later as an explicit action (e.g. after a lost device) using `global`.
- **Separate Supabase projects for staging and production.** Would stop staging↔production cross-logouts but not
  device↔device ones, and is a large infrastructure change (shared DB is deliberate, see memory
  staging-shares-the-production-database).
- **Refresh sessions for `/api/*` in middleware.** Rejected: route handlers already write refreshed cookies, and
  it would add an auth round-trip to every API call.
- **List the public pages (`/`, `/courses`, `/checkout`) in the middleware.** Rejected: the next public page that
  calls `getUser()` would reintroduce the bug; "has a session cookie" covers them all.
- **Make server components write cookies.** Not possible in Next.js 14 (only middleware, route handlers and
  server actions can).

## Consequences
- Signing out on one device/site no longer signs the user out elsewhere. Deleting a user still ends their access
  for everything that checks `getUser()`; JWTs already issued remain valid against PostgREST until they expire.
- Logged-in visitors of public pages get one auth check per page request in the middleware.

## Review dispositions (independent review, 2026-12-08)
- Causation asserted, not shown; expiry-boundary refresh loss not ruled out (major) — FIXED: both mechanisms
  documented and both fixed (Decision 2 added); which one fired is TRACKED (operator checks auth logs).
- Sign-out error ignored, user still logged in after "Sign out" (minor, pre-existing) — FIXED: 500 + nav message.
- "Admin removal revokes access" overstated (minor) — FIXED wording.
- Tautological constant test (nit) — kept, alongside the route-source test that is the real falsifier.
- `tsconfig.tsbuildinfo` — not committed.
- Discoveries — TRACKED: the browser Supabase client (`lib/supabase/client.ts`, used by several admin/learn
  components) writes 400-day cookies and auto-refreshes alongside the server; a password change via
  `updateUser` also ends other sessions (GoTrue behaviour); a "Sign out everywhere" action could be added later.
- No migration, no change to the `handle_new_user` trigger or the OAuth callback.

## Production note (release to main, 2026-12-09)
`main`'s middleware runs `getUser()` on every request (no protected-path gate — that gate came with the
module-subdomain routing, which is staging-only), so mechanism 2 does not exist on production. The release
carries Decision 1 only; Decision 2 (`lib/auth/session-refresh.ts`) ships with the middleware rework.
