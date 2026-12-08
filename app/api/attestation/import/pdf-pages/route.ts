import { z } from "zod";
import { denyUnlessManager, getAttestationUser, jsonError, zodMessage } from "@/lib/attestation/server";
import { ExtractionError, extractQuestions, type PageImage } from "@/lib/attestation/pdf-extract";
import { checkRateLimit } from "@/lib/rate-limit";
import { providerKeyStatus } from "@/lib/ai-keys";
import { availablePdfModels, resolvePdfModel } from "@/lib/attestation-pdf-models";

export const dynamic = "force-dynamic";
// One chunk of 2 main + up to 2 context pages; the browser sends the chunks of a PDF one by one (ADR-0012).
export const maxDuration = 300;

const DAILY_CHUNKS = 300;
// Pages arrive as multipart JPEG files (the middleware caps JSON bodies at 1 MB).
// 1 MB a page keeps a 4-page chunk under Vercel's 4.5 MB request limit.
const MAX_PAGE_BYTES = 1_000_000;

const metaSchema = z.object({
  subject: z.string().trim().max(200).nullable().optional(),
  /** Id from PDF_IMPORT_MODELS; absent = the first available one. */
  model: z.string().max(50).nullable().optional(),
  pages: z
    .array(z.object({ page: z.number().int().min(1).max(1000), role: z.enum(["main", "context"]) }))
    .min(1)
    .max(4),
});

/**
 * The models this deployment can read PDFs with (providers whose key is set), in
 * preference order. Presence only — never key material.
 */
export async function GET() {
  const user = await getAttestationUser();
  const denied = denyUnlessManager(user);
  if (denied) return denied;
  const models = availablePdfModels(providerKeyStatus()).map(({ id, label, note, provider }) => ({ id, label, note, provider }));
  return Response.json({ models });
}

/**
 * Read one chunk of rendered test pages and return the questions that start on its
 * main pages. Body: multipart with `meta` (JSON: subject, pages[{page, role}]) and
 * one JPEG file per page in field `page-<n>`.
 */
export async function POST(req: Request) {
  const user = await getAttestationUser();
  const denied = denyUnlessManager(user);
  if (denied) return denied;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return jsonError("Expected the pages as multipart form data", 400);
  }
  let metaRaw: unknown;
  try {
    metaRaw = JSON.parse(String(form.get("meta") ?? ""));
  } catch {
    return jsonError("meta: invalid JSON", 400);
  }
  const meta = metaSchema.safeParse(metaRaw);
  if (!meta.success) return jsonError(zodMessage(meta.error), 400);
  if (!meta.data.pages.some((p) => p.role === "main")) return jsonError("No main page in this chunk", 400);
  if (new Set(meta.data.pages.map((p) => p.page)).size !== meta.data.pages.length) return jsonError("A page is listed twice", 400);
  const model = resolvePdfModel(meta.data.model, providerKeyStatus());
  if (!model) {
    return jsonError(
      meta.data.model ? "That AI model is not available on this server. Reload and pick another." : "No AI provider is configured on this server",
      400,
    );
  }

  const pages: PageImage[] = [];
  for (const p of meta.data.pages) {
    const file = form.get(`page-${p.page}`);
    if (!(file instanceof File)) return jsonError(`Page ${p.page} image is missing`, 400);
    if (file.type !== "image/jpeg") return jsonError(`Page ${p.page} must be a JPEG image`, 400);
    if (file.size === 0 || file.size > MAX_PAGE_BYTES) return jsonError(`Page ${p.page} image is empty or larger than 1 MB`, 400);
    const bytes = Buffer.from(await file.arrayBuffer());
    // JPEG files start with FF D8 FF; refuse anything else whatever its declared type.
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return jsonError(`Page ${p.page} is not a JPEG image`, 400);
    pages.push({ page: p.page, role: p.role, data: bytes.toString("base64") });
  }

  const limit = await checkRateLimit(`attestation-pdf:${user!.id}`, DAILY_CHUNKS, 24 * 60 * 60 * 1000);
  if (!limit.allowed) return jsonError("Daily PDF reading limit reached. Try again tomorrow.", 429);

  try {
    const result = await extractQuestions(pages, meta.data.subject ?? null, model, req.signal);
    return Response.json(result);
  } catch (e) {
    if (e instanceof ExtractionError) return Response.json({ error: e.message, retryable: e.retryable }, { status: e.retryable ? 503 : 422 });
    console.error("[attestation pdf import]", e);
    return Response.json({ error: "Could not read these pages. Try again.", retryable: true }, { status: 500 });
  }
}
