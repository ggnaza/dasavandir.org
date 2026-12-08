import { createClient } from "@/lib/supabase/server";
import { SIGN_OUT_SCOPE } from "@/lib/auth/sign-out-scope";

export async function POST() {
  const supabase = createClient();
  // "local" revokes this session's refresh token server-side (a copied JWT stops
  // working at its next refresh) without signing the user out of every other device
  // and of the other site — staging and production share one Supabase project (ADR-0014).
  const { error } = await supabase.auth.signOut({ scope: SIGN_OUT_SCOPE });
  // Say so when it failed: the nav would otherwise report success while the session lives on.
  if (error) return new Response("Could not sign out", { status: 500 });
  return new Response("OK");
}
