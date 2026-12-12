import { createHash } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/audit-log";
import { KIND_INFO, designWarnings } from "@/lib/email-template";
import { defaultTemplate } from "@/lib/email-template-defaults";
import { authorizeTemplate, isMissingTable, loadTemplate } from "@/lib/email-templates/server";
import { bad, checkDraft, courseIdSchema, draftSchema, kindSchema, readBody } from "./shared";

export const dynamic = "force-dynamic";

const MIGRATION_MISSING = "Email templates aren't set up in the database yet (migration email_templates.sql). The built-in emails are still being sent.";

function scopeParams(req: Request) {
  const u = new URL(req.url);
  const kind = kindSchema.safeParse(u.searchParams.get("kind"));
  const course = courseIdSchema.safeParse(u.searchParams.get("course_id") || null);
  if (!kind.success || !course.success) return null;
  return { kind: kind.data, courseId: course.data };
}

/** GET ?kind&course_id — the template this scope sends now, plus the default and variables. */
export async function GET(req: Request) {
  const p = scopeParams(req);
  if (!p) return bad("Unknown email");
  const who = await authorizeTemplate(p.kind, p.courseId);
  if (who instanceof Response) return who;

  const admin = createAdminClient();
  const t = await loadTemplate(admin, p.kind, p.courseId);
  const { error } = await admin.from("email_templates").select("id").limit(1);
  // What "Use default" would fall back to (for a course: the global one).
  const fallback = p.courseId ? await loadTemplate(admin, p.kind, null) : { ...defaultTemplate(p.kind), source: "default" as const };
  return Response.json({
    kind: p.kind,
    courseId: p.courseId,
    subject: t.subject,
    design: t.design,
    source: t.source,
    own: p.courseId ? t.source === "course" : t.source === "global",
    fallbackSource: fallback.source,
    info: KIND_INFO[p.kind],
    warnings: designWarnings(p.kind, t.subject, t.design),
    tableMissing: isMissingTable(error),
  });
}

/** PUT {kind, course_id?, subject, design} — save this scope's template. */
export async function PUT(req: Request) {
  const input = draftSchema.safeParse(await readBody(req));
  if (!input.success) return bad("Invalid email");
  const { kind, course_id } = input.data;
  const who = await authorizeTemplate(kind, course_id);
  if (who instanceof Response) return who;

  const draft = checkDraft(kind, input.data.subject, input.data.design);
  if ("error" in draft) return bad(draft.error);

  const admin = createAdminClient();
  const { error } = await admin.from("email_templates").upsert(
    { kind, course_id, subject: draft.subject, design: draft.design, updated_by: who.id, updated_at: new Date().toISOString() },
    { onConflict: "kind,scope" },
  );
  if (error) return bad(isMissingTable(error) ? MIGRATION_MISSING : error.message, isMissingTable(error) ? 503 : 500);

  const hash = createHash("sha256").update(JSON.stringify({ s: draft.subject, d: draft.design })).digest("hex").slice(0, 16);
  await logAudit("save_email_template", who.id, req, { kind, course_id, subject: draft.subject, blocks: draft.design.blocks.length, hash });
  return Response.json({ ok: true, subject: draft.subject, design: draft.design, warnings: designWarnings(kind, draft.subject, draft.design) });
}

/** DELETE ?kind&course_id — drop this scope's template so the fallback sends again. */
export async function DELETE(req: Request) {
  const p = scopeParams(req);
  if (!p) return bad("Unknown email");
  const who = await authorizeTemplate(p.kind, p.courseId);
  if (who instanceof Response) return who;

  const admin = createAdminClient();
  const { error } = await admin.from("email_templates").delete().eq("kind", p.kind).eq("scope", p.courseId ?? "global");
  if (error && !isMissingTable(error)) return bad(error.message, 500);
  await logAudit("reset_email_template", who.id, req, { kind: p.kind, course_id: p.courseId });
  return Response.json({ ok: true });
}
