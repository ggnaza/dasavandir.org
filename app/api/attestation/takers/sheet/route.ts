import { z } from "zod";
import { denyUnlessManager, getAttestationUser, jsonError, readJson, zodMessage } from "@/lib/attestation/server";
import { sheetCsvUrl } from "@/lib/attestation-roster";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const MAX_BYTES = 2_000_000;
const bodySchema = z.object({ url: z.string().trim().min(1).max(2000) });

/**
 * Fetch a Google Sheet's CSV export for a bulk invite (ADR-0013). Only a Google
 * Sheets link is accepted, and the export URL is rebuilt from its id — this route
 * never fetches a URL as given. Works for sheets shared "anyone with the link".
 */
export async function POST(req: Request) {
  const user = await getAttestationUser();
  const denied = denyUnlessManager(user);
  if (denied) return denied;

  const { allowed } = await checkRateLimit(`attestation-sheet:${user!.id}`, 60, 60 * 60_000);
  if (!allowed) return rateLimitResponse({ limit: 60, windowSecs: 3600 });

  const parsed = await readJson(req);
  if ("error" in parsed) return parsed.error;
  const input = bodySchema.safeParse(parsed.body);
  if (!input.success) return jsonError(zodMessage(input.error), 400);
  const csvUrl = sheetCsvUrl(input.data.url);
  if (!csvUrl) return jsonError("That is not a Google Sheets link (https://docs.google.com/spreadsheets/d/…)", 400);

  let res: Response;
  try {
    // redirect: "manual" — a private sheet redirects to a Google sign-in page; never follow it.
    res = await fetch(csvUrl, { redirect: "manual", signal: AbortSignal.timeout(15_000) });
  } catch {
    return jsonError("Could not reach Google Sheets. Try again, or download the sheet as Excel and upload it.", 502);
  }
  if (res.status >= 300 && res.status < 400) {
    // Google redirects the export to its content host; follow only that one hop, to a Google host.
    const loc = res.headers.get("location") ?? "";
    let next: URL | null = null;
    try {
      next = new URL(loc, csvUrl);
    } catch {
      next = null;
    }
    const googleHost = next && next.protocol === "https:" && /(^|\.)googleusercontent\.com$/.test(next.hostname);
    if (!googleHost) return jsonError(notShared, 403);
    try {
      res = await fetch(next!, { redirect: "manual", signal: AbortSignal.timeout(15_000) });
    } catch {
      return jsonError("Could not reach Google Sheets. Try again, or download the sheet as Excel and upload it.", 502);
    }
  }
  if (!res.ok || !(res.headers.get("content-type") ?? "").includes("text/csv")) return jsonError(notShared, 403);
  // Read at most MAX_BYTES: chunked responses carry no content-length to check first.
  const reader = res.body?.getReader();
  if (!reader) return jsonError(notShared, 403);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel().catch(() => {});
      return jsonError("The sheet is too large (over 2 MB)", 413);
    }
    chunks.push(value);
  }
  return Response.json({ csv: Buffer.concat(chunks).toString("utf8") });
}

const notShared =
  "Could not read the sheet. In Google Sheets choose Share → General access → “Anyone with the link” (Viewer), or download it as Excel (.xlsx) and upload the file.";
