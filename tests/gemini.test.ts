import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { aiStatus, evaluateJson, evaluatePronunciation, geminiRetry } from "@/lib/ai/provider";
import { InterviewEvalSchema, PronunciationSchema } from "@/lib/ai/schemas";

/** Stands in for the Gemini Interactions API. The formats follow Google's documentation; no real key is used. */
let server: Server;
const seen: { key: string; body: Record<string, any> }[] = [];
let replies: { status: number; body: unknown }[] = [];
const ok = (value: unknown, status = "completed") => ({ status: 200, body: { status, steps: [{ type: "thought" }, { type: "model_output", content: [{ type: "text", text: JSON.stringify(value) }] }] } });
const good = { pronunciation: 4, intelligibility: 4.5, fluency: 4, issues: [], comment: "Clear." };
const ask = () => evaluateJson(PronunciationSchema, "SYSTEM", "USER");
beforeAll(async () => {
  server = createServer(async (req, res) => {
    let raw = ""; for await (const c of req) raw += c;
    seen.push({ key: String(req.headers["x-goog-api-key"]), body: JSON.parse(raw) });
    const r = replies.shift()!; res.writeHead(r.status, { "Content-Type": "application/json" }); res.end(JSON.stringify(r.body));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  geminiRetry.waitsMs = [1, 1];
});
afterAll(() => { server.close(); });
beforeEach(() => {
  seen.length = 0; replies = [];
  Object.assign(process.env, { AI_PROVIDER: "", GEMINI_API_KEY: "g-key", GEMINI_MODEL: "", GEMINI_PRONUNCIATION: "", GEMINI_FALLBACK_MODELS: "m2", ANTHROPIC_API_KEY: "", OPENAI_API_KEY: "", GEMINI_BASE_URL: `http://127.0.0.1:${(server.address() as { port: number }).port}` });
});

it("prefers the free Gemini key and sends recordings only when that is switched on", () => {
  process.env.ANTHROPIC_API_KEY = "a";
  expect(aiStatus()).toMatchObject({ provider: "gemini", model: "gemini-3.8-flash", ready: true, pronunciation: false });
  process.env.GEMINI_PRONUNCIATION = "on";
  expect(aiStatus().pronunciationBy).toBe("gemini");
  process.env.AI_PROVIDER = "anthropic";
  expect(aiStatus().provider).toBe("anthropic");
  Object.assign(process.env, { AI_PROVIDER: "gemini", GEMINI_API_KEY: "" });
  expect(aiStatus()).toMatchObject({ ready: false, pronunciation: false });
});
it("sends the documented request, without storage at Google", async () => {
  replies = [ok(good)];
  expect(await ask()).toEqual({ value: good, provider: "gemini", model: "gemini-3.8-flash" });
  expect(seen[0].key).toBe("g-key");
  expect(seen[0].body).toMatchObject({ model: "gemini-3.8-flash", input: "USER", system_instruction: "SYSTEM", store: false, response_format: { type: "text", mime_type: "application/json", schema: { type: "object" } } });
  replies = [ok({}), ok({})];
  await expect(evaluateJson(InterviewEvalSchema, "S", "U")).rejects.toThrow("invalid evaluation");
  expect(JSON.stringify(seen[1].body.response_format.schema)).not.toMatch(/\$schema|9007199254740991/);
});
it("rejects invalid scores and tries once more", async () => {
  replies = [ok({ ...good, fluency: 9 }), ok(good)];
  expect((await ask()).value).toEqual(good);
  replies = [ok(good, "incomplete"), ok(good)];
  expect((await ask()).value).toEqual(good);
});
it("uses another model when one is busy, then waits and starts over", async () => {
  const busy = { status: 503, body: { error: { code: "service_unavailable" } } };
  replies = [busy, ok(good)];
  expect((await ask()).model).toBe("m2"); // the report names the model that really gave the score
  replies = [{ status: 429, body: { error: { code: "rate_limit_exceeded" } } }, busy, ok(good)];
  expect((await ask()).model).toBe("gemini-3.8-flash");
  replies = Array(6).fill(busy);
  await expect(ask()).rejects.toThrow("overloaded");
});
it("does not repeat a request to a model whose daily limit is used up", async () => {
  const quota = { status: 429, body: { error: { code: "quota_exceeded" } } };
  replies = [quota, quota];
  await expect(ask()).rejects.toThrow("daily Gemini limit");
  expect(seen).toHaveLength(2);
});
it("explains a wrong key", async () => {
  // This is the real answer of the live API to an invalid key.
  replies = [{ status: 400, body: [{ error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT" } }] }];
  await expect(ask()).rejects.toThrow("key was rejected");
});
it("sends a recording as audio", async () => {
  process.env.GEMINI_PRONUNCIATION = "on"; replies = [ok(good)];
  expect((await evaluatePronunciation(PronunciationSchema, "PROMPT", Buffer.from("RIFF"))).provider).toBe("gemini");
  expect(seen[0].body.input).toEqual([{ type: "text", text: "PROMPT" }, { type: "audio", data: "UklGRg==", mime_type: "audio/wav" }]);
});
