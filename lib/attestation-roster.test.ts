import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRoster, matchSubject, parseDelimited, sheetCsvUrl, splitSubjects } from "./attestation-roster.ts";

const tests = [
  { id: "phys", subject: "Ֆիզիկա" },
  { id: "math", subject: "Մաթեմատիկա" },
  { id: "hist", subject: "Հայոց պատմություն" },
  { id: "wh", subject: "Համաշխարհային պատմություն" },
  { id: "eng", subject: "Անգլերեն" },
];

test("pasted Google Sheets range (tabs) with Armenian headers", () => {
  const t = parseDelimited("Անուն\tԱզգանուն\tԷլ. փոստ\tԱռարկա\nԱննա\tՊետրոսյան\tAnna@Example.com\tՖիզիկա, մաթեմատիկա\n");
  const r = buildRoster(t, tests);
  assert.equal(r.rows.length, 1);
  const row = r.rows[0]!;
  assert.equal(row.name, "Աննա Պետրոսյան");
  assert.equal(row.email, "anna@example.com");
  assert.deepEqual(row.test_ids, ["phys", "math"]);
  assert.equal(row.ready, true);
});

test("CSV with quotes, English headers, semicolon-separated subjects", () => {
  const t = parseDelimited('Name,Email,Subjects\n"Petrosyan, Anna",a@x.am,"Ֆիզիկա; Անգլերեն"\n');
  const row = buildRoster(t, tests).rows[0]!;
  assert.equal(row.name, "Petrosyan, Anna");
  assert.deepEqual(row.test_ids, ["phys", "eng"]);
});

test("an ambiguous or unknown subject is a problem, never a guess", () => {
  assert.ok("error" in matchSubject("պատմություն", tests)); // two history tests
  assert.ok("error" in matchSubject("Քիմիա", tests));
  assert.deepEqual(matchSubject("ֆիզիկա ", tests), { id: "phys", approx: false });
  assert.deepEqual(matchSubject("Հայոց պատմ", tests), { id: "hist", approx: true });
  const r = buildRoster(parseDelimited("Email\tSubject\nb@x.am\tՔիմիա\n"), tests);
  assert.equal(r.rows[0]!.ready, false);
  assert.match(r.rows[0]!.problems[0]!, /Քիմիա/);
});

test("one row per subject for the same teacher merges into one invitation", () => {
  const r = buildRoster(parseDelimited("Name\tEmail\tSubject\nA\ta@x.am\tՖիզիկա\nA\tA@x.am\tՄաթեմատիկա\n"), tests);
  assert.equal(r.rows.length, 1);
  assert.deepEqual(r.rows[0]!.test_ids, ["phys", "math"]);
  assert.equal(r.rows[0]!.ready, true);
});

test("bad email and empty subject are flagged; defaults fill empty subjects", () => {
  const t = parseDelimited("Name\tEmail\tSubject\nA\tnot-an-email\tՖիզիկա\nB\tb@x.am\t\n");
  const r = buildRoster(t, tests);
  assert.equal(r.rows[0]!.ready, false);
  assert.equal(r.rows[1]!.ready, false);
  assert.deepEqual(r.rows[1]!.problems, ["no subject"]);
  const withDefault = buildRoster(t, tests, ["eng"]);
  assert.deepEqual(withDefault.rows[1]!.test_ids, ["eng"]);
  assert.equal(withDefault.rows[1]!.ready, true);
});

test("no header row: email column and subject column found by content", () => {
  const r = buildRoster(parseDelimited("Anna\tanna@x.am\tՖիզիկա\nBob\tbob@x.am\tԱնգլերեն\n"), tests);
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[0]!.name, "Anna");
  assert.deepEqual(r.rows[1]!.test_ids, ["eng"]);
  assert.ok(r.warnings.some((w) => /header/.test(w)));
});

test("no email column at all is reported", () => {
  const r = buildRoster(parseDelimited("Name\tSubject\nA\tՖիզիկա\n"), tests);
  assert.equal(r.rows.length, 0);
  assert.ok(r.warnings[0]!.includes("email"));
});

test("Russian headers and blank lines", () => {
  const r = buildRoster(parseDelimited("ФИО;Почта;Предмет\n\nИванов Иван;i@x.ru;Ֆիզիկա\n"), tests);
  assert.equal(r.rows[0]!.name, "Иванов Иван");
  assert.equal(r.rows[0]!.ready, true);
  assert.equal(r.rows[0]!.line, 3);
});

