import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** Creates an empty, migrated database in a temporary folder. Call before importing anything that uses the database. */
export function useTempDatabase() {
  const dir = mkdtempSync(path.join(tmpdir(), "toefl-test-"));
  process.env.TOEFL_DATA_DIR = path.join(dir, "data");
  mkdirSync(process.env.TOEFL_DATA_DIR);
  process.env.DATABASE_URL = `file:${path.join(dir, "test.db").replace(/\\/g, "/")}`;
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], { env: process.env, stdio: "pipe" });
  return dir;
}
export async function seedTests(...numbers: number[]) {
  const { db } = await import("@/lib/db");
  const { toRows } = await import("@/lib/content/import");
  const { TestContentSchema } = await import("@/lib/content/schema");
  for (const n of numbers) {
    const r = toRows(TestContentSchema.parse(JSON.parse(readFileSync(`content/tests/test-${String(n).padStart(2, "0")}.json`, "utf8"))), "t");
    await db.$transaction([db.mockTest.create({ data: r.test }), db.module.createMany({ data: r.modules }), db.stimulus.createMany({ data: r.stimuli }), db.question.createMany({ data: r.questions })]);
  }
  return db;
}
