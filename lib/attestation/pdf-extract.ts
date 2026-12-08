/**
 * Server side of PDF test import (ADR-0012): read a few rendered test pages with
 * the model the importer chose (Claude, Gemini or OpenAI) and return the questions
 * that start on the "main" pages. Same prompt, schema and checks for every provider.
 *
 * Questions only. The model is told never to give answers, and the schema has no
 * field for one; keys come from the mechanical key importer.
 */
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { z } from "zod/v4";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { anthropicApiKey, geminiApiKey, openaiApiKey } from "@/lib/ai-keys";
import { toOpenAIStrictSchema } from "@/lib/openai-strict-schema";
import type { PdfImportModel } from "@/lib/attestation-pdf-models";
import type { AnswerType } from "@/lib/attestation-core";
import type {
  ExtractedPassage,
  ExtractedQuestion,
} from "@/lib/attestation-pdf-import";

const choice = z.object({ id: z.string(), text: z.string() });

export const extractionSchema = z.object({
  passages: z.array(
    z.object({
      ref: z
        .string()
        .describe(
          "Short id you choose, e.g. P1; questions point at it with passage_ref",
        ),
      label: z
        .string()
        .nullable()
        .describe("Heading printed above the passage, or null"),
      body: z.string().describe("Full passage text, Markdown + KaTeX"),
    }),
  ),
  questions: z.array(
    z.object({
      number: z
        .string()
        .describe('Question number exactly as printed, e.g. "12" or "29.1"'),
      // A plain string: the SDK's JSON-schema transform does not keep enums, and an
      // unexpected type should flag one question (mergeChunks), not fail the chunk.
      answer_type: z
        .string()
        .describe("One of: single, multi, order, match, numeric, short_text"),
      prompt: z.string(),
      options: z.array(choice),
      match_slots: z.array(choice),
      passage_ref: z.string().nullable(),
      needs_figure: z.boolean(),
      figure_description: z.string().nullable(),
      uncertain: z.boolean(),
      uncertainty_note: z.string().nullable(),
    }),
  ),
});

export type Extraction = z.infer<typeof extractionSchema>;

// The same shape in Gemini's responseSchema dialect, converted to OpenAI's strict
// dialect below. Keep the three in step with extractionSchema (parse() re-checks).
const gStr = (description?: string) => ({ type: "STRING", ...(description ? { description } : {}) });
const gNullStr = (description?: string) => ({ ...gStr(description), nullable: true });
const gChoice = {
  type: "OBJECT",
  properties: { id: gStr(), text: gStr() },
  required: ["id", "text"],
};
export const GEMINI_EXTRACTION_SCHEMA = {
  type: "OBJECT",
  properties: {
    passages: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          ref: gStr("Short id you choose, e.g. P1; questions point at it with passage_ref"),
          label: gNullStr("Heading printed above the passage, or null"),
          body: gStr("Full passage text, Markdown + KaTeX"),
        },
        required: ["ref", "label", "body"],
      },
    },
    questions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          number: gStr('Question number exactly as printed, e.g. "12" or "29.1"'),
          // Plain string like extractionSchema: an odd type flags one question in mergeChunks
          // instead of being forced into a valid-looking one.
          answer_type: gStr("One of: single, multi, order, match, numeric, short_text"),
          prompt: gStr(),
          options: { type: "ARRAY", items: gChoice },
          match_slots: { type: "ARRAY", items: gChoice },
          passage_ref: gNullStr(),
          needs_figure: { type: "BOOLEAN" },
          figure_description: gNullStr(),
          uncertain: { type: "BOOLEAN" },
          uncertainty_note: gNullStr(),
        },
        required: [
          "number", "answer_type", "prompt", "options", "match_slots", "passage_ref",
          "needs_figure", "figure_description", "uncertain", "uncertainty_note",
        ],
      },
    },
  },
  required: ["passages", "questions"],
};
const OPENAI_EXTRACTION_SCHEMA = toOpenAIStrictSchema(GEMINI_EXTRACTION_SCHEMA);

