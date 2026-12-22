import { existsSync } from "node:fs";
import path from "node:path";
import { MODELS_DIR } from "../paths";
import { readWav } from "./wav";

export type SttProvider = "local" | "openai" | "none";
export const whisperModel = () => process.env.LOCAL_WHISPER_MODEL || "onnx-community/whisper-base.en";
export const whisperInstalled = () => existsSync(path.join(MODELS_DIR, ...whisperModel().split("/"), "config.json"));

/** The transcription service that will actually be used. */
export function sttStatus(): { provider: SttProvider; label: string; ready: boolean; hint?: string } {
  const p = (process.env.STT_PROVIDER || "local").toLowerCase();
  if (p === "openai") return process.env.OPENAI_API_KEY
    ? { provider: "openai", label: `OpenAI ${process.env.OPENAI_TRANSCRIBE_MODEL || "whisper-1"}`, ready: true }
    : { provider: "openai", label: "OpenAI", ready: false, hint: "Set OPENAI_API_KEY in .env, or set STT_PROVIDER=local." };
  if (p === "none") return { provider: "none", label: "Off", ready: false, hint: "Set STT_PROVIDER=local in .env." };
  return whisperInstalled()
    ? { provider: "local", label: `Local Whisper (${whisperModel()})`, ready: true }
    : { provider: "local", label: "Local Whisper", ready: false, hint: "Run: npm run whisper:setup" };
}

type Transcriber = (audio: Float32Array, options: object) => Promise<{ text: string }>;
const g = globalThis as unknown as { whisper?: Promise<Transcriber> };

export async function loadWhisper(allowDownload = false): Promise<Transcriber> {
  g.whisper ??= (async () => {
    const { pipeline, env } = await import("@huggingface/transformers");
    env.cacheDir = MODELS_DIR;
    env.allowRemoteModels = allowDownload;
    env.allowLocalModels = true;
    env.localModelPath = MODELS_DIR;
    return (await pipeline("automatic-speech-recognition", whisperModel(), { dtype: "q8", device: "cpu" })) as unknown as Transcriber;
  })();
  g.whisper.catch(() => { g.whisper = undefined; });
  return g.whisper;
}

export async function transcribe(wav: Buffer): Promise<{ text: string; by: string }> {
  const status = sttStatus();
  if (!status.ready) throw new Error(`Transcription is not available. ${status.hint}`);
  if (status.provider === "openai") {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(wav)], { type: "audio/wav" }), "answer.wav");
    form.append("model", process.env.OPENAI_TRANSCRIBE_MODEL || "whisper-1");
    form.append("language", "en");
    const r = await fetch(`${process.env.OPENAI_BASE_URL || "https://api.openai.com/v1"}/audio/transcriptions`, {
      method: "POST", headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` }, body: form, signal: AbortSignal.timeout(120_000),
    });
    if (!r.ok) throw new Error(`OpenAI transcription failed (${r.status})`);
    return { text: String(((await r.json()) as { text: string }).text).trim(), by: status.label };
  }
  const { samples, sampleRate } = readWav(wav);
  if (sampleRate !== 16000) throw new Error("Expected a 16 kHz recording");
  const model = await loadWhisper();
  const out = await model(samples, { chunk_length_s: 30, stride_length_s: 5 });
  return { text: out.text.replace(/\[[^\]]*\]|\([^)]*\)/g, "").trim(), by: status.label };
}
