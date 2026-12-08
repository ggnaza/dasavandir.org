/**
 * Roster parsing for bulk attestation invitations (ADR-0013). Pure: no SDK or `@/`
 * imports, so it runs in the browser and under `node --test`.
 *
 * A roster is a table of name / email / subject(s), from a pasted range, an
 * .xlsx/.csv file or a Google Sheet's CSV export. Subjects are matched to published
 * tests exactly or by an unambiguous containment — never guessed between two tests.
 */

const EMAIL = /^[^@\s,;<>()]+@[^@\s,;<>()]+\.[^@\s,;<>()]+$/;
export const MAX_ROSTER_ROWS = 1000;

export interface RosterTest {
  id: string;
  subject: string;
}

export interface RosterRow {
  /** 1-based row number in the source, for the manager to find it. */
  line: number;
  name: string;
  email: string;
  /** Subject cells as written. */
  subjects: string[];
  test_ids: string[];
  problems: string[];
  /** Subjects read approximately ("Հայոց պատմ" → "Հայոց պատմություն"): shown for checking. */
  approx: string[];
  ready: boolean;
}

export interface Roster {
  rows: RosterRow[];
  /** Which source columns were used (0-based), for the preview header. */
  columns: { name: number[]; email: number; subject: number | null } | null;
  warnings: string[];
}

// Built with the constructor: the project's TS target rejects the `u` flag in a literal.
const PUNCT = new RegExp("[\\p{P}\\p{S}]+", "gu");

/** Lower-case, NFC, punctuation to spaces, single spaces. */
export function normText(s: string): string {
  return s
    .normalize("NFC")
    .toLowerCase()
    .replace(PUNCT, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Split pasted text or CSV into cells. Tab-separated when any line has a tab (a
 * range copied from Google Sheets or Excel); otherwise CSV with `,` or `;`,
 * honouring double quotes (including new lines inside quotes).
 */
export function parseDelimited(text: string, forceSep?: "," | ";" | "\t"): string[][] {
  const src = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  // Count separators outside quotes only: subject cells often hold "a; b" inside a comma CSV.
  const unquoted = src.slice(0, 20000).replace(/"(?:[^"]|"")*"/g, "");
  const count = (c: string) => unquoted.split(c).length - 1;
  const sep = forceSep ?? (count("\t") > 0 ? "\t" : count(";") > count(",") ? ";" : ",");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell.trim() === "") {
      // `a, "b, c"`: the space after the separator must not stop the quote from opening.
      cell = "";
      quoted = true;
    }
    else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.map((r) => r.map((x) => x.trim()));
}

// Header words, normalised. Checked as whole-cell or word matches.
const EMAIL_HEADERS = ["email", "e mail", "mail", "էլ փոստ", "էլփոստ", "էլեկտրոնային փոստ", "փոստ", "почта", "эл почта", "электронная почта", "емейл", "имейл"];
const NAME_HEADERS = ["name", "full name", "first name", "last name", "surname", "անուն", "ազգանուն", "անուն ազգանուն", "հայրանուն", "имя", "фамилия", "фио", "отчество", "ուսուցիչ", "teacher"];
const SUBJECT_HEADERS = ["subject", "subjects", "test", "tests", "առարկա", "առարկաներ", "թեստ", "предмет", "предметы", "тест"];

/**
 * A header cell's kind. Whole-cell matches, plus two-word cells for email/name
 * ("Email address", "Teacher name"); "Name of school" or "Test date" are not ours.
 */
function headerKind(cell: string): "email" | "name" | "subject" | null {
  const n = normText(cell);
  if (!n) return null;
  const words = n.split(" ");
  const whole = (list: string[]) => list.includes(n);
  const short = (list: string[]) => words.length <= 2 && words.some((w) => list.includes(w));
  if (whole(EMAIL_HEADERS) || short(EMAIL_HEADERS.filter((w) => !w.includes(" ")))) return "email";
  if (whole(SUBJECT_HEADERS)) return "subject";
  if (whole(NAME_HEADERS) || short(NAME_HEADERS.filter((w) => !w.includes(" ")))) return "name";
  return null;
}

