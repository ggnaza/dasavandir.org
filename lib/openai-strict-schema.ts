/**
 * Gemini-dialect schema → OpenAI strict structured-output schema: lowercase types,
 * every object `additionalProperties: false` with ALL keys required, nullability as
 * a type array. Pure and module-neutral, so importers need no dependency on another module (ADR-0012).
 */
export function toOpenAIStrictSchema(schema: unknown): Record<string, unknown> {
  if (!schema || typeof schema !== "object") return {};
  const src = schema as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  const rawType = typeof src.type === "string" ? src.type.toLowerCase() : undefined;
  if (rawType) out.type = src.nullable === true ? [rawType, "null"] : rawType;
  if (typeof src.description === "string") out.description = src.description;
  if (Array.isArray(src.enum)) out.enum = src.enum;
  if (rawType === "object" && src.properties && typeof src.properties === "object") {
    const props = src.properties as Record<string, unknown>;
    const req = Array.isArray(src.required) ? (src.required as string[]) : [];
    out.properties = Object.fromEntries(
      Object.entries(props).map(([k, v]) => {
        const child = toOpenAIStrictSchema(v);
        // Strict mode: every key required; an optional key becomes required-but-nullable.
        if (!req.includes(k) && typeof child.type === "string") child.type = [child.type, "null"];
        return [k, child];
      }),
    );
    out.required = Object.keys(props);
    out.additionalProperties = false;
  }
  if (rawType === "array" && src.items) out.items = toOpenAIStrictSchema(src.items);
  return out;
}