const SYSTEM = `You transcribe printed school exam pages (mostly Armenian; also Russian, English, German, French) into structured data for an online test platform. Accuracy of every letter, digit and symbol matters more than anything else: teachers will take this test and it is graded automatically.

Rules:
- Transcribe; never translate, paraphrase, correct, summarise or solve. Keep the original language, spelling and punctuation, including mistakes in the source.
- Never state, guess or hint at a correct answer. There is no field for answers.
- If the page marks a correct answer (a tick, circle, highlight, bold or underline on one choice, or handwriting), do NOT reproduce that mark; transcribe the choice plainly and set uncertain with the note "page has answer marks".
- Text format: Markdown. Math, chemistry and physics notation in KaTeX: $...$ inline, $$...$$ for display (e.g. $\\frac{3T}{4}$, $270^\\circ$, $\\text{H}_2\\text{SO}_4$, $10\\ \\text{м/с}^2$). Keep plain words outside math. Underlined text: <u>...</u>; italics: *...*; bold: **...**. Tables: Markdown tables.
- options: the answer choices with their printed labels as id ("1", "2", "ա", "A", "a" — exactly as printed, without brackets or dots) and their text. A choice that is only a picture: text "" and set needs_figure.
- answer_type:
  single = choose exactly one option;
  multi = choose several options (e.g. "choose all correct", "which statements are true");
  order = put the options in a sequence;
  match = connect items of one list to items of another: put the list being matched FROM (usually lettered А/Б/В, A/B/C or ա/բ/գ) in match_slots and the list matched TO (usually numbered) in options;
  numeric = the answer is a number written by the test taker;
  short_text = the answer is a word or short phrase written by the test taker.
  For numeric and short_text, options and match_slots are [].
- A shared text, table or instructions used by several questions ("Read the text and answer questions 5–9") is a passage: put it in passages once and set passage_ref on each question that uses it. Do not copy it into the prompts.
- Diagrams, graphs, circuits, maps, drawings or photos that cannot be written as text or a table: needs_figure = true and a one-sentence figure_description of what the picture shows (do not describe the answer). Write everything else of the question normally.
- uncertain = true, with a short uncertainty_note, whenever any character, number, sign, subscript or label is hard to read or ambiguous. Prefer flagging over guessing silently.
- Sub-questions with their own number (e.g. 29.1, 29.2) are separate questions; put the shared stem of 29 in a passage.`;

export interface PageImage {
  page: number;
  role: "main" | "context";
  /** base64 JPEG, no data: prefix */
  data: string;
}

export class ExtractionError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "ExtractionError";
  }
}

export async function extractQuestions(
  pages: PageImage[],
  subject: string | null,
  model: PdfImportModel,
  signal?: AbortSignal,
): Promise<{
  passages: ExtractedPassage[];
  questions: ExtractedQuestion[];
  usage: { input: number; output: number };
  model: string;
}> {
  const sorted = [...pages].sort((a, b) => a.page - b.page);
  const main = sorted.filter((p) => p.role === "main").map((p) => p.page);
  const instruction =
    `${subject ? `Subject: ${subject}.\n` : ""}` +
    `Return every question whose number is printed on the MAIN page${main.length > 1 ? "s" : ""} ${main.join(", ")}, complete even if it continues onto a context page. ` +
    `Do not return questions that begin on a context page. Include a passage when a returned question uses it, even if the passage is printed on a context page. ` +
    `If the main pages hold no questions (cover page, instructions), return empty lists.`;
  const label = (p: PageImage) => (p.role === "main" ? `Page ${p.page} (MAIN)` : `Page ${p.page} (context only)`);

  const reply =
    model.provider === "anthropic"
      ? await viaClaude(model.model, sorted, label, instruction, signal)
      : model.provider === "google"
        ? await viaGemini(model.model, sorted, label, instruction, signal)
        : await viaOpenAI(model.model, sorted, label, instruction, signal);

  let parsed: Extraction;
  try {
    parsed = extractionSchema.parse(JSON.parse(reply.text));
  } catch {
    throw new ExtractionError("The AI reply could not be read. Try this part again.", true);
  }

  return {
    passages: parsed.passages,
    // mergeChunks re-checks answer_type and flags anything unexpected.
    questions: parsed.questions.map((q) => ({
      ...q,
      answer_type: q.answer_type.trim().toLowerCase() as AnswerType,
    })),
    usage: reply.usage,
    model: model.model,
  };
}

