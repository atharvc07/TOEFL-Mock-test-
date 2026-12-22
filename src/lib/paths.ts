import path from "node:path";

const ROOT = path.join(/* turbopackIgnore: true */ process.cwd(), "data");
/** Personal data can be redirected, for example by the automated tests. Generated media always stays in data/. */
export const DATA_DIR = process.env.TOEFL_DATA_DIR || ROOT;
export const AUDIO_DIR = path.join(ROOT, "audio");
export const MODELS_DIR = path.join(ROOT, "models");
export const RECORDINGS_DIR = path.join(DATA_DIR, "recordings");
export const WRITING_DIR = path.join(DATA_DIR, "writing");
export const BACKUP_DIR = path.join(DATA_DIR, "backups");
export const pad = (n: number, w = 2) => String(n).padStart(w, "0");
