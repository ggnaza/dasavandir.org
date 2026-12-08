import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireRole, ADMIN_ROLES } from "@/lib/auth/require-role";
import { getSiteTexts, saveSiteTexts } from "@/lib/landing/site-texts-store";

async function guard() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
  const admin = createAdminClient();
  return requireRole(admin, user.id, ADMIN_ROLES);
}

export async function GET() {
  const deny = await guard();
  if (deny) return deny;
  return Response.json({ texts: await getSiteTexts() });
}

export async function PUT(req: Request) {
  const deny = await guard();
  if (deny) return deny;
  try {
    const body = (await req.json()) as { texts?: unknown };
    await saveSiteTexts(body.texts);
    return Response.json({ ok: true });
  } catch (e) {
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Save failed" }), { status: 400 });
  }
}
