import { z } from "zod";
import { MAX_HTML_BYTES, parseDesign, renderedBytes, subjectSchema, TEMPLATE_KINDS, type Design, type TemplateKind } from "@/lib/email-template";

export const kindSchema = z.enum(TEMPLATE_KINDS);
export const courseIdSchema = z.string().uuid().nullable().optional().transform((v) => v ?? null);

export const draftSchema = z.object({
  kind: kindSchema,
  course_id: courseIdSchema,
  subject: z.string().max(1000),
  design: z.unknown(),
  audience: z.enum(["new", "existing"]).optional(),
});

/** Validate a draft from the editor; returns the cleaned subject + design or an error message. */
export function checkDraft(kind: TemplateKind, subject: string, design: unknown): { subject: string; design: Design } | { error: string } {
  const s = subjectSchema.safeParse(subject);
  if (!s.success) return { error: s.error.issues[0].message };
  const d = parseDesign(design);
  if ("error" in d) return d;
  if (renderedBytes(kind, s.data, d.design) > MAX_HTML_BYTES) return { error: "This email is too long — Gmail would cut it off. Remove some blocks." };
  return { subject: s.data, design: d.design };
}

export async function readBody(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}

export const bad = (message: string, status = 400) => Response.json({ error: message }, { status });