type Reply = { text: string; usage: { input: number; output: number } };
type Label = (p: PageImage) => string;

const TIMEOUT_MS = 270_000; // inside the route's 300 s, so the browser never sees a platform timeout
const MAX_OUTPUT = 32_000;
const TOO_LONG = "The AI took too long on these pages. Try this part again, or pick a faster model.";
const TOO_MUCH = "These pages produced too much text to read in one go";
const DECLINED = "The AI declined to read these pages. Try another model, or add these questions by hand.";

/**
 * One overall deadline per chunk, linked to the browser's Stop. SDK per-attempt timeouts
 * are not enough: a timed-out attempt is retried with a fresh timeout, and a stream's
 * timeout stops counting once headers arrive — either way the call could outlive the
 * route's 300 s and be billed for an abandoned generation.
 */
function deadline(signal?: AbortSignal) {
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, TIMEOUT_MS);
  const onStop = () => ctrl.abort();
  if (signal?.aborted) ctrl.abort();
  signal?.addEventListener("abort", onStop, { once: true });
  return {
    signal: ctrl.signal,
    /** The ExtractionError for an abort, or null if this was not an abort. */
    abortError: (): ExtractionError | null =>
      signal?.aborted ? new ExtractionError("Stopped", false) : timedOut ? new ExtractionError(TOO_LONG, false) : null,
    clear: () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onStop);
    },
  };
}

async function viaClaude(model: string, pages: PageImage[], label: Label, instruction: string, signal?: AbortSignal): Promise<Reply> {
  const apiKey = anthropicApiKey();
  if (!apiKey) throw new ExtractionError("Claude is not configured on this server (ANTHROPIC_API_KEY is missing)", false);
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: TIMEOUT_MS });
  const content: Anthropic.ContentBlockParam[] = [];
  for (const p of pages) {
    content.push({ type: "text", text: label(p) });
    content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: p.data } });
  }
  content.push({ type: "text", text: instruction });

  const dl = deadline(signal);
  const stream = client.messages.stream(
    {
      model,
      max_tokens: MAX_OUTPUT,
      thinking: { type: "adaptive" },
      // SDK 0.94's zod helper is typed against zod v3 but converts with zod/v4 at runtime,
      // so it needs a v4 schema; the cast only bridges its stale .d.ts.
      output_config: { effort: "medium", format: zodOutputFormat(extractionSchema as never) },
      system: SYSTEM,
      messages: [{ role: "user", content }],
    },
    // Stop or the overall deadline aborts the stream, so nothing is paid for after it.
    { signal: dl.signal },
  );

  let message: Anthropic.Message;
  try {
    message = await stream.finalMessage();
  } catch (e) {
    const aborted = dl.abortError();
    if (aborted) throw aborted;
    if (e instanceof Anthropic.APIConnectionTimeoutError) throw new ExtractionError(TOO_LONG, false);
    if (e instanceof Anthropic.RateLimitError) throw new ExtractionError("The AI service is busy. Try this part again in a minute.", true);
    if (e instanceof Anthropic.AuthenticationError) throw new ExtractionError("The Claude key on this server was rejected", false);
    if (e instanceof Anthropic.BadRequestError) throw new ExtractionError(`The AI service rejected the request: ${e.message}`, false);
    if (e instanceof Anthropic.APIError) throw new ExtractionError(`The AI service failed (${e.status ?? "network"}). Try this part again.`, true);
    throw e;
  } finally {
    dl.clear();
  }

  // Anything but a normal finish is final for these pages: retrying would pay for the same result.
  if (message.stop_reason === "refusal") throw new ExtractionError(DECLINED, false);
  if (message.stop_reason === "max_tokens") throw new ExtractionError(TOO_MUCH, false);
  if (message.stop_reason !== "end_turn") throw new ExtractionError(`The AI stopped early (${message.stop_reason ?? "unknown"})`, false);

  return {
    text: message.content.map((b) => (b.type === "text" ? b.text : "")).join(""),
    usage: { input: message.usage.input_tokens, output: message.usage.output_tokens },
  };
}

