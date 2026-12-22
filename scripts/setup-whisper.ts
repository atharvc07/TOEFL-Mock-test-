import "./env";
import { mkdirSync } from "node:fs";
import { MODELS_DIR } from "../src/lib/paths";
import { loadWhisper, whisperModel } from "../src/lib/speech/stt";

mkdirSync(MODELS_DIR, { recursive: true });
console.log(`Downloading ${whisperModel()} from huggingface.co into data/models ...`);
async function main() {
  const model = await loadWhisper(true);
  await model(new Float32Array(16000), {});
  console.log("Speech recognition is ready and works offline.");
}
main().catch((e) => { console.error(e); process.exit(1); });
