"use client";

import { useEffect, useState } from "react";
import { blockList, type Block } from "@/lib/landing/blocks";

/**
 * "Code" tab: the whole page as editable JSON. "Apply" checks it against the same rules
 * the server saves with; nothing is saved until the admin clicks Save at the top.
 */
export function CodeTab({ blocks, onApply }: { blocks: Block[]; onApply: (b: Block[]) => void }) {
  const pretty = (b: Block[]) => JSON.stringify(b, null, 2);
  const [text, setText] = useState(() => pretty(blocks));
  const [errors, setErrors] = useState<string[]>([]);
  const [ok, setOk] = useState(false);

  // When the page changes elsewhere (visual editor / AI), refresh the code.
  useEffect(() => { setText(pretty(blocks)); setErrors([]); }, [blocks]);

  const changed = text !== pretty(blocks);

  function apply() {
    setOk(false);
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch (e) {
      setErrors([`Not valid JSON: ${e instanceof Error ? e.message : ""}`]);
      return;
    }
    const parsed = blockList.safeParse(json);
    if (!parsed.success) {
      setErrors(parsed.error.issues.slice(0, 10).map((i) => `Section ${typeof i.path[0] === "number" ? i.path[0] + 1 : "?"} → ${i.path.slice(1).join(".") || "(section)"}: ${i.message}`));
      return;
    }
    const ids = parsed.data.map((b) => b.id);
    const dup = ids.find((id, i) => ids.indexOf(id) !== i);
    if (dup) { setErrors([`Two sections share the id "${dup}" — every id must be different.`]); return; }
    setErrors([]);
    onApply(parsed.data);
    setOk(true);
    setTimeout(() => setOk(false), 2500);
  }

  return (
    <div className="rounded-xl border bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-gray-600">
          The whole page as code. Edit, then <b>Apply</b> (checks for mistakes) and <b>Save</b> at the top.
        </p>
        <div className="flex gap-2">
          <button onClick={() => { setText(pretty(blocks)); setErrors([]); }} disabled={!changed} className="rounded-lg border px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-40">Undo my code edits</button>
          <button onClick={() => void navigator.clipboard?.writeText(text)} className="rounded-lg border px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50">Copy</button>
          <button onClick={apply} disabled={!changed} className="rounded-lg bg-[#7000E3] px-4 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-40">Apply</button>
        </div>
      </div>
      {errors.length > 0 && (
        <ul className="mb-3 list-disc rounded-lg bg-red-50 py-2 pl-7 pr-3 text-xs text-red-700">
          {errors.map((e) => <li key={e}>{e}</li>)}
        </ul>
      )}
      {ok && <p className="mb-3 text-sm text-green-600">Applied — check the Visual editor preview, then Save.</p>}
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false}
        className="h-[70vh] w-full rounded-lg border border-gray-200 bg-[#1e1e1e] p-3 font-mono text-xs leading-relaxed text-[#d4d4d4] focus:outline-none focus:ring-2 focus:ring-[#7000E3]"
      />
    </div>
  );
}
