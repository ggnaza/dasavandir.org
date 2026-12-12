/**
 * Server side of editable invitation emails (ADR-0015): load the template a send
 * should use, and decide who may edit which template.
 */
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkCourseAccess } from "@/lib/assert-course-owner";
import { EDITOR_ROLES } from "@/lib/auth/require-role";
import { getAttestationUser } from "@/lib/attestation/server";
import { parseDesign, subjectSchema, type Design, type TemplateKind } from "@/lib/email-template";
import { defaultTemplate } from "@/lib/email-template-defaults";

type Admin = ReturnType<typeof createAdminClient>;

export interface LoadedTemplate {
  subject: string;
  design: Design;
  source: "course" | "global" | "default";
}

/** Postgres/PostgREST "table does not exist" — the migration hasn't been applied yet. */
export function isMissingTable(err: { code?: string; message?: string } | null | undefined): boolean {
  return !!err && (err.code === "42P01" || err.code === "PGRST205" || /email_templates/.test(err.message ?? "") && /does not exist|schema cache/.test(err.message ?? ""));
}

/**
 * The template a send uses: the course's own → the global one → the built-in default.
 * A stored row that no longer validates is skipped (logged), so sending never breaks
 * because of a bad template.
 */
export async function loadTemplate(admin: Admin, kind: TemplateKind, courseId?: string | null): Promise<LoadedTemplate> {
  const scopes = courseId ? [courseId, "global"] : ["global"];
  const { data, error } = await admin.from("email_templates").select("scope, subject, design").eq("kind", kind).in("scope", scopes);
  if (error && !isMissingTable(error)) console.error("[email-templates] load failed, using default:", error.message);
  const rows = data ?? [];
  for (const scope of scopes) {
    const row = rows.find((r) => r.scope === scope);
    if (!row) continue;
    const d = parseDesign(row.design);
    const s = subjectSchema.safeParse(row.subject);
    if ("design" in d && s.success) return { subject: s.data, design: d.design, source: scope === "global" ? "global" : "course" };
    console.error(`[email-templates] stored ${kind}/${scope} is invalid, skipping`);
  }
  return { ...defaultTemplate(kind), source: "default" };
}

export interface TemplateEditor {
  id: string;
  email: string;
}

const deny = (message: string, status: number) => Response.json({ error: message }, { status });

/** The signed-in user, their role and email (own profile via the service role — CLAUDE.md). */
async function signedIn(): Promise<{ id: string; email: string; role: string } | null> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await createAdminClient().from("profiles").select("role, email").eq("id", user.id).single();
  if (!profile) return null;
  return { id: user.id, email: (profile.email as string) || user.email || "", role: profile.role as string };
}

/**
 * May the caller read/edit/preview/test this template?
 * - attestation_invite: attestation managers; never per course.
 * - course kinds + course_id: an editor role with access to that course.
 * - course kinds, global: admins.
 */
export async function authorizeTemplate(kind: TemplateKind, courseId: string | null): Promise<TemplateEditor | Response> {
  if (kind === "attestation_invite") {
    if (courseId) return deny("The attestation invitation has no per-course version", 400);
    const u = await getAttestationUser();
    if (!u) return deny("Unauthorized", 401);
    if (!u.isManager) return deny("Forbidden", 403);
    return { id: u.id, email: u.email };
  }
  const u = await signedIn();
  if (!u) return deny("Unauthorized", 401);
  if (!courseId) return u.role === "admin" ? u : deny("Only an admin can change the default course emails", 403);
  // Role pre-filter first: checkCourseAccess honours created_by/creator rows even for a demoted user.
  if (!(EDITOR_ROLES as readonly string[]).includes(u.role)) return deny("Forbidden", 403);
  const access = await checkCourseAccess(courseId, u.id);
  if (access === "not_found") return deny("Course not found", 404);
  if (access === "forbidden") return deny("Forbidden", 403);
  return u;
}

/** May the caller upload images for emails? Any course editor role, or an attestation manager. */
export async function authorizeUpload(): Promise<TemplateEditor | Response> {
  const u = await signedIn();
  if (!u) return deny("Unauthorized", 401);
  if ((EDITOR_ROLES as readonly string[]).includes(u.role)) return u;
  const a = await getAttestationUser();
  if (a?.isManager) return { id: a.id, email: a.email };
  return deny("Forbidden", 403);
}
