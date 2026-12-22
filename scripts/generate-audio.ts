/**
 * npm run audio:generate            create missing or outdated recordings for all tests
 * npm run audio:generate -- 1 2     only these tests
 * npm run audio:verify              check every file against the manifest
 */
import "./env";
import { createHash } from "node:crypto";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { findBrokenAudio, MANIFEST, readManifest } from "../src/lib/audio/manifest";
import { getTtsProvider } from "../src/lib/audio/tts";
import type { SecretData } from "../src/lib/content/import";
import { db } from "../src/lib/db";
import { AUDIO_DIR, pad } from "../src/lib/paths";

const CONCURRENCY = 8;

async function main() {
  const nums = process.argv.slice(2).filter((a) => /^\d+$/.test(a)).map(Number);
  const where = nums.length ? { module: { testId: { in: nums.map((n) => `test-${pad(n)}`) } } } : {};
  const stimuli = await db.stimulus.findMany({ where: { ...where, ttsHash: { not: null } }, orderBy: { id: "asc" } });
  const broken = new Set(findBrokenAudio(stimuli));
  if (process.argv.includes("--verify")) {
    console.log(`${stimuli.length - broken.size}/${stimuli.length} recordings are present and intact.`);
    if (broken.size) { console.log([...broken].slice(0, 40).join("\n")); process.exitCode = 1; }
    return;
  }
  const provider = getTtsProvider();
  const todo = stimuli.filter((s) => broken.has(s.id));
  console.log(`${todo.length} of ${stimuli.length} recordings to create with ${provider.name}.`);
  mkdirSync(AUDIO_DIR, { recursive: true });
  const manifest = { ...readManifest() };
  const save = () => { writeFileSync(MANIFEST + ".tmp", JSON.stringify(manifest)); renameSync(MANIFEST + ".tmp", MANIFEST); };
  let done = 0;
  const failed: string[] = [];
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    for (let s = todo.shift(); s; s = todo.shift()) {
      const script = (JSON.parse(s.secretData) as SecretData).audio!;
      for (let attempt = 1; ; attempt++) {
        try {
          const { data, ext, durationMs } = await provider.render(script);
          const file = `${s.id.slice(0, 7)}/${s.id}.${ext}`;
          mkdirSync(path.join(AUDIO_DIR, s.id.slice(0, 7)), { recursive: true });
          writeFileSync(path.join(AUDIO_DIR, file), data);
          manifest[s.id] = { file, hash: s.ttsHash!, bytes: data.length, sha1: createHash("sha1").update(data).digest("hex"), durationMs };
          if (++done % 50 === 0) { save(); console.log(`${done} done`); }
          break;
        } catch (e) {
          if (attempt === 4) { failed.push(`${s.id}: ${(e as Error).message}`); break; }
          await new Promise((r) => setTimeout(r, attempt * 1500));
        }
      }
    }
  }));
  save();
  console.log(`Created ${done}. Failed ${failed.length}.`);
  if (failed.length) { console.log(failed.slice(0, 20).join("\n")); process.exitCode = 1; }
}
main().finally(() => db.$disconnect());
