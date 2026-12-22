import { createHash } from "node:crypto";

export interface Segment { voice: string; gender: "F" | "M"; rate: number; text: string }
export interface AudioScript { segments: Segment[] }

const F = ["en-US-AriaNeural", "en-US-JennyNeural", "en-US-MichelleNeural", "en-GB-SoniaNeural", "en-US-AvaNeural", "en-AU-NatashaNeural", "en-US-EmmaNeural"];
const M = ["en-US-GuyNeural", "en-US-AndrewNeural", "en-US-BrianNeural", "en-GB-RyanNeural", "en-US-ChristopherNeural", "en-US-EricNeural", "en-US-RogerNeural"];

export const hashNumber = (s: string) => createHash("sha1").update(s).digest().readUInt32BE(0);

/** Harder forms and the Upper path are spoken faster; each recording also varies slightly. */
export function speakingRate(testNumber: number, kind: string, id: string): number {
  const base = testNumber <= 5 ? -8 : testNumber <= 10 ? -5 : testNumber <= 15 ? -2 : 1;
  return base + (kind === "LOWER" ? -4 : kind === "UPPER" ? 3 : 0) + (hashNumber(id) % 5) - 2;
}
export function pickVoice(gender: "F" | "M", seed: string, taken: string[] = []): string {
  const pool = (gender === "F" ? F : M).filter((v) => !taken.includes(v));
  return pool[hashNumber(seed) % pool.length];
}
export const scriptHash = (s: AudioScript) => createHash("sha1").update(JSON.stringify(s.segments)).digest("hex");
