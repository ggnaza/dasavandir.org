"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { RichText } from "@/components/attestation/rich-text";
import {
  MAX_PDF_PAGES,
  mergeChunks,
  planChunks,
  toBundle,
  type ChunkPlan,
  type ChunkResult,
  type MergeResult,
} from "@/lib/attestation-pdf-import";

/**
 * Create a draft test from the test PDF (ADR-0012).
 *
 * 1. Pages are rendered to JPEG here, in the browser (the PDF's own text layer is
 *    ArmSCII-encoded and unusable).
 * 2. Small chunks of pages go to /api/attestation/import/pdf-pages, 3 at a time.
 * 3. The answers are merged into a preview; "Create draft" sends the usual bundle.
 * Answer keys are not read — use "Import answer key" on the test afterwards.
 */

const CONCURRENCY = 3;
const TARGET_WIDTH = 1600;
// The route takes up to 1 MB a page (4 pages stay under Vercel's 4.5 MB body limit).
const MAX_PAGE_BYTES = 950_000;

type ChunkState =
  | { status: "waiting" }
  | { status: "reading" }
  | { status: "done"; questions: number }
  | { status: "failed"; error: string };

interface Page {
  page: number;
  jpeg: Blob;
}

const toJpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));

async function renderPages(file: File, onProgress: (done: number, total: number) => void): Promise<Page[]> {
  await import("@/lib/promise-with-resolvers-polyfill");
  const { pdfjs } = await import("react-pdf");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  if (doc.numPages > MAX_PDF_PAGES) throw new Error(`This PDF has ${doc.numPages} pages; the limit is ${MAX_PDF_PAGES}.`);
  const pages: Page[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const base = page.getViewport({ scale: 1 });
    let scale = Math.min(3, TARGET_WIDTH / base.width);
    let jpeg: Blob | null = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      const vp = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(vp.width);
      canvas.height = Math.ceil(vp.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("This browser cannot draw PDF pages");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      jpeg = await toJpeg(canvas, attempt === 0 ? 0.85 : 0.72);
      canvas.width = 0; // release the bitmap now, not at GC
      canvas.height = 0;
      if (jpeg && jpeg.size <= MAX_PAGE_BYTES) break;
      scale *= 0.8;
    }
    if (!jpeg || jpeg.size > MAX_PAGE_BYTES) throw new Error(`Page ${n} is too large to send`);
    pages.push({ page: n, jpeg });
    page.cleanup();
    onProgress(n, doc.numPages);
  }
  await doc.destroy();
  return pages;
}

type ModelOption = { id: string; label: string; note: string; provider: string };

