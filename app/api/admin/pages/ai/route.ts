import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireRole, ADMIN_ROLES } from "@/lib/auth/require-role";
import { aiEditPage, type ChatTurn } from "@/lib/landing/ai-page-editor";
import { listPublicCourses } from "@/lib/landing/courses";
import { blockList } from "@/lib/landing/blocks";

// Rewriting a whole page can take a minute or two.
export const maxDuration = 300;

/** AI assistant for the page editor: returns an updated (unsaved) list of sections. */
export async function POST(req: Request) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const deny = await requireRole(createAdminClient(), user.id, ADMIN_ROLES);
  if (deny) return deny;

  try {
    const body = (await req.json()) as { blocks?: unknown; history?: unknown; message?: unknown };
    const message = typeof body.message === "string" ? body.message.trim().slice(0, 4000) : "";
    if (!message) return Response.json({ error: "Write what you want to change." }, { status: 400 });
    const parsed = blockList.safeParse(body.blocks ?? []);
    if (!parsed.success) return Response.json({ error: "The current page has invalid sections — fix them in the Code tab first." }, { status: 400 });
    const history: ChatTurn[] = Array.isArray(body.history)
      ? (body.history as ChatTurn[]).filter((t) => t && (t.role === "user" || t.role === "assistant") && typeof t.content === "string")
      : [];
    const courses = (await listPublicCourses().catch(() => [])).map((c) => ({ id: c.id, title: c.title }));
    const out = await aiEditPage({ blocks: parsed.data, history, message, courses });
    return Response.json(out);
  } catch (e) {
    console.error("[pages/ai]", e);
    return Response.json({ error: e instanceof Error ? e.message : "AI request failed" }, { status: 500 });
  }
}
