import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { FROM, sendEmailBatch } from "@/lib/email";
import { renderEmail, sampleList, sampleVars } from "@/lib/email-template";
import { authorizeTemplate } from "@/lib/email-templates/server";
import { bad, checkDraft, draftSchema, readBody } from "../shared";

const LIMIT = 20;
const WINDOW_MS = 60 * 60 * 1000;

/** POST — email the unsaved draft, with sample values, to the signed-in editor only. */
export async function POST(req: Request) {
  const input = draftSchema.safeParse(await readBody(req));
  if (!input.success) return bad("Invalid email");
  const { kind, course_id, audience } = input.data;
  const who = await authorizeTemplate(kind, course_id);
  if (who instanceof Response) return who;
  if (!who.email) return bad("Your account has no email address");

  const rl = await checkRateLimit(`email-template-test:${who.id}`, LIMIT, WINDOW_MS);
  if (!rl.allowed) return rateLimitResponse({ limit: LIMIT, windowSecs: WINDOW_MS / 1000 });

  const draft = checkDraft(kind, input.data.subject, input.data.design);
  if ("error" in draft) return bad(draft.error);
  const r = renderEmail({ subject: draft.subject, design: draft.design, vars: { ...sampleVars(kind), email: who.email }, audience: kind === "attestation_invite" ? audience ?? "new" : undefined, list: sampleList(kind) });
  const sent = await sendEmailBatch([{ from: FROM, to: who.email, subject: `[Test] ${r.subject}`, html: r.html, text: r.text }]);
  if (sent.failed.length) return bad(`Could not send: ${sent.failed[0].reason}`, 502);
  return Response.json({ ok: true, to: who.email });
}
