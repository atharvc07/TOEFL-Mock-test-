import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { AUDIO_DIR } from "../paths";

export interface AudioEntry { file: string; hash: string; bytes: number; sha1: string; durationMs: number }
export type Manifest = Record<string, AudioEntry>;
export const MANIFEST = path.join(AUDIO_DIR, "manifest.json");

let cache: { mtime: number; data: Manifest } | null = null;
export function readManifest(): Manifest {
  if (!existsSync(MANIFEST)) return {};
  const mtime = statSync(MANIFEST).mtimeMs;
  if (cache?.mtime !== mtime) cache = { mtime, data: JSON.parse(readFileSync(MANIFEST, "utf8")) };
  return cache.data;
}
/** Returns ids whose audio is missing, truncated, altered or generated from an older script. */
export function findBrokenAudio(stimuli: { id: string; ttsHash: string | null }[], deep = true): string[] {
  const manifest = readManifest();
  return stimuli.filter((s) => {
    if (!s.ttsHash) return false;
    const e = manifest[s.id];
    if (!e || e.hash !== s.ttsHash) return true;
    const file = path.join(AUDIO_DIR, e.file);
    if (!existsSync(file) || statSync(file).size !== e.bytes) return true;
    return deep && createHash("sha1").update(readFileSync(file)).digest("hex") !== e.sha1;
  }).map((s) => s.id);
}