async function viaGemini(model: string, pages: PageImage[], label: Label, instruction: string, signal?: AbortSignal): Promise<Reply> {
  const apiKey = geminiApiKey();
  if (!apiKey) throw new ExtractionError("Gemini is not configured on this server (no Google API key)", false);

  const parts: Array<Record<string, unknown>> = [];
  for (const p of pages) {
    parts.push({ text: label(p) });
    parts.push({ inline_data: { mime_type: "image/jpeg", data: p.data } });
  }
  parts.push({ text: instruction });
  const body = JSON.stringify({
    system_instruction: { parts: [{ text: SYSTEM }] },
    contents: [{ role: "user", parts }],
    generationConfig: {
      maxOutputTokens: MAX_OUTPUT,
      responseMimeType: "application/json",
      responseSchema: GEMINI_EXTRACTION_SCHEMA,
      // Gemini 3: ~1120 tokens a page instead of ~560 — small print and subscripts.
      media_resolution: "MEDIA_RESOLUTION_HIGH",
      // Transcription is reading, not reasoning. Higher levels ran away on the same
      // kind of pass in the Gnahatum scorer (thinking ate the output budget).
      thinkingConfig: { thinkingLevel: "low" },
    },
  });

  const dl = deadline(signal);
  try {
    let res: Response | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: "POST",
          // Key in a header, not the URL, so it never lands in a logged URL.
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body,
          signal: dl.signal,
        });
      } catch {
        const aborted = dl.abortError();
        if (aborted) throw aborted;
        if (attempt === 0) continue;
        throw new ExtractionError("Could not reach the AI service. Try this part again.", true);
      }
      if ((res.status === 429 || res.status >= 500) && attempt === 0) {
        await res.body?.cancel().catch(() => {});
        // An immediate re-send of a rate-limited request is just another 429.
        await new Promise((r) => setTimeout(r, 4000));
        const aborted = dl.abortError();
        if (aborted) throw aborted;
        continue;
      }
      break;
    }
    if (!res) throw new ExtractionError("Could not reach the AI service. Try this part again.", true);

    if (!res.ok) {
      const detail = (await res.text().catch(() => "")).slice(0, 300);
      if (dl.abortError()) throw dl.abortError()!;
      console.error(`[attestation pdf import] Gemini ${model} ${res.status}: ${detail}`);
      if (res.status === 429) throw new ExtractionError("The AI service is busy. Try this part again in a minute.", true);
      if (res.status === 401 || res.status === 403) throw new ExtractionError("The Google key on this server was rejected", false);
      if (res.status === 404) throw new ExtractionError(`The model ${model} is not available to this server's Google key`, false);
      if (res.status >= 500) throw new ExtractionError(`The AI service failed (${res.status}). Try this part again.`, true);
      throw new ExtractionError(`The AI service rejected the request (${res.status})`, false);
    }

    let data: {
      candidates?: Array<{ finishReason?: string; content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
      promptFeedback?: { blockReason?: string };
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
    };
    try {
      data = await res.json();
    } catch {
      const aborted = dl.abortError();
      if (aborted) throw aborted;
      throw new ExtractionError("The AI reply could not be read. Try this part again.", true);
    }
    if (data.promptFeedback?.blockReason) throw new ExtractionError(DECLINED, false);
    const candidate = data.candidates?.[0];
    const finish = candidate?.finishReason;
    if (finish === "MAX_TOKENS") throw new ExtractionError(TOO_MUCH, false);
    if (finish && finish !== "STOP") {
      // SAFETY, RECITATION (verbatim text it will not repeat), PROHIBITED_CONTENT, …
      throw new ExtractionError(`The AI declined to read these pages (${finish}). Try another model, or add these questions by hand.`, false);
    }
    // Thought parts are prose and would break the JSON; a long answer may span parts.
    const text = (candidate?.content?.parts ?? [])
      .filter((p) => !p.thought && typeof p.text === "string")
      .map((p) => p.text as string)
      .join("");
    if (!text) throw new ExtractionError("The AI returned nothing for these pages. Try this part again.", true);
    const u = data.usageMetadata ?? {};
    return {
      text,
      usage: { input: u.promptTokenCount ?? 0, output: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) },
    };
  } finally {
    dl.clear();
  }
}

