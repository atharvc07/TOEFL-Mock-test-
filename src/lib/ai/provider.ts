import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";

export type AiProvider = "gemini" | "anthropic" | "openai" | "none";
export class AiError extends Error {}

const anthropicModel = () => process.env.ANTHROPIC_MODEL || "claude-opus-5-6";
const openaiModel = () => process.env.OPENAI_MODEL || "gpt-4o";
/** OPENAI_BASE_URL allows a compatible gateway. */
export const openaiBase = () => process.env.OPENAI_BASE_URL || "https://api.openai.com/v1";
const audioModel = () => process.env.OPENAI_AUDIO_MODEL || "gpt-4o-audio-preview";

const geminiModel = () => process.env.GEMINI_MODEL || "gemini-3.8-flash";
export const PROVIDER_LABEL: Record<AiProvider, string> = { gemini: "Google Gemini", anthropic: "Anthropic", openai: "OpenAI", none: "None" };

export function aiStatus(): { provider: AiProvider; model: string; ready: boolean; pronunciation: boolean; pronunciationBy: "gemini" | "openai" | null } {
  const want = (process.env.AI_PROVIDER || "").toLowerCase();
  const g = !!process.env.GEMINI_API_KEY, a = !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN), o = !!process.env.OPENAI_API_KEY;
  // With AI_PROVIDER=anthropic and no key, the SDK may still find a sign-in made with `ant auth login`.
  const provider: AiProvider = want === "none" ? "none" : want === "gemini" ? (g ? "gemini" : "none") : want === "openai" ? (o ? "openai" : "none") : want === "anthropic" ? "anthropic"
    : g ? "gemini" : a ? "anthropic" : o ? "openai" : "none";
  // Voice recordings go to Gemini only after an explicit choice: Google may use and review what is sent to its free tier.
  const pronunciationBy = g && /^(on|true|1|yes)$/i.test(process.env.GEMINI_PRONUNCIATION || "") ? "gemini" : o ? "openai" : null;
  return { provider, model: { gemini: geminiModel, anthropic: anthropicModel, openai: openaiModel, none: () => "" }[provider](), ready: provider !== "none", pronunciation: !!pronunciationBy, pronunciationBy };
}

/** Models that accept automatic re-routing when a safety classifier declines a request. */
const FALLBACK_MODELS = /^claude-(opus-5|opus-5-5|opus-5-6|sonnet-5-5|sonnet-5-6|fable-5-1|fable-5-2)$/;

async function askAnthropic<T>(schema: z.ZodType<T>, system: string, user: string): Promise<unknown> {
  const client = new Anthropic({ timeout: 180_000, maxRetries: 2, ...(process.env.ANTHROPIC_API_KEY ? {} : { apiKey: undefined }) });
  const model = anthropicModel();
  const { type, schema: json } = zodOutputFormat(schema);
  const res = await client.beta.messages.stream({
    model, max_tokens: 24_000, system, messages: [{ role: "user", content: user }],
    output_config: { effort: "medium", format: { type, schema: json } },
    ...(FALLBACK_MODELS.test(model) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
  }).finalMessage();
  if (res.stop_reason !== "end_turn") throw new AiError(`The model stopped early (${res.stop_reason}).`);
  return JSON.parse(res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(""));
}

async function openaiChat(body: object): Promise<string> {
  const r = await fetch(`${openaiBase()}/chat/completions`, {
    method: "POST", headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(body), signal: AbortSignal.timeout(180_000),
  });
  if (!r.ok) throw new AiError(`OpenAI returned ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const text = ((await r.json()) as { choices: { message: { content: string | null } }[] }).choices[0]?.message.content;
  if (!text) throw new AiError("OpenAI returned an empty answer.");
  return text;
}

/** Waiting times before a throttled or overloaded Gemini request is sent again. Free-tier limits count per minute. */
export const geminiRetry = { waitsMs: [5_000, 20_000, 40_000] };
let geminiQueue: Promise<unknown> = Promise.resolve();
type GeminiPart = { type: "text"; text: string } | { type: "audio"; data: string; mime_type: string };

/** Zod adds keywords that Gemini does not need: the schema id and the limits of a JavaScript integer. */
const geminiSchema = (schema: z.ZodType) => JSON.parse(JSON.stringify(z.toJSONSchema(schema), (k, v) => (k === "$schema" || (/^(minimum|maximum)$/.test(k) && Math.abs(v) === Number.MAX_SAFE_INTEGER) ? undefined : v)));

/** The chosen model first, then other free models for when it is busy or its limit is reached. */
const geminiModels = () => [...new Set([geminiModel(), ...(process.env.GEMINI_FALLBACK_MODELS ?? "gemini-3.6-flash,gemini-3.5-flash-lite").split(",").map((m) => m.trim()).filter(Boolean)])];
interface GeminiReply { raw: unknown; model: string }

/** Gemini Interactions API. Requests run one after another to stay inside the free-tier limits. */
function askGemini(schema: z.ZodType, input: string | GeminiPart[], system?: string): Promise<GeminiReply> {
  const next = geminiQueue.then(() => geminiRequest(schema, input, system));
  geminiQueue = next.catch(() => {});
  return next;
}
async function geminiRequest(schema: z.ZodType, input: string | GeminiPart[], system?: string): Promise<GeminiReply> {
  const usedUp = new Set<string>();
  let last = new AiError("Gemini gave no answer.");
  for (let n = 0; ; n++) {
    for (const model of geminiModels()) {
      if (usedUp.has(model)) continue;
      const r = await geminiCall(model, schema, input, system);
      if ("raw" in r) return { raw: r.raw, model };
      last = r.error;
      if (r.usedUp) usedUp.add(model);
    }
    const wait = geminiRetry.waitsMs[n];
    if (wait === undefined || usedUp.size === geminiModels().length) throw last;
    await new Promise((ok) => setTimeout(ok, wait));
  }
}
/** One request. Problems that another model or a later try may solve are returned; all others are thrown. */
async function geminiCall(model: string, schema: z.ZodType, input: string | GeminiPart[], system?: string): Promise<{ raw: unknown } | { error: AiError; usedUp?: boolean }> {
  let r: Response, text: string;
  try {
    r = await fetch(`${process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta"}/interactions`, {
      method: "POST", headers: { "x-goog-api-key": process.env.GEMINI_API_KEY!, "Content-Type": "application/json", "Api-Revision": "2026-05-20" },
      body: JSON.stringify({
        model, input, ...(system ? { system_instruction: system } : {}), store: false,
        generation_config: { max_output_tokens: 32_000 },
        response_format: { type: "text", mime_type: "application/json", schema: geminiSchema(schema) },
      }), signal: AbortSignal.timeout(90_000),
    });
    text = await r.text();
  } catch (e) {
    return { error: new AiError((e as Error).name === "TimeoutError" ? "Gemini took too long to answer. Try again in a few minutes." : "The connection to Gemini failed. Check the internet connection and try again.") };
  }
  if (r.ok) {
    const j = JSON.parse(text) as { status: string; steps?: { type: string; content?: { type: string; text?: string }[] }[] };
    if (j.status !== "completed") throw new AiError(`The model stopped early (${j.status}).`);
    return { raw: parseJson((j.steps ?? []).filter((x) => x.type === "model_output").flatMap((x) => x.content ?? []).map((c) => (c.type === "text" ? c.text ?? "" : "")).join("")) };
  }
  if (r.status === 401 || /API_KEY_INVALID|API key not valid/i.test(text)) throw new AiError("The Gemini API key was rejected. Check GEMINI_API_KEY in .env. A new key can take a minute to start working.");
  if (r.status === 429 && /quota_exceeded|per ?day/i.test(text)) return { usedUp: true, error: new AiError("The free daily Gemini limit is used up. It resets at midnight Pacific Time. Your answers are saved; evaluate them again later.") };
  if (r.status === 429) return { error: new AiError("Gemini is limiting requests. Try again in a few minutes.") };
  if (r.status === 408 || r.status >= 500) return { error: new AiError("Gemini is overloaded. Try again in a few minutes.") };
  if (r.status === 404) return { usedUp: true, error: new AiError(`Gemini does not offer the model "${model}". Check GEMINI_MODEL in .env.`) };
  throw new AiError(`Gemini returned ${r.status}: ${/"message":\s*"([^"]{0,200})/.exec(text)?.[1] ?? "unknown error"}`);
}
const parseJson = (s: string): unknown => JSON.parse(s.slice(s.indexOf("{"), s.lastIndexOf("}") + 1));

