import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { readWav, writeWav } from "../speech/wav";
import { hashNumber, type AudioScript, type Segment } from "./script";

export interface TtsResult { data: Buffer; ext: "mp3" | "wav"; durationMs: number }
export interface TtsProvider { name: string; render(script: AudioScript): Promise<TtsResult> }

const escapeXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Microsoft Edge voices. Internet is needed only while generating. MP3 frames at a constant bitrate can be joined directly. */
export const edgeProvider: TtsProvider = {
  name: "edge",
  async render(script) {
    const { MsEdgeTTS, OUTPUT_FORMAT } = await import("msedge-tts");
    const parts: Buffer[] = [];
    for (const s of script.segments) {
      const tts = new MsEdgeTTS({ connectionTimeoutMs: 10_000, synthesisTimeoutMs: 30_000 });
      try {
        await tts.setMetadata(s.voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
        const { audioStream } = tts.toStream(escapeXml(s.text), { rate: `${s.rate >= 0 ? "+" : ""}${s.rate}%` });
        const chunks: Buffer[] = [];
        for await (const c of audioStream) chunks.push(c as Buffer);
        const audio = Buffer.concat(chunks);
        // 48 kbit/s = 6000 bytes per second; anything shorter than ~0.12 s per word is a truncated reply.
        if (audio.length < s.text.split(/\s+/).length * 700) throw new Error("Speech service returned incomplete audio");
        parts.push(audio);
      } finally { tts.close(); }
    }
    const data = Buffer.concat(parts);
    return { data, ext: "mp3", durationMs: Math.round(data.length / 6) };
  },
};

/** Offline Piper. Voice files are assigned by gender when their name contains a known speaker, otherwise by hash. */
export const piperProvider: TtsProvider = {
  name: "piper",
  async render(script) {
    const exe = process.env.PIPER_PATH, dir = process.env.PIPER_VOICES_DIR;
    if (!exe || !dir) throw new Error("Set PIPER_PATH and PIPER_VOICES_DIR in .env");
    const voices = readdirSync(dir).filter((f) => f.endsWith(".onnx"));
    const female = voices.filter((v) => /amy|kathleen|lessac|ljspeech|hfc_female|kristin|jenny|alba|cori/i.test(v));
    const male = voices.filter((v) => /ryan|joe|john|bryce|danny|hfc_male|norman|alan|kusal|northern/i.test(v));
    const tmp = mkdtempSync(path.join(tmpdir(), "piper-"));
    try {
      const pcm: Float32Array[] = [];
      let sampleRate = 0;
      for (const [i, s] of script.segments.entries()) {
        const pool = (s.gender === "F" ? female : male).length ? (s.gender === "F" ? female : male) : voices;
        if (!pool.length) throw new Error("No .onnx voices found in PIPER_VOICES_DIR");
        const out = path.join(tmp, `${i}.wav`);
        await runPiper(exe, path.join(dir, pool[hashNumber(s.voice) % pool.length]), s, out);
        const w = readWav(readFileSync(out));
        if (sampleRate && w.sampleRate !== sampleRate) throw new Error("Piper voices must share one sample rate");
        sampleRate = w.sampleRate;
        pcm.push(w.samples, new Float32Array(Math.round(sampleRate * 0.45)));
      }
      const samples = new Float32Array(pcm.reduce((n, p) => n + p.length, 0));
      let at = 0;
      for (const p of pcm) { samples.set(p, at); at += p.length; }
      return { data: writeWav({ sampleRate, samples }), ext: "wav", durationMs: Math.round((samples.length / sampleRate) * 1000) };
    } finally { rmSync(tmp, { recursive: true, force: true }); }
  },
};
function runPiper(exe: string, model: string, s: Segment, out: string) {
  return new Promise<void>((resolve, reject) => {
    const p = spawn(exe, ["--model", model, "--output_file", out, "--length_scale", String(1 - s.rate / 100)], { stdio: ["pipe", "ignore", "ignore"] });
    p.on("error", reject);
    p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`Piper exited with ${code}`))));
    p.stdin.end(s.text.replace(/\s+/g, " ") + "\n");
  });
}
export const getTtsProvider = () => ((process.env.TTS_PROVIDER || "edge").toLowerCase() === "piper" ? piperProvider : edgeProvider);
