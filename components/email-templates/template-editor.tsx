"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
// Types only: the renderer (and sanitize-html) stays on the server; the preview is the server's render.
import type { Block, BlockType, Design, TemplateKind } from "@/lib/email-template";

const RichTextField = dynamic(() => import("./rich-text-field").then((m) => m.RichTextField), {
  ssr: false,
  loading: () => <div className="min-h-[120px] rounded-lg border bg-gray-50" />,
});

interface KindInfo {
  label: string;
  variables: { token: string; label: string; sample: string }[];
  audiences: boolean;
  list: boolean;
}

interface Loaded {
  subject: string;
  design: Design;
  source: "course" | "global" | "default";
  own: boolean;
  fallbackSource: "global" | "default";
  info: KindInfo;
  warnings: string[];
  tableMissing: boolean;
}

const BLOCK_LABEL: Record<BlockType, string> = {
  header: "Header bar",
  heading: "Heading",
  text: "Text",
  image: "Image",
  button: "Button",
  list: "Test list",
  divider: "Divider",
  spacer: "Spacer",
};

const newId = () => `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

function newBlock(type: BlockType): Block {
  const id = newId();
  const show = "all" as const;
  switch (type) {
    case "header": return { type, id, show, text: "Dasavandir.org", logoUrl: "", logoWidth: 160, color: "#EC5328", textColor: "#ffffff", align: "left" };
    case "heading": return { type, id, show, text: "Heading", size: "lg", color: "#111827", align: "left" };
    case "text": return { type, id, show, html: "<p>Write something…</p>", color: "#374151", size: "md", align: "left" };
    case "image": return { type, id, show, url: "", alt: "", width: 100, href: "", align: "center" };
    case "button": return { type, id, show, label: "Open →", url: "{link}", color: "#EC5328", textColor: "#ffffff", align: "left" };
    case "list": return { type, id, show, color: "#111827" };
    case "divider": return { type, id, show, color: "#e5e7eb" };
    case "spacer": return { type, id, show, height: 24 };
  }
}

function summary(b: Block): string {
  const strip = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  switch (b.type) {
    case "header": return b.logoUrl ? "Logo" : b.text;
    case "heading": return b.text;
    case "text": return strip(b.html);
    case "image": return b.alt || (b.url ? "Image" : "No image yet");
    case "button": return b.label;
    case "list": return "The recipient's tests";
    case "divider": return "Line";
    case "spacer": return `${b.height}px`;
  }
}

const SHOW_LABEL = { all: "Everyone", new: "New account only", existing: "Existing account only" } as const;

/**
 * Block editor for one invitation email (ADR-0015). `courseId` edits that course's
 * own version; without it, the global one.
 */
export function TemplateEditor({ kind, courseId = null, intro, onDirtyChange }: { kind: TemplateKind; courseId?: string | null; intro?: React.ReactNode; onDirtyChange?: (dirty: boolean) => void }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [design, setDesign] = useState<Design | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<null | "save" | "test" | "reset">(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [preview, setPreview] = useState<{ html: string; warnings: string[]; error?: string } | null>(null);
  const [audience, setAudience] = useState<"new" | "existing">("new");
  const [width, setWidth] = useState<"desktop" | "mobile">("desktop");
  const [resetKey, setResetKey] = useState(0);

  const qs = `kind=${kind}${courseId ? `&course_id=${courseId}` : ""}`;

  const load = useCallback(async () => {
    setLoadError(null);
    const res = await fetch(`/api/email-templates?${qs}`);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      setLoadError(body.error ?? (res.status === 401 ? "Your session expired — sign in again." : "Could not load the email"));
      return;
    }
    setLoaded(body as Loaded);
    setSubject(body.subject);
    setDesign(body.design);
    setSelected(null);
    setDirty(false);
    setResetKey((k) => k + 1);
  }, [qs]);

  useEffect(() => {
    void load();
  }, [load]);

  // Don't lose unsaved work to a closed tab or a reload.
  useEffect(() => {
    onDirtyChange?.(dirty);
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, onDirtyChange]);

  // Live preview: the server renders the draft (exactly what would be sent).
  const seq = useRef(0);
  useEffect(() => {
    if (!design) return;
    const mine = ++seq.current;
    const t = setTimeout(async () => {
      const res = await fetch("/api/email-templates/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, course_id: courseId, subject, design, audience }),
      });
      const body = await res.json().catch(() => ({}));
      if (mine !== seq.current) return;
      if (res.ok) setPreview({ html: body.html, warnings: body.warnings ?? [] });
      else setPreview((p) => ({ html: p?.html ?? "", warnings: [], error: body.error ?? "Preview failed" }));
    }, 400);
    return () => clearTimeout(t);
  }, [design, subject, audience, kind, courseId]);

  // Functional updates: an image upload finishing later must not overwrite edits made meanwhile.
  const edit = (fn: (d: Design) => Design) => {
    setDesign((d) => (d ? fn(d) : d));
    setDirty(true);
    setNotice(null);
  };
  const change = (next: Design) => edit(() => next);
  const updateBlock = (id: string, patch: Partial<Block>) =>
    edit((d) => ({ ...d, blocks: d.blocks.map((b) => (b.id === id ? ({ ...b, ...patch } as Block) : b)) }));
  const addBlock = (type: BlockType) => {
    if (!design) return;
    const b = newBlock(type);
    const at = selected ? design.blocks.findIndex((x) => x.id === selected) + 1 : design.blocks.length;
    const blocks = [...design.blocks];
    blocks.splice(at, 0, b);
    change({ ...design, blocks });
    setSelected(b.id);
  };
  const removeBlock = (id: string) => edit((d) => ({ ...d, blocks: d.blocks.filter((b) => b.id !== id) }));
  const duplicateBlock = (id: string) => {
    if (!design) return;
    const i = design.blocks.findIndex((b) => b.id === id);
    const copy = { ...design.blocks[i], id: newId() } as Block;
    const blocks = [...design.blocks];
    blocks.splice(i + 1, 0, copy);
    change({ ...design, blocks });
    setSelected(copy.id);
  };
  const move = (id: string, by: number) => {
    if (!design) return;
    const i = design.blocks.findIndex((b) => b.id === id);
    const j = i + by;
    if (j < 0 || j >= design.blocks.length) return;
    change({ ...design, blocks: arrayMove(design.blocks, i, j) });
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = (e: DragEndEvent) => {
    if (!design || !e.over || e.active.id === e.over.id) return;
    const from = design.blocks.findIndex((b) => b.id === e.active.id);
    const to = design.blocks.findIndex((b) => b.id === e.over!.id);
    change({ ...design, blocks: arrayMove(design.blocks, from, to) });
  };

  async function save() {
    if (!design) return;
    setBusy("save");
    setNotice(null);
    const res = await fetch("/api/email-templates", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, course_id: courseId, subject, design }),
    });
    const body = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) return setNotice({ kind: "error", text: body.error ?? `Could not save (${res.status})` });
    setDesign(body.design);
    setSubject(body.subject);
    setDirty(false);
    setResetKey((k) => k + 1); // the open text field shows the server-cleaned version
    setLoaded((l) => (l ? { ...l, own: true, source: courseId ? "course" : "global", warnings: body.warnings ?? [] } : l));
    setNotice({ kind: "ok", text: "Saved. New invitations use this email from now on." });
  }

  async function sendTest() {
    if (!design) return;
    setBusy("test");
    setNotice(null);
    const res = await fetch("/api/email-templates/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, course_id: courseId, subject, design, audience }),
    });
    const body = await res.json().catch(() => ({}));
    setBusy(null);
    if (res.status === 429) return setNotice({ kind: "error", text: "Too many test emails — try again in an hour." });
    if (!res.ok) return setNotice({ kind: "error", text: body.error ?? `Could not send (${res.status})` });
    setNotice({ kind: "ok", text: `Test sent to ${body.to}. Sample values are used for the name, course and link.` });
  }

  async function reset() {
    const target = loaded?.fallbackSource === "global" ? "the platform's default for this email" : "the built-in email";
    if (!window.confirm(`Discard this version and go back to ${target}?`)) return;
    setBusy("reset");
    setNotice(null);
    const res = await fetch(`/api/email-templates?${qs}`, { method: "DELETE" });
    const body = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) return setNotice({ kind: "error", text: body.error ?? "Could not reset" });
    await load();
    setNotice({ kind: "ok", text: `Back to ${target}.` });
  }

  if (loadError) return <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{loadError}</p>;
  if (!loaded || !design) return <p className="text-sm text-gray-500">Loading email…</p>;

  const info = loaded.info;
  const sel = design.blocks.find((b) => b.id === selected) ?? null;
  const sourceText = loaded.own
    ? courseId ? "This course has its own version of this email." : "This is the saved default."
    : loaded.source === "global" ? "Using the platform's default — saving creates this course's own version." : "Using the built-in email — saving replaces it.";

  return (
    <div className="space-y-4">
      {intro}
      {loaded.tableMissing && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Email templates aren&apos;t set up in the database yet, so changes can&apos;t be saved. The built-in emails are still sent.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-gray-600">{sourceText}</span>
        <div className="ml-auto flex flex-wrap gap-2">
          {loaded.own && (
            <button type="button" onClick={reset} disabled={!!busy} className="rounded-lg border px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50">
              {busy === "reset" ? "Resetting…" : "Reset to default"}
            </button>
          )}
          <button type="button" onClick={sendTest} disabled={!!busy} className="rounded-lg border px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50">
            {busy === "test" ? "Sending…" : "Send test to me"}
          </button>
          <button type="button" onClick={save} disabled={!!busy || !dirty} className="rounded-lg bg-gray-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-40">
            {busy === "save" ? "Saving…" : dirty ? "Save" : "Saved"}
          </button>
        </div>
      </div>
      {notice && (
        <p role="status" className={`rounded-lg px-3 py-2 text-sm ${notice.kind === "ok" ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>{notice.text}</p>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* ------------------------------------------------ editor */}
        <div className="space-y-4">
          <label className="block">
            <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">Subject line</span>
            <input value={subject} onChange={(e) => { setSubject(e.target.value); setDirty(true); setNotice(null); }} maxLength={200} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" aria-label="Subject line" />
          </label>
          <VariableHelp info={info} />

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Blocks</p>
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
              <SortableContext items={design.blocks.map((b) => b.id)} strategy={verticalListSortingStrategy}>
                <ul className="space-y-2">
                  {design.blocks.map((b, i) => (
                    <SortableBlock
                      key={b.id}
                      block={b}
                      open={b.id === selected}
                      showAudience={info.audiences}
                      onSelect={() => setSelected(b.id === selected ? null : b.id)}
                      onUp={i > 0 ? () => move(b.id, -1) : undefined}
                      onDown={i < design.blocks.length - 1 ? () => move(b.id, 1) : undefined}
                      onDuplicate={() => duplicateBlock(b.id)}
                      onRemove={() => removeBlock(b.id)}
                    >
                      {sel && sel.id === b.id && (
                        <BlockProperties key={`${b.id}-${resetKey}`} block={sel} info={info} onChange={(patch) => updateBlock(b.id, patch)} />
                      )}
                    </SortableBlock>
                  ))}
                </ul>
              </SortableContext>
            </DndContext>
            {design.blocks.length === 0 && <p className="rounded-lg border border-dashed px-3 py-6 text-center text-sm text-gray-500">No blocks yet — add one below.</p>}
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Add a block{selected ? " (below the open one)" : ""}</p>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(BLOCK_LABEL) as BlockType[])
                .filter((t) => t !== "list" || info.list)
                .map((t) => (
                  <button key={t} type="button" onClick={() => addBlock(t)} className="rounded-lg border bg-white px-3 py-1.5 text-sm text-gray-700 hover:border-gray-400">
                    + {BLOCK_LABEL[t]}
                  </button>
                ))}
            </div>
          </div>

          <details className="rounded-lg border bg-white px-3 py-2">
            <summary className="cursor-pointer text-sm font-medium text-gray-700">Page style</summary>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <ColorField label="Page background" value={design.settings.background} onChange={(v) => change({ ...design, settings: { ...design.settings, background: v } })} />
              <ColorField label="Card background" value={design.settings.contentBackground} onChange={(v) => change({ ...design, settings: { ...design.settings, contentBackground: v } })} />
              <label className="text-sm">
                <span className="text-xs text-gray-500">Font</span>
                <select value={design.settings.font} onChange={(e) => change({ ...design, settings: { ...design.settings, font: e.target.value as "sans" | "serif" } })} className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm">
                  <option value="sans">Sans-serif</option>
                  <option value="serif">Serif</option>
                </select>
              </label>
            </div>
          </details>
        </div>

        {/* ------------------------------------------------ preview */}
        <div className="lg:sticky lg:top-4 lg:self-start">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Preview</p>
            {info.audiences && (
              <div className="flex rounded-lg border text-xs" role="group" aria-label="Preview as">
                {(["new", "existing"] as const).map((a) => (
                  <button key={a} type="button" onClick={() => setAudience(a)} className={`px-2 py-1 ${audience === a ? "bg-gray-900 text-white" : "text-gray-600"}`}>
                    {a === "new" ? "New account" : "Has an account"}
                  </button>
                ))}
              </div>
            )}
            <div className="ml-auto flex rounded-lg border text-xs" role="group" aria-label="Preview width">
              {(["desktop", "mobile"] as const).map((w) => (
                <button key={w} type="button" onClick={() => setWidth(w)} className={`px-2 py-1 ${width === w ? "bg-gray-900 text-white" : "text-gray-600"}`}>
                  {w === "desktop" ? "Desktop" : "Mobile"}
                </button>
              ))}
            </div>
          </div>
          {preview?.error && <p className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{preview.error}</p>}
          {(preview?.warnings ?? []).map((w) => (
            <p key={w} className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{w}</p>
          ))}
          <div className="overflow-hidden rounded-xl border bg-gray-100">
            <iframe
              title="Email preview"
              sandbox=""
              srcDoc={preview?.html ?? ""}
              className="mx-auto block h-[640px] bg-white"
              style={{ width: width === "desktop" ? "100%" : 375 }}
            />
          </div>
          <p className="mt-2 text-xs text-gray-500">Sample values are shown for the name, course and link. Links in the preview don&apos;t open.</p>
        </div>
      </div>
    </div>
  );
}

