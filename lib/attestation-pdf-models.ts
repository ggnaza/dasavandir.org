/**
 * Models the PDF test importer may use (ADR-0012 §4). Pure: no SDK or `@/` imports,
 * so the allow-list and the availability rule are unit-tested and safe to import
 * from both the route and the browser.
 *
 * Ids are exact provider model ids (no date suffix). Gemini and OpenAI ids match the
 * ones already in production use by Gnahatum (lib/gnahatum/models.ts).
 */
export type PdfImportProvider = "anthropic" | "google" | "openai";

export interface PdfImportModel {
  /** Stable id sent by the browser and checked by the route. */
  id: string;
  provider: PdfImportProvider;
  /** Provider's model id. */
  model: string;
  label: string;
  note: string;
}

/** In preference order: the first available one is the default. */
export const PDF_IMPORT_MODELS: readonly PdfImportModel[] = [
  {
    id: "claude-opus",
    provider: "anthropic",
    model: "claude-opus-5-5",
    label: "Claude Opus 5.5 (Anthropic)",
    note: "Most careful reader; slowest and dearest.",
  },
  {
    id: "gemini-pro",
    provider: "google",
    model: "gemini-3.1-pro-preview",
    label: "Gemini 3.1 Pro (Google)",
    note: "Strong on scanned pages and formulas.",
  },
  {
    id: "gemini-flash",
    provider: "google",
    model: "gemini-3.8-flash",
    label: "Gemini 3.8 Flash (Google)",
    note: "Fast and cheap; check the text more closely.",
  },
  {
    id: "gpt-sol",
    provider: "openai",
    model: "gpt-5.6-sol",
    label: "GPT-5.6 Sol (OpenAI)",
    note: "OpenAI high-end general model.",
  },
  {
    id: "gpt-astra",
    provider: "openai",
    model: "gpt-6-astra",
    label: "GPT-6 Astra (OpenAI)",
    note: "OpenAI flagship; slowest and dearest.",
  },
];

/** Models whose provider has a key, in preference order. */
export function availablePdfModels(
  keys: Record<PdfImportProvider, boolean>,
): PdfImportModel[] {
  return PDF_IMPORT_MODELS.filter((m) => keys[m.provider]);
}

/** The model for `id` if it exists and its provider has a key; otherwise null. */
export function resolvePdfModel(
  id: string | null | undefined,
  keys: Record<PdfImportProvider, boolean>,
): PdfImportModel | null {
  if (!id) return availablePdfModels(keys)[0] ?? null;
  const m = PDF_IMPORT_MODELS.find((x) => x.id === id);
  return m && keys[m.provider] ? m : null;
}
