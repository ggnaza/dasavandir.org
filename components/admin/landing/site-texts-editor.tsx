"use client";

import { readResponse } from "@/lib/landing/read-response";
import { useState } from "react";
import { SITE_TEXT_GROUPS, DEFAULT_SITE_TEXTS, type SiteTexts } from "@/lib/landing/site-texts";
import { TextInput } from "./field-inputs";

/**
 * Admin → Website → Site texts: every fixed text of the public site outside the homepage
 * sections (header buttons, footer, course cards, catalog, course preview page), EN + HY.
 */
export function SiteTextsEditor({ initial }: { initial: SiteTexts }) {
  const [texts, setTexts] = useState<SiteTexts>(initial);
  const [open, setOpen] = useState<number | null>(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  const set = (key: string, lang: "en" | "hy", v: string) => {
    setTexts((t) => ({ ...t, [key]: { ...(t[key] ?? { en: "", hy: "" }), [lang]: v } }));
    setSaved(false);
  };

  async function save() {
    setSaving(true); setError(""); setSaved(false);
    try {
      const res = await fetch("/api/admin/site-texts", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texts }),
      });
      const d = await readResponse(res);
      if (!res.ok) throw new Error(d.error || "Save failed");
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div id="site-texts" className="rounded-xl border bg-white p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Site texts</h2>
          <p className="text-sm text-gray-500">Texts outside the homepage sections: header, footer, course cards, course catalog and the course page. Formatting (B / I / A / 🔗) works here too.</p>
        </div>
        <button onClick={() => void save()} disabled={saving} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50">
          {saving ? "Saving…" : "Save texts"}
        </button>
      </div>
      {error && <p className="mb-2 text-sm text-red-600">{error}</p>}
      {saved && <p className="mb-2 text-sm text-green-600">Saved — live on the site now.</p>}

      <div className="space-y-2">
        {SITE_TEXT_GROUPS.map((g, gi) => (
          <div key={g.title} className="rounded-lg border border-gray-200">
            <button onClick={() => setOpen(open === gi ? null : gi)} className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium text-gray-700">
              {g.title} <span className="text-gray-400">{open === gi ? "▲" : "▼"}</span>
            </button>
            {open === gi && (
              <div className="space-y-4 border-t px-4 py-4">
                {Object.entries(g.keys).map(([key, def]) => {
                  const v = texts[key] ?? DEFAULT_SITE_TEXTS[key];
                  const changed = v.en !== def.en || v.hy !== def.hy;
                  return (
                    <div key={key}>
                      <div className="mb-1 flex items-center justify-between">
                        <span className="text-xs font-semibold text-gray-600">{def.label}</span>
                        {changed && (
                          <button className="text-[11px] text-gray-400 hover:text-gray-700" onClick={() => { set(key, "en", def.en); set(key, "hy", def.hy); }}>
                            Reset to default
                          </button>
                        )}
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <label className="block"><span className="mb-0.5 block text-[11px] text-gray-400">English</span>
                          <TextInput rich multiline={def.multiline} value={v.en} onChange={(x) => set(key, "en", x)} /></label>
                        <label className="block"><span className="mb-0.5 block text-[11px] text-gray-400">Հայերեն</span>
                          <TextInput rich multiline={def.multiline} value={v.hy} onChange={(x) => set(key, "hy", x)} /></label>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
