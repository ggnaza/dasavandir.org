"use client";

import { useMemo, useState } from "react";
import { MAX_ROSTER_ROWS, buildRoster, parseDelimited, type RosterTest } from "@/lib/attestation-roster";

/** Rows per request; the server accepts at most 25 (ADR-0013). */
const BATCH = 25;

interface BatchResult {
  added: string[];
  created: string[];
  already: string[];
  managers: string[];
  invalid: string[];
  failed: { email: string; reason: string }[];
  recentlySent: string[];
  emailed: number;
}

/**
 * Bulk invite from a roster: name, email and subject(s) per teacher, from a pasted
 * range, an Excel/CSV file or a Google Sheet link. Everything is previewed before
 * anything is sent; only ready rows are invited (ADR-0013).
 */
export function BulkInvite({ tests, onDone }: { tests: RosterTest[]; onDone: () => Promise<void> | void }) {
  const [open, setOpen] = useState(false);
  const [table, setTable] = useState<string[][] | null>(null);
  const [source, setSource] = useState("");
  const [paste, setPaste] = useState("");
  const [link, setLink] = useState("");
  const [defaults, setDefaults] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<BatchResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const roster = useMemo(() => (table ? buildRoster(table, tests, Array.from(defaults)) : null), [table, tests, defaults]);
  const subjectOf = useMemo(() => new Map(tests.map((t) => [t.id, t.subject])), [tests]);
  const ready = roster?.rows.filter((r) => r.ready) ?? [];
  const problems = roster?.rows.filter((r) => !r.ready) ?? [];

  function use(t: string[][], from: string) {
    setTable(t);
    setSource(from);
    setDefaults(new Set()); // defaults chosen for an earlier list must not carry over
    setResult(null);
    setError(null);
  }

  async function readFile(file: File) {
    setError(null);
    setLoading(true);
    try {
      if (/\.csv$/i.test(file.name) || file.type === "text/csv") {
        use(parseDelimited(await file.text()), file.name);
      } else {
        const XLSX = await import("xlsx");
        // Header + MAX_ROSTER_ROWS rows; a huge workbook is not parsed past that.
        const wb = XLSX.read(await file.arrayBuffer(), { type: "array", sheetRows: MAX_ROSTER_ROWS + 1 });
        const ws = wb.Sheets[wb.SheetNames[0]!];
        if (!ws) throw new Error("The file has no sheets");
        const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: false, defval: "", blankrows: true });
        use(
          rows.map((r) => r.map((c) => String(c ?? "").trim())),
          `${file.name} (sheet “${wb.SheetNames[0]}”)`,
        );
      }
    } catch (e) {
      setError(e instanceof Error ? `Could not read the file: ${e.message}` : "Could not read the file");
    } finally {
      setLoading(false);
    }
  }

  async function readLink() {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/attestation/takers/sheet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: link }),
      });
      const body = (await res.json().catch(() => ({}))) as { csv?: string; error?: string };
      if (!res.ok || body.csv === undefined) throw new Error(body.error ?? `Could not read the sheet (${res.status})`);
      use(parseDelimited(body.csv, ","), "Google Sheet"); // Google's export is always comma-separated
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the sheet");
    } finally {
      setLoading(false);
    }
  }

  async function send() {
    if (!ready.length) return;
    setError(null);
    setResult(null);
    const total: BatchResult = { added: [], created: [], already: [], managers: [], invalid: [], failed: [], recentlySent: [], emailed: 0 };
    setSending({ done: 0, total: ready.length });
    for (let i = 0; i < ready.length; i += BATCH) {
      const batch = ready.slice(i, i + BATCH);
      try {
        const res = await fetch("/api/attestation/takers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rows: batch.map((r) => ({ email: r.email, name: r.name || null, test_ids: r.test_ids })) }),
        });
        const body = (await res.json().catch(() => ({}))) as Partial<BatchResult> & { error?: string };
        if (!res.ok) {
          for (const r of batch) total.failed.push({ email: r.email, reason: body.error ?? `Failed (${res.status})` });
        } else {
          total.added.push(...(body.added ?? []));
          total.created.push(...(body.created ?? []));
          total.already.push(...(body.already ?? []));
          total.managers.push(...(body.managers ?? []));
          total.invalid.push(...(body.invalid ?? []));
          total.failed.push(...(body.failed ?? []));
          total.recentlySent.push(...(body.recentlySent ?? []));
          total.emailed += body.emailed ?? 0;
        }
      } catch {
        for (const r of batch) total.failed.push({ email: r.email, reason: "Network error — invite again" });
      }
      setSending({ done: Math.min(i + BATCH, ready.length), total: ready.length });
    }
    setSending(null);
    setResult(total);
    // Clear the preview so a second click cannot email everyone again.
    setTable(null);
    setPaste("");
    await onDone();
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-sm text-violet-700 underline">
        Bulk invite from a Google Sheet, Excel file or pasted list (name, email, subject) →
      </button>
    );
  }

  return (
    <div className="border rounded-lg p-3 space-y-3 bg-gray-50">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-medium">Bulk invite</p>
        <button type="button" className="text-xs text-gray-500 underline" onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
      <p className="text-xs text-gray-600">
        Columns: <b>name</b>, <b>email</b>, <b>subject</b> (several subjects in one cell: separate with a comma). Headers in Armenian,
        English or Russian are recognised. Subjects must match a published test. Each teacher gets an email with their subjects and the
        time allowed; without an account, the email creates one.
      </p>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="space-y-1">
          <p className="text-xs text-gray-700">Google Sheet link (shared “anyone with the link”)</p>
          <div className="flex gap-1">
            <input
              className="border rounded-md px-2 py-1.5 text-sm flex-1 min-w-0"
              placeholder="https://docs.google.com/spreadsheets/d/…"
              value={link}
              onChange={(e) => setLink(e.target.value)}
            />
            <button type="button" disabled={!link.trim() || loading} onClick={() => void readLink()} className="px-3 rounded-md border text-sm bg-white disabled:opacity-50">
              Load
            </button>
          </div>
        </div>
        <div className="space-y-1">
          <p className="text-xs text-gray-700">Excel or CSV file (Armenian text: prefer .xlsx, or CSV saved as UTF-8)</p>
          <input
            type="file"
            accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
            disabled={loading}
            className="text-sm"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void readFile(f);
              e.target.value = "";
            }}
          />
        </div>
        <div className="space-y-1">
          <p className="text-xs text-gray-700">Or paste rows copied from a sheet</p>
          <textarea
            aria-label="Pasted roster"
            className="border rounded-md px-2 py-1.5 text-sm w-full min-h-[60px]"
            placeholder={"Name\tEmail\tSubject"}
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
          />
          <button
            type="button"
            disabled={!paste.trim()}
            onClick={() => use(parseDelimited(paste), "pasted list")}
            className="px-3 py-1 rounded-md border text-sm bg-white disabled:opacity-50"
          >
            Preview pasted rows
          </button>
        </div>
      </div>
      {loading && <p className="text-sm text-gray-600">Reading…</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {roster && (
        <div className="space-y-2">
          <p className="text-sm">
            From {source}: <b className="text-green-700">{ready.length} ready</b>
            {problems.length > 0 && (
              <>
                , <b className="text-amber-700">{problems.length} with problems</b> (not invited)
              </>
            )}
            .
          </p>
          {roster.warnings.map((w) => (
            <p key={w} className="text-xs text-amber-700">
              {w}
            </p>
          ))}
          <fieldset className="space-y-1">
            <legend className="text-xs text-gray-700">Subjects for rows without one (optional)</legend>
            <div className="flex flex-wrap gap-1.5">
              {tests.map((t) => (
                <label
                  key={t.id}
                  className={`px-2 py-0.5 rounded-full border text-xs cursor-pointer ${defaults.has(t.id) ? "bg-violet-600 border-violet-600 text-white" : "bg-white"}`}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={defaults.has(t.id)}
                    onChange={() =>
                      setDefaults((prev) => {
                        const next = new Set(prev);
                        if (next.has(t.id)) next.delete(t.id);
                        else next.add(t.id);
                        return next;
                      })
                    }
                  />
                  {t.subject}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="max-h-80 overflow-auto border rounded bg-white">
            <table className="w-full text-xs">
              <thead className="bg-gray-100 sticky top-0">
                <tr className="text-left">
                  <th className="px-2 py-1">Row</th>
                  <th className="px-2 py-1">Name</th>
                  <th className="px-2 py-1">Email</th>
                  <th className="px-2 py-1">Subjects</th>
                  <th className="px-2 py-1">Status</th>
                </tr>
              </thead>
              <tbody>
                {roster.rows.map((r) => (
                  <tr key={`${r.line}-${r.email}`} className={r.ready ? (r.approx.length ? "bg-blue-50" : "") : "bg-amber-50"}>
                    <td className="px-2 py-1 text-gray-500">{r.line}</td>
                    <td className="px-2 py-1">{r.name || <span className="text-gray-400">—</span>}</td>
                    <td className="px-2 py-1">{r.email || <span className="text-gray-400">—</span>}</td>
                    <td className="px-2 py-1">{r.test_ids.map((id) => subjectOf.get(id)).join(", ") || <span className="text-gray-400">—</span>}</td>
                    <td className="px-2 py-1">
                      {r.ready ? <span className="text-green-700">Ready</span> : <span className="text-amber-700">{r.problems.join("; ")}</span>}
                      {r.approx.length > 0 && <span className="block text-blue-700">Check: read {r.approx.join(", ")}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            disabled={!ready.length || !!sending}
            onClick={() => {
              const approxN = ready.filter((r) => r.approx.length).length;
              const warn = approxN ? `\n\n${approxN} row${approxN === 1 ? " has" : "s have"} a subject read approximately (blue) — check them first.` : "";
              if (confirm(`Invite ${ready.length} teacher${ready.length === 1 ? "" : "s"} and email them now?${warn}`)) void send();
            }}
            className="px-4 py-2 rounded-lg bg-violet-600 text-white text-sm disabled:opacity-50"
          >
            {sending ? `Inviting… ${sending.done}/${sending.total}` : `Invite ${ready.length} teacher${ready.length === 1 ? "" : "s"}`}
          </button>
        </div>
      )}

      {result && (
        <div role="status" className="text-sm space-y-1">
          <p className="text-green-700">
            Invited {result.added.length}
            {result.created.length > 0 && ` (${result.created.length} new account${result.created.length === 1 ? "" : "s"} created)`}. Emails sent:{" "}
            {result.emailed}.
          </p>
          {result.already.length > 0 && <p className="text-gray-600">Already invited: {result.already.length} — emailed again.</p>}
          {result.managers.length > 0 && <p className="text-gray-600">Managers or admins (see every test already): {result.managers.join(", ")}.</p>}
          {result.recentlySent.length > 0 && <p className="text-gray-600">Not re-sent (link sent under 10 minutes ago): {result.recentlySent.join(", ")}.</p>}
          {(result.failed.length > 0 || result.invalid.length > 0) && (
            <div className="text-amber-700">
              <p>Problems — fix and invite these again:</p>
              <ul className="list-disc pl-5">
                {result.invalid.map((e, i) => (
                  <li key={`i-${i}`}>{e} — not an email address</li>
                ))}
                {result.failed.map((f, i) => (
                  <li key={`f-${i}`}>
                    {f.email} — {f.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