async function viaOpenAI(model: string, pages: PageImage[], label: Label, instruction: string, signal?: AbortSignal): Promise<Reply> {
  const apiKey = openaiApiKey();
  if (!apiKey) throw new ExtractionError("OpenAI is not configured on this server (OPENAI_API_KEY is missing)", false);
  const client = new OpenAI({ apiKey, maxRetries: 1, timeout: TIMEOUT_MS });
  const dl = deadline(signal);

  const content: Array<Record<string, unknown>> = [];
  for (const p of pages) {
    content.push({ type: "input_text", text: label(p) });
    content.push({ type: "input_image", image_url: `data:image/jpeg;base64,${p.data}`, detail: "high" });
  }
  content.push({ type: "input_text", text: instruction });

  let response: OpenAI.Responses.Response;
  try {
    response = await client.responses.create(
      {
        model,
        instructions: SYSTEM,
        input: [{ role: "user", content: content as never }],
        // Transcription is reading, not reasoning (same split as the Gnahatum scorer).
        reasoning: { effort: "low" },
        max_output_tokens: MAX_OUTPUT,
        text: {
          format: { type: "json_schema", name: "attestation_pdf_questions", strict: true, schema: OPENAI_EXTRACTION_SCHEMA },
        },
      },
      // The deadline covers the SDK's retry too (it would otherwise get a fresh 270 s).
      { signal: dl.signal },
    );
  } catch (e) {
    const aborted = dl.abortError();
    if (aborted) throw aborted;
    if (e instanceof OpenAI.APIUserAbortError) throw new ExtractionError("Stopped", false);
    if (e instanceof OpenAI.APIConnectionTimeoutError) throw new ExtractionError(TOO_LONG, false);
    if (e instanceof OpenAI.RateLimitError) {
      // 429 also means "no credits left" (type insufficient_quota); retrying cannot fix that.
      if (e.type === "insufficient_quota" || e.code === "insufficient_quota" || e.code === "credit_balance_exhausted")
        throw new ExtractionError("The OpenAI account has no credits left. Pick another model, or ask an admin to top it up.", false);
      throw new ExtractionError("The AI service is busy. Try this part again in a minute.", true);
    }
    if (e instanceof OpenAI.AuthenticationError || e instanceof OpenAI.PermissionDeniedError)
      throw new ExtractionError("The OpenAI key on this server was rejected", false);
    if (e instanceof OpenAI.NotFoundError) throw new ExtractionError(`The model ${model} is not available to this server's OpenAI key`, false);
    if (e instanceof OpenAI.BadRequestError) throw new ExtractionError(`The AI service rejected the request: ${e.message}`, false);
    if (e instanceof OpenAI.APIError) throw new ExtractionError(`The AI service failed (${e.status ?? "network"}). Try this part again.`, true);
    throw e;
  } finally {
    dl.clear();
  }

  const message = response.output.find((item) => item.type === "message");
  const refused = message?.type === "message" && message.content.some((c) => c.type === "refusal");
  if (refused) throw new ExtractionError(DECLINED, false);
  if (response.status === "incomplete") {
    const why = response.incomplete_details?.reason;
    if (why === "max_output_tokens") throw new ExtractionError(TOO_MUCH, false);
    throw new ExtractionError(`The AI stopped early (${why ?? "incomplete"}). Try another model.`, false);
  }
  if (response.status && response.status !== "completed") throw new ExtractionError(`The AI stopped early (${response.status})`, false);
  const text = response.output_text ?? "";
  if (!text) throw new ExtractionError("The AI returned nothing for these pages. Try this part again.", true);
  return { text, usage: { input: response.usage?.input_tokens ?? 0, output: response.usage?.output_tokens ?? 0 } };
}