/** Asks the configured model for JSON and validates it. One retry if the output does not match the schema. */
export async function evaluateJson<T>(schema: z.ZodType<T>, system: string, user: string, extraCheck?: (v: T) => string | null): Promise<{ value: T; provider: string; model: string }> {
  const s = aiStatus();
  if (!s.ready) throw new AiError("No AI provider is configured.");
  let last = "";
  for (let i = 0; i < 2; i++) {
    let raw: unknown, model = s.model;
    try {
      if (s.provider === "gemini") ({ raw, model } = await askGemini(schema, user, system));
      else raw = s.provider === "anthropic" ? await askAnthropic(schema, system, user) : parseJson(await openaiChat({
        model: s.model, messages: [{ role: "system", content: system }, { role: "user", content: user }],
        response_format: { type: "json_schema", json_schema: { name: "evaluation", strict: true, schema: z.toJSONSchema(schema) } },
      }));
    } catch (e) {
      if (e instanceof SyntaxError || (e instanceof AiError && /stopped early/.test(e.message))) { last = e.message; continue; }
      if (e instanceof Anthropic.AuthenticationError) throw new AiError("The Anthropic API key was rejected. Check ANTHROPIC_API_KEY in .env.");
      if (e instanceof Anthropic.RateLimitError) throw new AiError("The AI provider is rate-limiting requests. Try again in a minute.");
      if (e instanceof Anthropic.APIConnectionError) throw new AiError("The AI provider could not be reached. Check the internet connection.");
      throw e;
    }
    const parsed = schema.safeParse(raw);
    if (!parsed.success) { last = parsed.error.issues[0].message; continue; }
    const problem = extraCheck?.(parsed.data);
    if (problem) { last = problem; continue; }
    return { value: parsed.data, provider: s.provider, model };
  }
  throw new AiError(`The AI returned an invalid evaluation (${last}).`);
}

/** Sends the recording itself to an audio-capable model. See aiStatus for when this is allowed. */
export async function evaluatePronunciation<T>(schema: z.ZodType<T>, prompt: string, wav: Buffer): Promise<{ value: T; provider: string; model: string }> {
  if (aiStatus().pronunciationBy === "gemini") {
    const { raw, model } = await askGemini(schema, [{ type: "text", text: prompt }, { type: "audio", data: wav.toString("base64"), mime_type: "audio/wav" }]);
    return { value: schema.parse(raw), provider: "gemini", model };
  }
  const text = await openaiChat({
    model: audioModel(), modalities: ["text"],
    messages: [{ role: "user", content: [
      { type: "text", text: `${prompt}\nReply with JSON only, matching this JSON Schema:\n${JSON.stringify(z.toJSONSchema(schema))}` },
      { type: "input_audio", input_audio: { data: wav.toString("base64"), format: "wav" } },
    ] }],
  });
  return { value: schema.parse(parseJson(text)), provider: "openai", model: audioModel() };
}
