/** Imports content/tests/*.json into SQLite. Existing attempts are never touched. */
import "./env";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { TestContentSchema } from "../src/lib/content/schema";
import { toRows } from "../src/lib/content/import";
import { db } from "../src/lib/db";

const IMPORTER_VERSION = "1";

async function main() {
  const dir = "content/tests";
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => /^test-\d\d\.json$/.test(f)).sort() : [];
  let known: Map<string, string>;
  try {
    known = new Map((await db.mockTest.findMany({ select: { id: true, hash: true } })).map((t) => [t.id, t.hash]));
  } catch {
    console.error("The database is not ready. Run:  npx prisma migrate dev");
    process.exit(1);
  }
  let changed = 0;
  for (const f of files) {
    const raw = readFileSync(`${dir}/${f}`, "utf8");
    const hash = createHash("sha1").update(IMPORTER_VERSION + raw.replace(/\r\n/g, "\n")).digest("hex");
    if (known.get(f.slice(0, 7)) === hash) continue;
    const rows = toRows(TestContentSchema.parse(JSON.parse(raw)), hash);
    // Upserts keep question ids stable, so earlier attempts stay linked to their questions.
    await db.$transaction([
      db.mockTest.upsert({ where: { id: rows.test.id }, create: rows.test, update: rows.test }),
      ...rows.modules.map((m) => db.module.upsert({ where: { id: m.id }, create: m, update: m })),
      ...rows.stimuli.map((s) => db.stimulus.upsert({ where: { id: s.id }, create: s, update: s })),
      ...rows.questions.map((q) => db.question.upsert({ where: { id: q.id }, create: q, update: q })),
    ]);
    changed++;
  }
  console.log(`Content bank: ${files.length} tests (${changed} imported or updated).`);
}
main().finally(() => db.$disconnect());
