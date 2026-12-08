/**
 * Which requests the middleware refreshes the Supabase session on (ADR-0014). Pure, unit-tested.
 *
 * Server components cannot write cookies (lib/supabase/server.ts swallows the error),
 * so a page outside the middleware that calls getUser() near token expiry rotates the
 * refresh token WITHOUT saving the new one. The browser keeps the old token; its next
 * use falls outside Supabase's reuse window and revokes the whole session — every
 * request 401 at once. So: refresh in the middleware on every page request that carries
 * a session cookie, not only on the protected areas. API routes are excluded: route
 * handlers can write cookies themselves.
 */
export const PROTECTED_PREFIXES = ["/admin", "/learn", "/efficacy", "/gnahatum", "/attestation"] as const;

export function isSessionCookie(name: string): boolean {
  return name.startsWith("sb-") && name.includes("-auth-token");
}

export function shouldRefreshSession(path: string, cookieNames: string[]): boolean {
  if (PROTECTED_PREFIXES.some((p) => path.startsWith(p))) return true;
  if (path === "/auth/login" || path === "/auth/signup") return true;
  // /auth/* (OAuth callback, set-password…) keeps its own cookie handling — CLAUDE.md.
  if (path.startsWith("/api/") || path.startsWith("/_next/") || path.startsWith("/auth/")) return false;
  return cookieNames.some(isSessionCookie);
}
