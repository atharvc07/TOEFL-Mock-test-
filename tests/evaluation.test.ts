import { createServer, type Server } from "node:http";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { useTempDatabase, seedTests } from "./helpers";

vi.mock("@/lib/audio/manifest", () => ({ findBrokenAudio: () => [], readManifest: () => ({}) }));
vi.mock("@/lib/speech/stt", () => ({ sttStatus: () => ({ provider: "local", label: "test", ready: true }), transcribe: async () => ({ text: "I think that is a good idea", by: "test" }) }));
useTempDatabase();
Object.assign(process.env, { AI_PROVIDER: "", GEMINI_API_KEY: "", GEMINI_PRONUNCIATION: "", OPENAI_API_KEY: "", ANTHROPIC_API_KEY: "", ANTHROPIC_MODEL: "claude-opus-5-6" });

/** Stands in for the Anthropic API and speaks its streaming protocol. */
let server: Server;
const seen: { system: string; messages: { content: string }[]; fallbacks?: unknown }[] = [];
let breakNext = 0;
const crit = (keys: string[], v: number) => Object.fromEntries(keys.map((k) => [k, v]));
const common = { strengths: ["Clear."], weaknesses: ["Short."], feedback: "Fine.", suggestions: ["Add an example."], grammarIssues: [{ original: "where is it", correction: "where it is", explanation: "Order.", category: "embedded_questions" }] };
beforeAll(async () => {
  server = createServer(async (req, res) => {
    let raw = ""; for await (const c of req) raw += c;
    const body = JSON.parse(raw); seen.push(body);
    const interview = body.system.includes("interview answers");
    let out: object = interview
      ? { ...common, answers: [1, 2, 3, 4].map((number) => ({ number, criteria: crit(["relevance", "completeness", "organisation", "naturalness", "grammar", "vocabulary", "fluency"], 4), feedback: "OK", betterVersion: "Better." })) }
      : { ...common, criteria: crit(["taskCompletion", "grammar", "vocabulary", "organisation", "clarity", "coherence", "development"], 5), requirementsMet: [], correctedText: "Corrected.", improvedSample: "Improved." };
    if (breakNext > 0) { breakNext--; out = { ...out, criteria: { grammar: 9 }, answers: [] }; }
    const ev = (type: string, d: object) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`);
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    ev("message_start", { message: { id: "msg_1", type: "message", role: "assistant", model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } });
    ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } });
    ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: JSON.stringify(out) } });
    ev("content_block_stop", { index: 0 });
    ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 5 } });
    ev("message_stop", {}); res.end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  await seedTests(1);
});
afterAll(() => { server.close(); });

async function wait(id: string) {
  const { evaluationStatus } = await import("@/lib/evaluate");
  while (evaluationStatus(id).running) await new Promise((r) => setTimeout(r, 50));
  return evaluationStatus(id);
}
const ORIGINAL = "I want to tell you where is it the problem because " + "I missed the field trip and I need help ".repeat(12);

it("scores a full attempt, keeps the original text, and reports honestly without a provider", async () => {
  const { db } = await import("@/lib/db");
  const E = await import("@/lib/exam/engine");
  const { saveRecording } = await import("@/lib/exam/recording");
  const { getReport } = await import("@/lib/report");
  const { startEvaluation } = await import("@/lib/evaluate");
  const { writeWav } = await import("@/lib/speech/wav");
  const { exportCsv, exportJson, exportWriting, exportAudio } = await import("@/lib/export");
  const { createBackup } = await import("@/lib/backup");

  const { id } = await E.startAttempt({ testId: "test-01", mode: "STRICT" });
  const tone = writeWav({ sampleRate: 16000, samples: Float32Array.from({ length: 48000 }, (_, i) => (i > 4000 ? 0.3 * Math.sin(i / 10) : 0)) });
  for (let s = await E.getExamState(id); s.current; s = await E.getExamState(id)) {
    const a = await E.beginStage(id, s.current.key), key = a.current!.key;
    if (key === "WRITING_2" || key === "WRITING_3") await E.saveAnswers(id, key, [{ questionId: a.current!.questions[0].id, answer: { subject: "Trip", text: ORIGINAL } }]);
    if (key === "SPEAKING_1") for (const q of a.current!.questions) {
      const f = new FormData(); f.set("questionId", q.id); f.set("original", new Blob(["x".repeat(500)], { type: "audio/webm;codecs=opus" })); f.set("wav", new Blob([new Uint8Array(tone)], { type: "audio/wav" })); f.set("durationMs", "3000");
      await saveRecording(id, f);
      await expect(saveRecording(id, f)).rejects.toMatchObject({ code: "ALREADY_RECORDED" });
    }
    await E.submitStage(id, key, [], false);
  }
  await wait(id);
  let r = await getReport(id);
  expect(r.pending).toBe(true);
  expect(r.overall).toBeNull();
  expect(r.sections.find((s) => s.section === "WRITING")!.band).toBeNull();
  expect(r.recordings).toHaveLength(11);
  expect(r.recordings[0].transcript).toBe("I think that is a good idea");

  process.env.ANTHROPIC_API_KEY = "test-key";
  breakNext = 1; // the first reply is invalid and must be rejected, then retried
  startEvaluation(id);
  expect((await wait(id)).errors).toEqual([]);
  r = await getReport(id);
  expect(seen.length).toBe(4);
  expect(seen[0].fallbacks).toBe("default");
  expect(r.pending).toBe(false);
  expect(r.writing.every((w) => w.text === ORIGINAL && w.corrected === "Corrected.")).toBe(true);
  expect(r.sections.find((s) => s.section === "SPEAKING")!.status).toBe("TRANSCRIPT_ONLY");
  expect(r.overall).not.toBeNull();
  expect(r.tips).toHaveLength(5);

  startEvaluation(id); await wait(id);
  expect(seen.length).toBe(4); // finished work is not paid for twice

  const csv = await exportCsv(id);
  expect(csv.trim().split("\r\n")).toHaveLength(1 + 120);
  expect(JSON.parse(await exportJson(id)).attempts[0].recordings).toHaveLength(11);
  expect((await exportWriting(id)).text).toContain(ORIGINAL.trim());
  expect((await exportAudio(id)).length).toBeGreaterThan(1000);
  expect(readFileSync(path.join(process.env.TOEFL_DATA_DIR!, "writing/test-01/attempt-001/discussion.txt"), "utf8")).toBe(ORIGINAL);
  const b = await createBackup();
  expect(readFileSync(path.join(process.env.TOEFL_DATA_DIR!, "backups", b.name)).toString("latin1", 0, 15)).toBe("SQLite format 3");
  expect(await db.progressHistory.count()).toBe(1);
});

it("limits short or off-task writing and does not reward length", async () => {
  const { writingBand } = await import("@/lib/evaluate");
  const c = (v: number, t = v) => ({ taskCompletion: t, grammar: v, vocabulary: v, organisation: v, clarity: v, coherence: v, development: v });
  expect(writingBand(c(6), 30, "DISCUSSION").band).toBe(3);
  expect(writingBand(c(6, 1.5), 150, "EMAIL").band).toBe(2.5);
  expect(writingBand(c(4), 120, "DISCUSSION").band).toBe(writingBand(c(4), 900, "DISCUSSION").band);
});
