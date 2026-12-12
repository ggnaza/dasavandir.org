import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { authorizeUpload } from "@/lib/email-templates/server";
import { sniffImage } from "@/lib/image-sniff";

// POST /api/email-templates/upload — an image for an invitation email, into the public
// `site` bucket under email/. The type comes from the file's bytes, not the browser's
// claim; SVG is refused (email clients don't show it, and a public SVG can run script).
const MAX_BYTES = 5 * 1024 * 1024;
const LIMIT = 30;
const WINDOW_MS = 60 * 60 * 1000;

export async function POST(req: Request) {
  const who = await authorizeUpload();
  if (who instanceof Response) return who;
  const rl = await checkRateLimit(`email-template-upload:${who.id}`, LIMIT, WINDOW_MS);
  if (!rl.allowed) return rateLimitResponse({ limit: LIMIT, windowSecs: WINDOW_MS / 1000 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "No file" }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: "Image must be under 5 MB" }, { status: 400 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffImage(bytes);
  if (!kind) return Response.json({ error: "Use a JPEG, PNG, GIF or WebP image" }, { status: 400 });

  const path = `email/${Date.now()}-${Math.round(Math.random() * 1e9).toString(36)}.${kind.ext}`;
  const admin = createAdminClient();
  const { error } = await admin.storage.from("site").upload(path, bytes, { contentType: kind.mime, upsert: false });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  const { data } = admin.storage.from("site").getPublicUrl(path);
  return Response.json({ url: data.publicUrl });
}
