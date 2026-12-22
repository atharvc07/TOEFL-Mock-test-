// Minimal stand-in for the Gemini and Anthropic APIs, used only by the end-to-end test.
import { createServer } from "node:http";
const crit = (keys, v) => Object.fromEntries(keys.map((k) => [k, v]));
const common = { strengths: ["You state your opinion in the first sentence."], weaknesses: ["The second reason has no example."], feedback: "Your answer is relevant and easy to follow, but it needs more support.", suggestions: ["Add one specific example to each reason."], grammarIssues: [{ original: "where is the office", correction: "where the office is", explanation: "Use statement word order in an embedded question.", category: "embedded_questions" }] };
export function startMock() {
  const server = createServer(async (req, res) => {
    let raw = ""; for await (const c of req) raw += c;
    const body = JSON.parse(raw);
    const out = (body.system ?? body.system_instruction).includes("interview answers")
      ? { ...common, answers: [1, 2, 3, 4].map((number) => ({ number, criteria: crit(["relevance", "completeness", "organisation", "naturalness", "grammar", "vocabulary", "fluency"], 4), feedback: "Relevant, but short.", betterVersion: "I grew up in a small town, and that shaped the way I study." })) }
      : { ...common, criteria: crit(["taskCompletion", "grammar", "vocabulary", "organisation", "clarity", "coherence", "development"], 4.5), requirementsMet: [], correctedText: "Corrected text.", improvedSample: "Improved sample." };
    if (req.url.endsWith("/interactions")) { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text: JSON.stringify(out) }] }] })); return; }
    const ev = (type, d) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`);
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    ev("message_start", { message: { id: "m", type: "message", role: "assistant", model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } });
    ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } });
    ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: JSON.stringify(out) } });
    ev("content_block_stop", { index: 0 }); ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 1 } }); ev("message_stop", {}); res.end();
  });
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() })));
}