test("splitSubjects handles several separators", () => {
  assert.deepEqual(splitSubjects("Ֆիզիկա / Մաթեմատիկա;Անգլերեն\nX"), ["Ֆիզիկա", "Մաթեմատիկա", "Անգլերեն", "X"]);
});

test("only Google Sheets links become an export URL, rebuilt from the id", () => {
  const id = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789";
  assert.equal(
    sheetCsvUrl(`https://docs.google.com/spreadsheets/d/${id}/edit?usp=sharing#gid=42`),
    `https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=42`,
  );
  assert.equal(sheetCsvUrl(`https://docs.google.com/spreadsheets/d/${id}`), `https://docs.google.com/spreadsheets/d/${id}/export?format=csv`);
  assert.equal(sheetCsvUrl(`http://docs.google.com/spreadsheets/d/${id}/edit`), null);
  assert.equal(sheetCsvUrl(`https://docs.google.com.evil.com/spreadsheets/d/${id}/edit`), null);
  assert.equal(sheetCsvUrl(`https://evil.com/?u=https://docs.google.com/spreadsheets/d/${id}`), null);
  assert.equal(sheetCsvUrl("https://169.254.169.254/latest"), null);
  assert.equal(sheetCsvUrl("not a url"), null);
});

// Independent review (2026-12-08) cases — each sent a wrong or partial invite while showing Ready.
const more = [...tests, { id: "chem", subject: "Քիմիա" }, { id: "art", subject: "Art" }];

test("R1: a word inside another word never matches (biochemistry ≠ chemistry)", () => {
  assert.ok("error" in matchSubject("Կենսաքիմիա", more));
  assert.ok("error" in matchSubject("Աստղաֆիզիկա", more));
  assert.ok("error" in matchSubject("Part-time", more));
  const near = matchSubject("Ֆիզիկա 9-րդ դաս", more);
  assert.deepEqual(near, { id: "phys", approx: true });
  const r = buildRoster(parseDelimited("Email\tSubject\na@x.am\tՀայոց պատմ\n"), more);
  assert.equal(r.rows[0]!.ready, true);
  assert.equal(r.rows[0]!.approx.length, 1); // shown for checking
});

test("R2: a quoted cell after ', ' keeps both subjects", () => {
  const r = buildRoster(parseDelimited('Name, Email, Subject\nA, a@x.am, "Ֆիզիկա, Անգլերեն"\n'), more);
  assert.deepEqual(r.rows[0]!.test_ids, ["phys", "eng"]);
  assert.equal(r.rows[0]!.ready, true);
});

test("R2b: a row with more cells than the header is not ready", () => {
  const r = buildRoster(parseDelimited("Name,Email,Subject\nA,a@x.am,Ֆիզիկա,Անգլերեն\n"), more);
  assert.equal(r.rows[0]!.ready, false);
});

test("R3: semicolons inside quoted cells do not decide the separator", () => {
  const t = parseDelimited('Name,Email,Subject\nA,a@x.am,"Ֆիզիկա; Անգլերեն; Քիմիա; Art"\n');
  assert.equal(t[1]!.length, 3);
  assert.deepEqual(buildRoster(t, more).rows[0]!.test_ids, ["phys", "eng", "chem", "art"]);
  assert.equal(parseDelimited("a;b,c", ",")[0]!.length, 2);
});

test("R4: no header and an unknown subject column — reported, not replaced by defaults", () => {
  const r = buildRoster(parseDelimited("Anna\tanna@x.am\tԳրականություն\n"), more, ["phys"]);
  assert.equal(r.rows[0]!.ready, false);
  assert.match(r.rows[0]!.problems.join(), /Գրականություն/);
});

test("R6/R7: 'Name of school' and 'Test date' are not our columns; data cells are not headers", () => {
  const r = buildRoster(parseDelimited("Name\tName of school\tEmail\tTest date\tSubject\nAnna\tSchool 5\ta@x.am\t2026\tՖիզիկա\n"), more);
  assert.equal(r.rows[0]!.name, "Anna");
  assert.deepEqual(r.rows[0]!.test_ids, ["phys"]);
  const nh = buildRoster(parseDelimited("Тест\tt@x.am\tՖիզիկա\n"), more);
  assert.equal(nh.rows[0]!.name, "Тест");
  assert.deepEqual(nh.rows[0]!.test_ids, ["phys"]);
});
