import { designWarnings, renderEmail, sampleList, sampleVars } from "@/lib/email-template";
import { authorizeTemplate } from "@/lib/email-templates/server";
import { bad, checkDraft, draftSchema, readBody } from "../shared";

/** POST — render an unsaved draft with sample values. Nothing is stored or sent. */
export async function POST(req: Request) {
  const input = draftSchema.safeParse(await readBody(req));
  if (!input.success) return bad("Invalid email");
  const { kind, course_id, audience } = input.data;
  const who = await authorizeTemplate(kind, course_id);
  if (who instanceof Response) return who;

  const draft = checkDraft(kind, input.data.subject, input.data.design);
  if ("error" in draft) return bad(draft.error);
  const r = renderEmail({ subject: draft.subject, design: draft.design, vars: sampleVars(kind), audience: kind === "attestation_invite" ? audience ?? "new" : undefined, list: sampleList(kind) });
  return Response.json({ subject: r.subject, html: r.html, warnings: designWarnings(kind, draft.subject, draft.design) });
}