function VariableHelp({ info }: { info: KindInfo }) {
  return (
    <p className="text-xs text-gray-500">
      Personalise with{" "}
      {info.variables.map((v, i) => (
        <span key={v.token}>
          {i > 0 && ", "}
          <code className="rounded bg-orange-50 px-1 text-orange-700">{`{${v.token}}`}</code> {v.label.toLowerCase()}
        </span>
      ))}
      . Each recipient gets their own values.
    </p>
  );
}

function SortableBlock({
  block, open, showAudience, onSelect, onUp, onDown, onDuplicate, onRemove, children,
}: {
  block: Block;
  open: boolean;
  showAudience: boolean;
  onSelect: () => void;
  onUp?: () => void;
  onDown?: () => void;
  onDuplicate: () => void;
  onRemove: () => void;
  children?: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: block.id });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`rounded-lg border bg-white ${open ? "border-gray-900" : ""} ${isDragging ? "opacity-60 shadow-lg" : ""}`}>
      <div className="flex items-center gap-2 px-2 py-2">
        <button type="button" {...attributes} {...listeners} className="cursor-grab px-1 text-gray-400 hover:text-gray-700" aria-label={`Drag ${BLOCK_LABEL[block.type]}`}>⋮⋮</button>
        <button type="button" onClick={onSelect} className="flex min-w-0 flex-1 items-baseline gap-2 text-left" aria-expanded={open}>
          <span className="shrink-0 text-xs font-semibold uppercase tracking-wide text-gray-500">{BLOCK_LABEL[block.type]}</span>
          <span className="truncate text-sm text-gray-800">{summary(block)}</span>
          {showAudience && block.show !== "all" && (
            <span className="shrink-0 rounded bg-blue-50 px-1.5 text-[11px] text-blue-700">{SHOW_LABEL[block.show]}</span>
          )}
        </button>
        <div className="flex shrink-0 items-center text-gray-500">
          <button type="button" onClick={onUp} disabled={!onUp} className="px-1 hover:text-gray-900 disabled:opacity-30" aria-label="Move up">▲</button>
          <button type="button" onClick={onDown} disabled={!onDown} className="px-1 hover:text-gray-900 disabled:opacity-30" aria-label="Move down">▼</button>
          <button type="button" onClick={onDuplicate} className="px-1 text-xs hover:text-gray-900" aria-label="Duplicate">Copy</button>
          <button type="button" onClick={onRemove} className="px-1 text-xs text-red-600 hover:text-red-800" aria-label="Delete">Delete</button>
        </div>
      </div>
      {children && <div className="border-t px-3 py-3">{children}</div>}
    </li>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <label className="text-sm">
      <span className="text-xs text-gray-500">{label}</span>
      <span className="mt-1 flex items-center gap-2">
        <input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"} onChange={(e) => onChange(e.target.value)} className="h-8 w-10 cursor-pointer rounded border p-0.5" aria-label={label} />
        <input
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(e.target.value)) onChange(e.target.value);
          }}
          className="w-24 rounded-lg border px-2 py-1 font-mono text-xs"
          aria-label={`${label} hex`}
        />
      </span>
    </label>
  );
}

