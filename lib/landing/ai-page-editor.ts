// Server-only: "AI assistant" tab of the page editor. The admin describes a change in plain
// words; Claude returns the whole updated list of sections, which is validated against the
// same schema the editor saves with. Nothing is saved here — the admin reviews, then clicks Save.
import Anthropic from "@anthropic-ai/sdk";
const anthropicApiKey = () => process.env.ANTHROPIC_API_KEY;
import { BLOCK_CATALOG, blockList, newBlock, type Block } from "./blocks";

/** Newest model first; fall back if the account can't use it. */
const MODELS = ["claude-sonnet-5-5", "claude-sonnet-4-6"];
const MAX_TOKENS = 16000;

export interface ChatTurn { role: "user" | "assistant"; content: string }
export interface AiCourse { id: string; title: string }

function systemPrompt(courses: AiCourse[]): string {
  const examples = BLOCK_CATALOG.map((c) => ({ label: c.label, hint: c.hint, example: newBlock(c.type, `example-${c.type}`) }));
  return `You edit the public website of Dasavandir.org (an Armenian learning and assessment platform by Armenia Education Initiative, AEI).
A page is a JSON array of sections ("blocks"). Each block: { "id", "type", "visible", "anchor"?, "data" }.

RULES
- Every user-facing text is bilingual: { "en": "...", "hy": "..." }. Always fill BOTH. Armenian must be correct, natural Eastern Armenian in Armenian letters.
- Text formatting inside texts: **bold**, *italic*, ==orange highlight==, [link text](/path or https://...). Newline = line break.
- "richtext" blocks hold simple HTML in data.html (<h2>, <h3>, <p>, <ul>, <li>, <strong>, <em>, <a href>). No <script>, no styles, no iframes.
- Keep the "id" of every existing block unchanged. For a NEW block use an id like "new-1", "new-2".
- Only change what the admin asked for; keep everything else exactly as it is.
- Colours are hex like "#7000E3". AEI brand: charcoal #272626, purple #7000E3, orange #EF5F10, light grey #F2F2F2, white #FFFFFF.
- "anchor" (lowercase letters, digits, dashes) lets the top menu scroll to a section: anchor "about" ↔ menu link "/#about".
- Images: use existing image URLs from the page, or leave "" — never invent image URLs.
- Courses block: "courseIds" may only contain ids from this list (empty list = newest courses automatically):
${courses.length ? courses.map((c) => `  ${c.id} — ${c.title}`).join("\n") : "  (no courses)"}

BLOCK TYPES (with an empty example of each — keep exactly these field names):
${JSON.stringify(examples)}

ANSWER FORMAT — reply with ONLY one JSON object, no markdown fences:
{"reply": "<1-3 short sentences to the admin about what you changed, in the language they wrote in>", "blocks": [ ...the COMPLETE updated page... ]}
If the request is only a question or unclear, answer in "reply" and return "blocks": null.`;
}

function extractJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The AI did not return a page.");
  return JSON.parse(t.slice(start, end + 1));
}

/** Give new / duplicate ids a real unique id. */
function fixIds(blocks: Block[], existing: Set<string>): Block[] {
  const seen = new Set<string>();
  return blocks.map((b) => {
    let id = b.id;
    if (!existing.has(id) || seen.has(id)) id = crypto.randomUUID();
    seen.add(id);
    return { ...b, id };
  });
}

async function call(client: Anthropic, system: string, messages: Anthropic.MessageParam[]): Promise<string> {
  let lastErr: unknown;
  for (const model of MODELS) {
    try {
      const msg = await client.messages.create({ model, max_tokens: MAX_TOKENS, system, messages });
      if (msg.stop_reason === "max_tokens") throw new Error("The page is too long for one AI answer. Try a smaller, more specific request.");
      return msg.content.map((c) => (c.type === "text" ? c.text : "")).join("");
    } catch (e) {
      lastErr = e;
      // Only try the next model when this one isn't available to the account.
      const status = (e as { status?: number }).status;
      if (status !== 404 && status !== 400) throw e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("AI request failed");
}

export async function aiEditPage(input: {
  blocks: Block[];
  history: ChatTurn[];
  message: string;
  courses: AiCourse[];
}): Promise<{ reply: string; blocks: Block[] | null }> {
  const key = anthropicApiKey();
  if (!key) throw new Error("No Claude API key is set on the server (ANTHROPIC_API_KEY).");
  const client = new Anthropic({ apiKey: key });
  const system = systemPrompt(input.courses);

  const messages: Anthropic.MessageParam[] = [
    ...input.history.slice(-10).map((t) => ({ role: t.role, content: t.content.slice(0, 4000) })),
    { role: "user", content: `CURRENT PAGE:\n${JSON.stringify(input.blocks)}\n\nADMIN REQUEST:\n${input.message}` },
  ];
  // Conversation must start with a user turn.
  while (messages.length && messages[0].role !== "user") messages.shift();

  const existing = new Set(input.blocks.map((b) => b.id));
  let text = await call(client, system, messages);

  for (let attempt = 0; attempt < 2; attempt++) {
    let problem: string;
    try {
      const out = extractJson(text) as { reply?: unknown; blocks?: unknown };
      const reply = typeof out.reply === "string" ? out.reply : "Done.";
      if (out.blocks === null || out.blocks === undefined) return { reply, blocks: null };
      const parsed = blockList.safeParse(out.blocks);
      if (parsed.success) return { reply, blocks: fixIds(parsed.data, existing) };
      problem = parsed.error.issues.slice(0, 8).map((i) => `${i.path.join(".")}: ${i.message}`).join("\n");
    } catch (e) {
      problem = e instanceof Error ? e.message : "Invalid JSON";
    }
    if (attempt === 1) break;
    // One repair round: show Claude what was wrong.
    text = await call(client, system, [
      ...messages,
      { role: "assistant", content: text },
      { role: "user", content: `That answer was not valid:\n${problem}\nReply again with the corrected JSON object only.` },
    ]);
  }
  throw new Error("The AI's version of the page didn't pass the checks. Try rephrasing the request.");
}
