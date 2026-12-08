"use client";

import { useEffect, useRef, useState } from "react";
import type { Lang } from "@/lib/i18n";
import type { Block } from "@/lib/landing/blocks";
import type { CoursePreview } from "@/lib/landing/course-preview";
import { BlockView } from "@/components/landing/block-views";

interface Turn { role: "user" | "assistant"; content: string; error?: boolean }

const IDEAS = [
  "Make the hero headline shorter and punchier, in both languages",
  "Add a section with 3 testimonials from teachers after the courses",
  "Change the About section background to light grey and make key words bold",
  "Translate any missing Armenian texts",
];

/**
 * "AI assistant" tab: the admin asks for changes in plain words (English or Armenian);
 * Claude rewrites the page, the preview updates, and nothing is saved until Save.
 */
export function AiTab({ blocks, onApply, lang, courses }: { blocks: Block[]; onApply: (b: Block[]) => void; lang: Lang; courses: CoursePreview[] }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState<Block[][]>([]);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [turns, busy]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    const history = turns.filter((t) => !t.error).map(({ role, content }) => ({ role, content }));
    setTurns((t) => [...t, { role: "user", content: message }]);
    setInput("");
    setBusy(true);
    try {
      const res = await fetch("/api/admin/pages/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ blocks, history, message }),
      });
      const d = (await res.json().catch(() => ({}))) as { reply?: string; blocks?: Block[] | null; error?: string };
      if (!res.ok) throw new Error(d.error || `Request failed (${res.status})`);
      if (d.blocks) {
        setUndo((u) => [...u.slice(-9), blocks]);
        onApply(d.blocks);
      }
      setTurns((t) => [...t, { role: "assistant", content: d.reply || "Done." }]);
    } catch (e) {
      setTurns((t) => [...t, { role: "assistant", content: e instanceof Error ? e.message : "Something went wrong.", error: true }]);
    } finally {
      setBusy(false);
    }
  }

  function undoLast() {
    const prev = undo[undo.length - 1];
    if (!prev) return;
    onApply(prev);
    setUndo((u) => u.slice(0, -1));
    setTurns((t) => [...t, { role: "assistant", content: "↩ Undone — the page is back to how it was before my last change." }]);
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[380px_1fr]">
      {/* Chat */}
      <div className="flex h-[75vh] flex-col rounded-xl border bg-white">
        <div className="border-b px-4 py-3">
          <p className="text-sm font-semibold text-gray-800">✨ AI assistant <span className="font-normal text-gray-400">· Claude</span></p>
          <p className="text-xs text-gray-500">Describe a change in English or Armenian. The preview updates; click <b>Save</b> at the top to publish.</p>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {turns.length === 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-gray-500">Try:</p>
              {IDEAS.map((i) => (
                <button key={i} onClick={() => void send(i)} className="block w-full rounded-lg border border-gray-200 px-3 py-2 text-left text-xs text-gray-700 hover:border-[#7000E3]/40 hover:bg-[#7000E3]/5">{i}</button>
              ))}
            </div>
          )}
          {turns.map((t, i) => (
            <div key={i} className={`max-w-[90%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm ${t.role === "user" ? "ml-auto bg-[#7000E3] text-white" : t.error ? "bg-red-50 text-red-700" : "bg-gray-100 text-gray-800"}`}>
              {t.content}
            </div>
          ))}
          {busy && <div className="w-fit animate-pulse rounded-2xl bg-gray-100 px-3 py-2 text-sm text-gray-500">Working on the page… (can take up to a minute)</div>}
          <div ref={endRef} />
        </div>
        <div className="border-t p-3">
          {undo.length > 0 && (
            <button onClick={undoLast} disabled={busy} className="mb-2 text-xs text-gray-500 underline hover:text-gray-800 disabled:opacity-40">↩ Undo last AI change</button>
          )}
          <div className="flex gap-2">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(input); } }}
              placeholder="e.g. Make the courses title bigger and orange…"
              rows={2}
              disabled={busy}
              className="flex-1 resize-none rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#7000E3]/40"
            />
            <button onClick={() => void send(input)} disabled={busy || !input.trim()} className="rounded-lg bg-[#7000E3] px-4 text-sm font-medium text-white disabled:opacity-40">Send</button>
          </div>
        </div>
      </div>

      {/* Live preview */}
      <div className={`h-[75vh] overflow-y-auto rounded-xl border bg-white font-body ${lang === "hy" ? "aei-hy" : ""}`}>
        {blocks.length === 0 && <div className="p-8 text-center text-sm text-gray-400">No sections yet.</div>}
        {blocks.map((b) => (
          <div key={b.id} className="relative">
            {!b.visible && <span className="absolute right-2 top-2 z-10 rounded bg-gray-800/70 px-2 py-0.5 text-xs text-white">Hidden</span>}
            <div style={{ opacity: b.visible ? 1 : 0.4 }}>
              <BlockView block={{ ...b, visible: true }} ctx={{ lang, onAuth: () => {}, courses, editing: true }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