function AlignField({ value, onChange }: { value: "left" | "center" | "right"; onChange: (v: "left" | "center" | "right") => void }) {
  return (
    <div className="text-sm">
      <span className="text-xs text-gray-500">Alignment</span>
      <div className="mt-1 flex rounded-lg border text-xs" role="group" aria-label="Alignment">
        {(["left", "center", "right"] as const).map((a) => (
          <button key={a} type="button" onClick={() => onChange(a)} className={`flex-1 px-2 py-1.5 capitalize ${value === a ? "bg-gray-900 text-white" : "text-gray-600"}`}>{a}</button>
        ))}
      </div>
    </div>
  );
}

function TextInput({ label, value, onChange, placeholder, maxLength = 500 }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; maxLength?: number }) {
  return (
    <label className="block text-sm">
      <span className="text-xs text-gray-500">{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} maxLength={maxLength} className="mt-1 w-full rounded-lg border px-3 py-1.5 text-sm" aria-label={label} />
    </label>
  );
}

function ImageUpload({ onUploaded }: { onUploaded: (url: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="text-sm">
      <label className="inline-flex cursor-pointer items-center rounded-lg border bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">
        {busy ? "Uploading…" : "Upload image"}
        <input
          type="file"
          accept="image/jpeg,image/png,image/gif,image/webp"
          className="hidden"
          disabled={busy}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            setBusy(true);
            setError(null);
            const fd = new FormData();
            fd.append("file", file);
            const res = await fetch("/api/email-templates/upload", { method: "POST", body: fd });
            const body = await res.json().catch(() => ({}));
            setBusy(false);
            if (!res.ok) return setError(body.error ?? (res.status === 429 ? "Too many uploads — try later." : "Upload failed"));
            onUploaded(body.url);
          }}
        />
      </label>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

function BlockProperties({ block, info, onChange }: { block: Block; info: KindInfo; onChange: (patch: Partial<Block>) => void }) {
  const audience = info.audiences && (
    <label className="block text-sm">
      <span className="text-xs text-gray-500">Show to</span>
      <select value={block.show} onChange={(e) => onChange({ show: e.target.value as Block["show"] })} className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm">
        <option value="all">Everyone</option>
        <option value="new">Teachers without an account (get a create-password link)</option>
        <option value="existing">Teachers who already have an account</option>
      </select>
    </label>
  );

  switch (block.type) {
    case "header":
      return (
        <div className="space-y-3">
          <TextInput label="Text (also the logo's alt text)" value={block.text} onChange={(text) => onChange({ text })} />
          <div className="flex flex-wrap items-end gap-3">
            <ImageUpload onUploaded={(logoUrl) => onChange({ logoUrl })} />
            {block.logoUrl && <button type="button" onClick={() => onChange({ logoUrl: "" })} className="text-xs text-red-600">Remove logo</button>}
          </div>
          <TextInput label="…or logo address (https://)" value={block.logoUrl} onChange={(logoUrl) => onChange({ logoUrl })} maxLength={2000} />
          {block.logoUrl && (
            <label className="block text-sm">
              <span className="text-xs text-gray-500">Logo width: {block.logoWidth}px</span>
              <input type="range" min={40} max={520} value={block.logoWidth} onChange={(e) => onChange({ logoWidth: Number(e.target.value) })} className="w-full" />
            </label>
          )}
          <div className="grid grid-cols-2 gap-3">
            <ColorField label="Bar colour" value={block.color} onChange={(color) => onChange({ color })} />
            <ColorField label="Text colour" value={block.textColor} onChange={(textColor) => onChange({ textColor })} />
          </div>
          <AlignField value={block.align} onChange={(align) => onChange({ align })} />
          {audience}
        </div>
      );
    case "heading":
      return (
        <div className="space-y-3">
          <TextInput label="Heading" value={block.text} onChange={(text) => onChange({ text })} />
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm">
              <span className="text-xs text-gray-500">Size</span>
              <select value={block.size} onChange={(e) => onChange({ size: e.target.value as "lg" | "md" | "sm" })} className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm">
                <option value="lg">Large</option>
                <option value="md">Medium</option>
                <option value="sm">Small</option>
              </select>
            </label>
            <ColorField label="Colour" value={block.color} onChange={(color) => onChange({ color })} />
          </div>
          <AlignField value={block.align} onChange={(align) => onChange({ align })} />
          {audience}
        </div>
      );
    case "text":
      return (
        <div className="space-y-3">
          <RichTextField value={block.html} onChange={(html) => onChange({ html })} variables={info.variables} />
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm">
              <span className="text-xs text-gray-500">Size</span>
              <select value={block.size} onChange={(e) => onChange({ size: e.target.value as "md" | "sm" })} className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm">
                <option value="md">Normal</option>
                <option value="sm">Small</option>
              </select>
            </label>
            <ColorField label="Base colour" value={block.color} onChange={(color) => onChange({ color })} />
          </div>
          <AlignField value={block.align} onChange={(align) => onChange({ align })} />
          {audience}
        </div>
      );
    case "image":
      return (
        <div className="space-y-3">
          <ImageUpload onUploaded={(url) => onChange({ url })} />
          <TextInput label="…or image address (https://)" value={block.url} onChange={(url) => onChange({ url })} maxLength={2000} />
          <TextInput label="Description (shown if images are blocked)" value={block.alt} onChange={(alt) => onChange({ alt })} />
          <label className="block text-sm">
            <span className="text-xs text-gray-500">Width: {block.width}%</span>
            <input type="range" min={10} max={100} value={block.width} onChange={(e) => onChange({ width: Number(e.target.value) })} className="w-full" />
          </label>
          <TextInput label="Link when clicked (optional)" value={block.href} onChange={(href) => onChange({ href })} placeholder="https://… or {link}" maxLength={2000} />
          <AlignField value={block.align} onChange={(align) => onChange({ align })} />
          {audience}
        </div>
      );
    case "button":
      return (
        <div className="space-y-3">
          <TextInput label="Button text" value={block.label} onChange={(label) => onChange({ label })} />
          <label className="block text-sm">
            <span className="text-xs text-gray-500">Opens</span>
            <select
              value={block.url === "{link}" ? "link" : "custom"}
              onChange={(e) => onChange({ url: e.target.value === "link" ? "{link}" : "https://" })}
              className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm"
            >
              <option value="link">The recipient&apos;s own link ({info.variables.find((v) => v.token === "link")?.label.toLowerCase()})</option>
              <option value="custom">Another address</option>
            </select>
          </label>
          {block.url !== "{link}" && <TextInput label="Address" value={block.url} onChange={(url) => onChange({ url })} placeholder="https://…" maxLength={2000} />}
          <div className="grid grid-cols-2 gap-3">
            <ColorField label="Button colour" value={block.color} onChange={(color) => onChange({ color })} />
            <ColorField label="Text colour" value={block.textColor} onChange={(textColor) => onChange({ textColor })} />
          </div>
          <AlignField value={block.align} onChange={(align) => onChange({ align })} />
          {audience}
        </div>
      );
    case "list":
      return (
        <div className="space-y-3">
          <p className="text-xs text-gray-500">Lists the tests this teacher is invited to, with their time limits.</p>
          <ColorField label="Colour" value={block.color} onChange={(color) => onChange({ color })} />
          {audience}
        </div>
      );
    case "divider":
      return (
        <div className="space-y-3">
          <ColorField label="Line colour" value={block.color} onChange={(color) => onChange({ color })} />
          {audience}
        </div>
      );
    case "spacer":
      return (
        <div className="space-y-3">
          <label className="block text-sm">
            <span className="text-xs text-gray-500">Height: {block.height}px</span>
            <input type="range" min={4} max={120} value={block.height} onChange={(e) => onChange({ height: Number(e.target.value) })} className="w-full" />
          </label>
          {audience}
        </div>
      );
  }
}
