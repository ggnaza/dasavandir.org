// Run: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanRich, parseDesign, renderEmail, safeUrl, TEMPLATE_KINDS, type Design } from "./email-template.ts";
import { defaultTemplate } from "./email-template-defaults.ts";

const base = (blocks: unknown[]): unknown => ({ version: 1, settings: { background: "#f4f4f5", contentBackground: "#ffffff", font: "sans" }, blocks });
const ok = (input: unknown): Design => {
  const r = parseDesign(input);
  if ("error" in r) throw new Error(r.error);
  return r.design;
};

test("every built-in default passes validation and renders its variables", () => {
  for (const kind of TEMPLATE_KINDS) {
    const d = defaultTemplate(kind);
    const design = ok(d.design);
    const out = renderEmail({ subject: d.subject, design, vars: { name: "Anna", email: "a@x.org", course: "Physics", subjects: "Math", link: "https://dasavandir.org/go?a=1&b=2" }, audience: "new", list: ["Math"] });
    assert.ok(!out.html.includes("{link}"), `${kind}: link filled`);
    assert.ok(out.html.includes('href="https://dasavandir.org/go?a=1&amp;b=2"'), `${kind}: button href, &-escaped`);
  }
});

test("course invite default keeps today's wording", () => {
  const d = defaultTemplate("course_invite");
  const out = renderEmail({ subject: d.subject, design: ok(d.design), vars: { name: "Anna", email: "a@x.org", course: "Physics", link: "https://dasavandir.org/auth/signup" } });
  assert.equal(out.subject, 'You\'re invited to "Physics"');
  assert.ok(out.html.includes("Hi Anna,"));
  assert.ok(out.html.includes("<strong>Physics</strong>"));
  assert.ok(out.html.includes("Accept invitation →"));
  assert.ok(out.html.includes("<strong>a@x.org</strong>"));
});

test("attestation default shows only the blocks for the recipient's kind", () => {
  const d = defaultTemplate("attestation_invite");
  const vars = { name: "", email: "t@x.org", subjects: "Ֆիզիկա", link: "https://dasavandir.org/attestation" };
  const fresh = renderEmail({ subject: d.subject, design: ok(d.design), vars, audience: "new", list: ["Մաթեմատիկա — 90 րոպե"] });
  assert.ok(fresh.html.includes("Ստեղծել գաղտնաբառ"));
  assert.ok(!fresh.html.includes("Բացել թեստերը"));
  assert.ok(fresh.html.includes("<li style=\"margin:0 0 4px\">Մաթեմատիկա — 90 րոպե</li>"));
  const old = renderEmail({ subject: d.subject, design: ok(d.design), vars, audience: "existing", list: ["Ֆիզիկա"] });
  assert.ok(old.html.includes("Բացել թեստերը"));
  assert.ok(!old.html.includes("Ստեղծել գաղտնաբառ"));
});

test("variable values are escaped everywhere, including inside rich text", () => {
  const design = ok(base([
    { type: "heading", id: "h", text: "Hello {name}", size: "lg", color: "#111111", align: "left" },
    { type: "text", id: "t", html: "<p>Dear {name}</p>", color: "#111111", size: "md", align: "left" },
  ]));
  const out = renderEmail({ subject: "Hi {name}", design, vars: { name: '<img src=x onerror="alert(1)">' } });
  assert.ok(!out.html.includes("<img src=x"), "no live tag from a value");
  assert.ok(out.html.includes("&lt;img src=x"));
});