export function PdfImporter() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [subject, setSubject] = useState("");
  const [title, setTitle] = useState("");
  const [year, setYear] = useState("");
  const [phase, setPhase] = useState<"idle" | "rendering" | "reading" | "review" | "creating">("idle");
  const [rendered, setRendered] = useState({ done: 0, total: 0 });
  const [plans, setPlans] = useState<ChunkPlan[]>([]);
  const [states, setStates] = useState<ChunkState[]>([]);
  const [merged, setMerged] = useState<MergeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Models whose provider has a key on this server (ADR-0012 §4); null while loading.
  const [models, setModels] = useState<ModelOption[] | null>(null);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [modelId, setModelId] = useState("");
  // The model an import was started with: retries of its failed parts use the same one,
  // so one draft is never a mix of two models' readings.
  const usedModelRef = useRef<string>("");
  const pagesRef = useRef<Page[]>([]);
  const resultsRef = useRef<Map<number, ChunkResult>>(new Map());
  const abortRef = useRef<AbortController | null>(null);

  const busy = phase === "rendering" || phase === "reading" || phase === "creating";

  useEffect(() => {
    let live = true;
    fetch("/api/attestation/import/pdf-pages")
      .then(async (r) => {
        if (r.ok) return r.json();
        const b = await r.json().catch(() => ({}));
        throw new Error(b.error ?? `Could not load the AI models (${r.status}). Reload the page.`);
      })
      .then((b: { models?: ModelOption[] }) => {
        if (!live) return;
        const list = b.models ?? [];
        setModels(list);
        setModelId((cur) => cur || list[0]?.id || "");
      })
      .catch((e) => {
        if (!live) return;
        setModelsError(e instanceof Error ? e.message : "Could not load the AI models. Reload the page.");
        setModels([]);
      });
    return () => {
      live = false;
    };
  }, []);

  // Reading costs minutes and money: warn before leaving mid-way.
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = ""; // older Safari / Firefox
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  const setState = (i: number, s: ChunkState) => setStates((prev) => prev.map((x, j) => (j === i ? s : x)));

  async function readChunk(plan: ChunkPlan, signal: AbortSignal): Promise<void> {
    const byNumber = new Map(pagesRef.current.map((p) => [p.page, p]));
    const list = [
      ...plan.main.map((n) => ({ page: n, role: "main" as const })),
      ...plan.context.map((n) => ({ page: n, role: "context" as const })),
    ];
    const form = () => {
      const f = new FormData();
      f.set("meta", JSON.stringify({ subject: subject.trim() || null, model: usedModelRef.current || null, pages: list }));
      for (const p of list) f.set(`page-${p.page}`, byNumber.get(p.page)!.jpeg, `page-${p.page}.jpg`);
      return f;
    };
    for (let attempt = 1; attempt <= 2; attempt++) {
      setState(plan.index, { status: "reading" });
      let res: Response;
      try {
        res = await fetch("/api/attestation/import/pdf-pages", {
          method: "POST",
          body: form(),
          signal,
        });
      } catch (e) {
        if (signal.aborted) throw e;
        if (attempt === 2) return setState(plan.index, { status: "failed", error: "Network error" });
        continue;
      }
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        retryable?: boolean;
        passages?: ChunkResult["passages"];
        questions?: ChunkResult["questions"];
      };
      if (res.ok && body.questions && body.passages) {
        resultsRef.current.set(plan.index, { index: plan.index, passages: body.passages, questions: body.questions });
        return setState(plan.index, { status: "done", questions: body.questions.length });
      }
      if (signal.aborted) return;
      const retry = body.retryable ?? (res.status >= 500 && res.status !== 504);
      const fallback = res.status === 413 ? "These pages are too large to send" : res.status === 504 ? "Timed out" : `Failed (${res.status})`;
      if (!retry || attempt === 2) return setState(plan.index, { status: "failed", error: body.error ?? fallback });
    }
  }

  async function runChunks(indexes: number[], allPlans: ChunkPlan[]) {
    setPhase("reading");
    setError(null);
    const controller = new AbortController();
    abortRef.current = controller;
    const queue = [...indexes];
    const worker = async () => {
      while (queue.length && !controller.signal.aborted) {
        const i = queue.shift()!;
        await readChunk(allPlans[i]!, controller.signal).catch(() => undefined);
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
    if (controller.signal.aborted) return;
    if (resultsRef.current.size === allPlans.length) {
      setMerged(mergeChunks(Array.from(resultsRef.current.values())));
      pagesRef.current = []; // the page images are no longer needed
      setPhase("review");
    } else {
      setPhase("idle");
      setError("Some pages could not be read. Retry them, or start again.");
    }
  }

  async function start() {
    if (!file || !modelId) return;
    usedModelRef.current = modelId;
    setError(null);
    setMerged(null);
    setPlans([]);
    setStates([]);
    resultsRef.current = new Map();
    setPhase("rendering");
    setRendered({ done: 0, total: 0 });
    try {
      pagesRef.current = await renderPages(file, (done, total) => setRendered({ done, total }));
    } catch (e) {
      setPhase("idle");
      setError(e instanceof Error ? e.message : "Could not open this PDF");
      return;
    }
    const p = planChunks(pagesRef.current.length);
    setPlans(p);
    setStates(p.map(() => ({ status: "waiting" })));
    await runChunks(
      p.map((x) => x.index),
      p,
    );
  }

  function cancel() {
    abortRef.current?.abort();
    setPhase("idle");
    setStates((prev) => prev.map((s) => (s.status === "reading" || s.status === "waiting" ? { status: "failed", error: "Stopped" } : s)));
  }

  async function create() {
    if (!merged || !file) return;
    if (!subject.trim() || !title.trim()) {
      setError("Enter the subject and title first");
      return;
    }
    setPhase("creating");
    setError(null);
    const bundle = toBundle(
      {
        subject,
        title,
        year,
        source_note: `Imported from "${file.name}" by AI (${usedLabel}) on ${new Date().toISOString().slice(0, 10)}. Check every question against the PDF.`,
      },
      merged,
    );
    let res: Response;
    try {
      res = await fetch("/api/attestation/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bundle),
      });
    } catch {
      setPhase("review");
      setError("Network error. Your reading is kept; try Create again.");
      return;
    }
    const body = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
    if (!res.ok || !body.id) {
      setPhase("review");
      setError(body.error ?? "Could not create the test");
      return;
    }
    router.push(`/attestation/manage/${body.id}`);
  }

  const usedLabel = models?.find((m) => m.id === usedModelRef.current)?.label ?? (usedModelRef.current || "unknown model");
  const failed = states.map((s, i) => (s.status === "failed" ? i : -1)).filter((i) => i >= 0);
  const flagged = merged?.questions.filter((q) => q.needs_review).length ?? 0;

  return (
    <div className="bg-white rounded-xl border p-4 space-y-3">
      <div>
        <p className="font-medium">Import a test from PDF</p>
        <p className="text-xs text-gray-500">
          AI reads the questions (not the answers) into a draft. Check them against the PDF, then import the answer key on the test page.
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <input className="border rounded-md px-3 py-2 text-sm" placeholder="Subject (e.g. Ֆիզիկա)" maxLength={200} value={subject} onChange={(e) => setSubject(e.target.value)} disabled={phase === "creating"} />
        <input className="border rounded-md px-3 py-2 text-sm" placeholder="Title (e.g. Ֆիզիկա · 2025 · Թեստ 1)" maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} disabled={phase === "creating"} />
        <input className="border rounded-md px-3 py-2 text-sm" placeholder="Year (optional)" value={year} onChange={(e) => setYear(e.target.value)} disabled={phase === "creating"} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          type="file"
          accept="application/pdf,.pdf"
          disabled={busy}
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setMerged(null);
            setPlans([]);
            setStates([]);
            setPhase("idle");
            setError(null);
          }}
          className="text-sm"
        />
        <select
          aria-label="AI model"
          className="border rounded-md px-2 py-2 text-sm"
          value={modelId}
          onChange={(e) => {
            setModelId(e.target.value);
            // One model per test: switching after a partial read discards it, and
            // "Read PDF" starts over with the new model.
            if (plans.length && phase !== "review") {
              setPlans([]);
              setStates([]);
              resultsRef.current = new Map();
            }
          }}
          // Locked only while reading; the model of a started import lives in usedModelRef.
          disabled={busy || !models?.length}
          title={models?.find((m) => m.id === modelId)?.note}
        >
          {models === null && <option value="">Loading models…</option>}
          {models?.length === 0 && <option value="">No AI configured</option>}
          {models?.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
        <button type="button" disabled={!file || busy || !modelId} onClick={() => void start()} className="px-4 py-2 rounded-lg bg-violet-600 text-white text-sm disabled:opacity-50">
          Read PDF
        </button>
        {phase === "reading" && (
          <button type="button" onClick={cancel} className="px-3 py-2 rounded-lg border text-sm">
            Stop
          </button>
        )}
        {phase === "idle" && failed.length > 0 && (
          <button type="button" onClick={() => void runChunks(failed, plans)} className="px-3 py-2 rounded-lg border text-sm">
            Retry {failed.length} failed part{failed.length > 1 ? "s" : ""}
          </button>
        )}
      </div>

      {models?.length === 0 && (
        <p className="text-sm text-amber-700">
          {modelsError ?? "No AI provider key is set on this server, so PDFs cannot be read. Ask an admin to add one."}
        </p>
      )}
      {models && models.length > 0 && !busy && (
        <p className="text-xs text-gray-500">{models.find((m) => m.id === modelId)?.note}</p>
      )}

      {phase === "rendering" && (
        <p className="text-sm text-gray-600">
          Preparing pages… {rendered.done}/{rendered.total || "?"}
        </p>
      )}

      {plans.length > 0 && phase !== "review" && phase !== "creating" && (
        <ul className="text-sm space-y-1" aria-live="polite">
          {plans.map((p, i) => {
            const s = states[i];
            const pagesLabel = p.main.length > 1 ? `Pages ${p.main[0]}–${p.main[p.main.length - 1]}` : `Page ${p.main[0]}`;
            return (
              <li key={p.index} className="flex gap-2">
                <span className="w-28 text-gray-600">{pagesLabel}</span>
                {s?.status === "waiting" && <span className="text-gray-400">waiting</span>}
                {s?.status === "reading" && <span className="text-violet-700">reading… (up to 2–3 min)</span>}
                {s?.status === "done" && <span className="text-green-700">✓ {s.questions} question{s.questions === 1 ? "" : "s"}</span>}
                {s?.status === "failed" && <span className="text-red-600">✗ {s.error}</span>}
              </li>
            );
          })}
        </ul>
      )}

      {merged && (phase === "review" || phase === "creating") && (
        <div className="space-y-3 border-t pt-3">
          <p className="text-sm">
            Read <b>{merged.questions.length}</b> questions and <b>{merged.passages.length}</b> shared passages with {usedLabel}.{" "}
            {flagged > 0 ? (
              <span className="text-amber-700">{flagged} marked for review.</span>
            ) : (
              <span className="text-gray-600">None marked for review.</span>
            )}
          </p>
          {merged.warnings.length > 0 && (
            <ul className="text-sm text-amber-700 list-disc pl-5">
              {merged.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          <p className="text-xs text-gray-500">
            AI can misread letters, numbers and signs. The test is created as a draft; compare each question with the PDF before publishing.
          </p>
          <details>
            <summary className="text-sm text-violet-700 cursor-pointer">Preview questions</summary>
            <ol className="mt-2 space-y-2 max-h-[28rem] overflow-y-auto pr-2">
              {merged.questions.map((q) => (
                <li key={q.number} className={`border rounded p-2 text-sm ${q.needs_review ? "border-amber-400 bg-amber-50" : ""}`}>
                  <div className="text-xs text-gray-500">
                    Q{q.number} · {q.answer_type}
                    {q.options.length > 0 && ` · ${q.options.length} options`}
                  </div>
                  <RichText text={q.prompt} />
                  {q.review_note && <p className="text-xs text-amber-800 mt-1">{q.review_note}</p>}
                </li>
              ))}
            </ol>
          </details>
          <button
            type="button"
            disabled={phase === "creating" || merged.questions.length === 0}
            onClick={() => void create()}
            className="px-4 py-2 rounded-lg bg-violet-600 text-white text-sm disabled:opacity-50"
          >
            {phase === "creating" ? "Creating…" : "Create draft test"}
          </button>
        </div>
      )}

      {error && <p className="text-red-600 text-sm">{error}</p>}
    </div>
  );
}
