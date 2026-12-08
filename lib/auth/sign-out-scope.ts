/**
 * Scope of the user's "Sign out" (ADR-0014). Pure, so it is unit-tested.
 *
 * "local" revokes this session's refresh token on the Supabase server — a copied
 * token stops working at its next refresh — but leaves the user's other sessions
 * alone. "global" used to sign the user out of every device AND of the other site
 * (staging and production share one Supabase project) the moment they signed out
 * anywhere, which looked like logins dropping mid-use.
 */
export const SIGN_OUT_SCOPE = "local" as const;