test("a value cannot turn a text link into javascript:", () => {
  // Refused on save; the renderer still holds if such a design reached it.
  assert.ok("error" in parseDesign(base([{ type: "text", id: "t", html: '<p><a href="{name}">x</a></p>', color: "#111111", size: "md", align: "left" }])));
  const design = base([{ type: "text", id: "t", show: "all", html: '<p><a href="{name}">x</a></p>', color: "#111111", size: "md", align: "left" }]) as Design;
  const out = renderEmail({ subject: "s", design, vars: { name: "javascript:alert(1)" } });
  assert.ok(!/href="javascript:/i.test(out.html));
});

test("rich text is reduced to the email allowlist", () => {
  const dirty = '<p style="color:#ff0000;position:fixed" onclick="x()">a<script>alert(1)</script><img src=x><a href="javascript:alert(1)">b</a><a href="https://ok.org">c</a></p><style>p{}</style>';
  const clean = cleanRich(dirty);
  assert.ok(!clean.includes("script") && !clean.includes("<img") && !clean.includes("onclick") && !clean.includes("position"));
  assert.ok(!clean.includes("javascript:"));
  assert.ok(clean.includes('href="https://ok.org"'));
  assert.ok(clean.includes("color:#ff0000"));
});

test("parseDesign sanitizes stored rich text and rejects bad colours and duplicate ids", () => {
  const d = ok(base([{ type: "text", id: "t", html: "<p>a<script>x</script></p>", color: "#111", size: "md", align: "left" }]));
  const t = d.blocks[0];
  assert.ok(t.type === "text" && !t.html.includes("script"));
  assert.ok("error" in parseDesign(base([{ type: "divider", id: "d", color: "red;background:url(x)" }])));
  assert.ok("error" in parseDesign(base([{ type: "spacer", id: "a", height: 10 }, { type: "spacer", id: "a", height: 10 }])));
  assert.ok("error" in parseDesign(base([{ type: "script", id: "a" }])));
});

test("unsafe or unfilled URLs drop the button and the image", () => {
  const design = ok(base([
    { type: "button", id: "b1", label: "Go", url: "javascript:alert(1)", color: "#000000", textColor: "#ffffff", align: "left" },
    { type: "button", id: "b2", label: "Go", url: "{link}", color: "#000000", textColor: "#ffffff", align: "left" },
    { type: "image", id: "i", url: "data:image/png;base64,AAAA", alt: "", width: 100, href: "", align: "center" },
  ]));
  const out = renderEmail({ subject: "s", design, vars: {} });
  assert.ok(!out.html.includes("javascript:") && !out.html.includes("data:image") && !out.html.includes(">Go<"));
});

test("safeUrl allows http(s)/mailto only", () => {
  assert.equal(safeUrl("https://a.org/x?y=1"), "https://a.org/x?y=1");
  assert.equal(safeUrl("mailto:a@b.org"), "mailto:a@b.org");
  assert.equal(safeUrl("javascript:alert(1)"), "");
  assert.equal(safeUrl("//evil.org"), "");
  assert.equal(safeUrl('https://a.org/"onmouseover=x'), "");
});

test("subject is single-line and unknown tokens are left as typed", () => {
  const design = ok(base([]));
  const out = renderEmail({ subject: "Hi {name}\r\nBcc: x@y.org {unknown}", design, vars: { name: "A" } });
  assert.equal(out.subject, "Hi A Bcc: x@y.org {unknown}");
});

test("the recipient's link is added as a plain line when the design dropped the button", () => {
  const design = ok(base([{ type: "heading", id: "h", text: "Hello", size: "lg", color: "#111111", align: "left" }]));
  const link = "https://x.supabase.co/auth/v1/verify?token=abc&type=invite";
  const out = renderEmail({ subject: "s", design, vars: { link } });
  assert.ok(out.html.includes(`href="${link.replace(/&/g, "&amp;")}"`));
  // …and only once when a button already carries it
  const withBtn = ok(base([{ type: "button", id: "b", label: "Go", url: "{link}", color: "#000000", textColor: "#ffffff", align: "left" }]));
  const twice = renderEmail({ subject: "s", design: withBtn, vars: { link } }).html.split(link.replace(/&/g, "&amp;")).length - 1;
  assert.equal(twice, 1);
});

test("only {link} and {email} may appear in link and image addresses", () => {
  assert.ok("error" in parseDesign(base([{ type: "button", id: "b", label: "Go", url: "{name}", color: "#000000", textColor: "#ffffff", align: "left" }])));
  assert.ok("error" in parseDesign(base([{ type: "image", id: "i", url: "https://a.org/{course}.png", alt: "", width: 100, href: "", align: "left" }])));
  assert.ok(!("error" in parseDesign(base([{ type: "button", id: "b", label: "Mail", url: "mailto:{email}", color: "#000000", textColor: "#ffffff", align: "left" }]))));
});

test("images need https; links drop plain http", () => {
  const design = ok(base([
    { type: "image", id: "i", url: "http://tracker.example/p.gif", alt: "", width: 100, href: "", align: "left" },
    { type: "button", id: "b", label: "Go", url: "http://a.org", color: "#000000", textColor: "#ffffff", align: "left" },
  ]));
  const out = renderEmail({ subject: "s", design, vars: {} });
  assert.ok(!out.html.includes("tracker.example") && !out.html.includes('href="http://a.org"'));
});

test("every email carries the fixed footer and a plain-text alternative", () => {
  const d = defaultTemplate("course_enrolled");
  const out = renderEmail({ subject: d.subject, design: ok(d.design), vars: { name: "Anna", course: "Physics & Co", link: "https://dasavandir.org/learn/courses/1" } });
  assert.ok(out.html.includes("Sent via Dasavandir"));
  assert.ok(out.text.includes("Hi Anna,"));
  assert.ok(out.text.includes("Physics & Co"));
  assert.ok(out.text.includes("Go to course → (https://dasavandir.org/learn/courses/1)"));
  assert.ok(!out.text.includes("<"));
});

test("an http {link} (local origin) still reaches the recipient; other http stays out", () => {
  const design = ok(base([{ type: "button", id: "b", label: "Go", url: "{link}", color: "#000000", textColor: "#ffffff", align: "left" }]));
  const out = renderEmail({ subject: "s", design, vars: { link: "http://localhost:3000/auth/signup" } });
  assert.ok(out.html.includes('href="http://localhost:3000/auth/signup"'));
  assert.equal(out.linkAdded, false);
  const textLink = ok(base([{ type: "text", id: "t", html: '<p><a href="{link}">Start here</a></p>', color: "#111111", size: "md", align: "left" }]));
  assert.ok(renderEmail({ subject: "s", design: textLink, vars: { link: "http://localhost:3000/x" } }).html.includes('href="http://localhost:3000/x"'));
});

test("text links may only point at {link} or {email} tokens", () => {
  assert.ok("error" in parseDesign(base([{ type: "text", id: "t", html: '<p><a href="{name}">x</a></p>', color: "#111111", size: "md", align: "left" }])));
  assert.ok(!("error" in parseDesign(base([{ type: "text", id: "t", html: '<p><a href="mailto:{email}">x</a></p>', color: "#111111", size: "md", align: "left" }]))));
});

test("an invisible link doesn't count as delivering {link}", () => {
  const link = "https://dasavandir.org/attestation";
  for (const html of [`<p><a href="{link}"></a></p>`, `<p><a href="{link}">.</a></p>`]) {
    const design = ok(base([{ type: "text", id: "t", html, color: "#111111", size: "md", align: "left" }]));
    assert.equal(renderEmail({ subject: "s", design, vars: { link } }).linkAdded, true, html);
  }
});

test("editor is warned about stripped links; bare https:// is not a link", async () => {
  const { designWarnings } = await import("./email-template.ts");
  const design = ok(base([
    { type: "text", id: "t", html: '<p><a href="http://plain.example">x</a></p>', color: "#111111", size: "md", align: "left" },
    { type: "button", id: "b", label: "Go", url: "{link}", color: "#000000", textColor: "#ffffff", align: "left" },
  ]));
  assert.ok(designWarnings("course_invite", "s", design).some((w) => w.includes("https://")));
  assert.equal(safeUrl("https://"), "");
});

test("attestation {name}: roster name, else profile name, else empty", async () => {
  const { attestationInviteVars } = await import("./email-template.ts");
  const base2 = { email: "t@x.org", subjects: ["Ֆիզիկա", "Քիմիա"], link: "https://a.org" };
  assert.equal(attestationInviteVars({ ...base2, rosterName: "Ani", profileName: "Old" }).name, "Ani");
  assert.equal(attestationInviteVars({ ...base2, rosterName: "", profileName: "Old" }).name, "Old");
  assert.equal(attestationInviteVars({ ...base2 }).name, "");
  assert.equal(attestationInviteVars({ ...base2 }).subjects, "Ֆիզիկա, Քիմիա");
});
