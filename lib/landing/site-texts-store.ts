// Server-only: reads/writes site texts in the `settings` table via the service-role client.
import { createAdminClient } from "@/lib/supabase/admin";
import { SITE_TEXTS_KEY, SITE_TEXT_KEYS, mergeSiteTexts, type SiteTexts } from "./site-texts";

export async function getSiteTexts(): Promise<SiteTexts> {
  try {
    const admin = createAdminClient();
    const { data } = await admin.from("settings").select("value").eq("key", SITE_TEXTS_KEY).maybeSingle();
    if (!data?.value) return mergeSiteTexts(null);
    return mergeSiteTexts(JSON.parse(data.value as string));
  } catch {
    // Never let a bad stored value take the public site down — fall back to defaults.
    return mergeSiteTexts(null);
  }
}

const MAX_LEN = 500;

/** Validate + store the overrides. Only known keys, strings ≤ MAX_LEN characters. */
export async function saveSiteTexts(input: unknown): Promise<void> {
  if (!input || typeof input !== "object") throw new Error("Invalid input");
  const o = input as Record<string, unknown>;
  const clean: SiteTexts = {};
  for (const key of SITE_TEXT_KEYS) {
    const v = o[key];
    if (!v || typeof v !== "object") continue;
    const b = v as Record<string, unknown>;
    const en = typeof b.en === "string" ? b.en.slice(0, MAX_LEN) : "";
    const hy = typeof b.hy === "string" ? b.hy.slice(0, MAX_LEN) : "";
    clean[key] = { en, hy };
  }
  const admin = createAdminClient();
  const { error } = await admin
    .from("settings")
    .upsert({ key: SITE_TEXTS_KEY, value: JSON.stringify(clean), updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) throw new Error(error.message);
}
