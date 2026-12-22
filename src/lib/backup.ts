import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { db } from "./db";
import { BACKUP_DIR } from "./paths";

/** Writes a consistent copy of the database, even while the app is running. */
export async function createBackup() {
  mkdirSync(BACKUP_DIR, { recursive: true });
  const name = `toefl-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 23)}.db`;
  const file = path.join(BACKUP_DIR, name);
  await db.$executeRawUnsafe(`VACUUM INTO '${file.replace(/\\/g, "/").replace(/'/g, "''")}'`);
  return { name, bytes: statSync(file).size };
}
export function listBackups() {
  if (!existsSync(BACKUP_DIR)) return [];
  return readdirSync(BACKUP_DIR).filter((f) => f.endsWith(".db")).sort().reverse().map((name) => {
    const s = statSync(path.join(BACKUP_DIR, name));
    return { name, bytes: s.size, at: s.mtime.toISOString() };
  });
}