/** Split a subject cell holding several subjects. */
export function splitSubjects(cell: string): string[] {
  return cell
    .split(/[,;/\n|]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * The test for one subject as written. Exact (normalised) match first. Otherwise an
 * approximate match on WORDS only: the cell's words are prefixes of consecutive words
 * of the subject ("Հայոց պատմ" → "Հայոց պատմություն"), or the subject's words all appear
 * as whole words in the cell ("Ֆիզիկա 9-րդ դաս"). "Կենսաքիմիա" never matches "Քիմիա".
 * More than one candidate is an error, never a guess.
 */
export function matchSubject(raw: string, tests: RosterTest[]): { id: string; approx: boolean } | { error: string } {
  const n = normText(raw);
  if (!n) return { error: "empty subject" };
  const exact = tests.filter((t) => normText(t.subject) === n);
  if (exact.length === 1) return { id: exact[0]!.id, approx: false };
  if (exact.length > 1) return { error: `"${raw}" matches ${exact.length} published tests — choose by hand` };
  const cw = n.split(" ");
  const near = tests.filter((t) => {
    const sw = normText(t.subject).split(" ").filter(Boolean);
    if (sw.length === 0) return false;
    const prefixRun = cw.every((w) => w.length >= 3) && sw.some((_, i) => cw.every((w, j) => sw[i + j]?.startsWith(w) ?? false));
    const contained = sw.every((w) => cw.includes(w));
    return prefixRun || contained;
  });
  if (near.length === 1) return { id: near[0]!.id, approx: true };
  if (near.length > 1) return { error: `"${raw}" could be ${near.map((t) => t.subject).join(" or ")}` };
  return { error: `no published test for "${raw}"` };
}

/**
 * Turn a table into roster rows. `defaultTestIds` are given to rows whose subject
 * cell is empty (or when there is no subject column at all).
 */
export function buildRoster(table: string[][], tests: RosterTest[], defaultTestIds: string[] = []): Roster {
  const warnings: string[] = [];
  const nonEmpty = table.map((r, i) => ({ cells: r, line: i + 1 })).filter((r) => r.cells.some((c) => c.trim()));
  if (nonEmpty.length === 0) return { rows: [], columns: null, warnings: ["The list is empty"] };

  // Header row: the first non-empty row, if any of its cells is a known header word.
  const head = nonEmpty[0]!;
  const kinds = head.cells.map(headerKind);
  const width = Math.max(...nonEmpty.map((r) => r.cells.length));
  const hasHeader = kinds.some((k) => k !== null) && !head.cells.some((c) => EMAIL.test(c.trim().toLowerCase()));
  // Header words count only in a header row, never in the first data row.
  let emailCol = hasHeader ? kinds.indexOf("email") : -1;
  let subjectCol: number | null = hasHeader ? kinds.indexOf("subject") : -1;
  let nameCols = hasHeader ? kinds.flatMap((k, i) => (k === "name" ? [i] : [])) : [];
  const body = hasHeader ? nonEmpty.slice(1) : nonEmpty;

  if (emailCol < 0) {
    // By content: the column where the most cells are email addresses.
    let best = -1;
    let bestCount = 0;
    for (let c = 0; c < width; c++) {
      const count = body.filter((r) => EMAIL.test((r.cells[c] ?? "").trim().toLowerCase())).length;
      if (count > bestCount) {
        best = c;
        bestCount = count;
      }
    }
    emailCol = best;
  }
  if (emailCol < 0) return { rows: [], columns: null, warnings: ["No column with email addresses was found"] };
  if (subjectCol < 0) subjectCol = null;
  if (!hasHeader) {
    // No header: name = first text column that is not the email; subject = a column whose cells match tests.
    const others = Array.from({ length: width }, (_, c) => c).filter((c) => c !== emailCol);
    const subjectScore = (c: number) => body.filter((r) => splitSubjects(r.cells[c] ?? "").some((s) => "id" in matchSubject(s, tests))).length;
    const scored = others.map((c) => ({ c, s: subjectScore(c) })).sort((a, b) => b.s - a.s);
    const filled = (c: number) => body.some((r) => (r.cells[c] ?? "").trim());
    if (scored[0] && scored[0].s > 0) subjectCol = scored[0].c;
    nameCols = others.filter((c) => c !== subjectCol && filled(c)).slice(0, 1);
    // A further text column with no recognised subject is still the subject column: its
    // values are reported as unknown subjects instead of being silently ignored.
    if (subjectCol === null) subjectCol = others.find((c) => !nameCols.includes(c) && filled(c)) ?? null;
    warnings.push("No header row found; columns were guessed — check the preview");
  }
  if (subjectCol === null && defaultTestIds.length === 0) warnings.push("No subject column: choose the subjects for everyone below");
  if (body.length > MAX_ROSTER_ROWS) warnings.push(`Only the first ${MAX_ROSTER_ROWS} rows are used`);

  const byEmail = new Map<string, RosterRow>();
  const rows: RosterRow[] = [];
  for (const r of body.slice(0, MAX_ROSTER_ROWS)) {
    const rawEmail = (r.cells[emailCol] ?? "").replace(/^mailto:/i, "").replace(/^<|>$/g, "").trim();
    const email = rawEmail.toLowerCase();
    const name = nameCols
      .map((c) => (r.cells[c] ?? "").trim())
      .filter(Boolean)
      .join(" ")
      .slice(0, 200);
    const subjects = subjectCol === null ? [] : splitSubjects(r.cells[subjectCol] ?? "");
    const problems: string[] = [];
    if (!email) problems.push("no email");
    else if (!EMAIL.test(email)) problems.push(`"${rawEmail}" is not an email address`);
    const ids: string[] = [];
    const approx: string[] = [];
    for (const s of subjects) {
      const m = matchSubject(s, tests);
      if ("id" in m) {
        if (!ids.includes(m.id)) ids.push(m.id);
        if (m.approx) approx.push(`"${s}" → ${tests.find((t) => t.id === m.id)!.subject}`);
      } else problems.push(m.error);
    }
    if (hasHeader && r.cells.length > head.cells.length && r.cells.slice(head.cells.length).some((c) => c.trim())) {
      problems.push("more cells than the header — check quotes/commas in this row");
    }
    if (subjects.length === 0) for (const d of defaultTestIds) if (!ids.includes(d)) ids.push(d);
    if (ids.length === 0 && subjects.length === 0) problems.push("no subject");

    const prev = email && EMAIL.test(email) ? byEmail.get(email) : undefined;
    if (prev) {
      // The same teacher on several rows (one row per subject is common): merge.
      for (const id of ids) if (!prev.test_ids.includes(id)) prev.test_ids.push(id);
      prev.subjects.push(...subjects);
      prev.approx.push(...approx);
      if (!prev.name && name) prev.name = name;
      prev.problems = prev.problems.filter((p) => p !== "no subject" || prev.test_ids.length === 0);
      prev.problems.push(...problems.filter((p) => p !== "no subject").map((p) => `row ${r.line}: ${p}`));
      prev.ready = prev.problems.length === 0 && prev.test_ids.length > 0;
      continue;
    }
    const row: RosterRow = { line: r.line, name, email, subjects, test_ids: ids, problems, approx, ready: problems.length === 0 && ids.length > 0 };
    if (email && EMAIL.test(email)) byEmail.set(email, row);
    rows.push(row);
  }
  return { rows, columns: { name: nameCols, email: emailCol, subject: subjectCol }, warnings };
}

/**
 * The CSV export URL for a Google Sheets link, rebuilt from its id (and tab gid).
 * Anything that is not a Google Sheets link gives null — the server never fetches
 * a URL as given.
 */
export function sheetCsvUrl(link: string): string | null {
  let u: URL;
  try {
    u = new URL(link.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.hostname !== "docs.google.com") return null;
  const m = u.pathname.match(/^\/spreadsheets\/d\/([A-Za-z0-9_-]{20,100})(?:\/|$)/);
  if (!m) return null;
  const gid = (u.hash.match(/gid=(\d{1,12})/) ?? u.search.match(/gid=(\d{1,12})/))?.[1];
  return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${gid ? `&gid=${gid}` : ""}`;
}
