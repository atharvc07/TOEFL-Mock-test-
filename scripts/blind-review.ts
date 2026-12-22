/**
 * Answer-key check by independent solving.
 *   tsx scripts/blind-review.ts export <dir> <n...>   writes question sheets without keys
 *   tsx scripts/blind-review.ts compare <dir>         compares <dir>/answers-NN.json ({"answers": {id: letter}}) with the keys
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { toRows, type SecretData } from "../src/lib/content/import";
import { TestContentSchema } from "../src/lib/content/schema";
import { pad } from "../src/lib/paths";

const [cmd, dir, ...rest] = process.argv.slice(2);
const load = (n: number) => toRows(TestContentSchema.parse(JSON.parse(readFileSync(`content/tests/test-${pad(n)}.json`, "utf8"))), "");
const short = (id: string) => id.slice(8).replace("reading", "R").replace("listening", "L");
if (cmd === "export") {
  mkdirSync(dir, { recursive: true });
  for (const n of rest.map(Number)) {
    const r = load(n);
    let out = `# Test ${n}\n`;
    for (const s of r.stimuli) {
      const qs = r.questions.filter((q) => q.stimulusId === s.id);
      const p = JSON.parse(s.publicData), x = JSON.parse(s.secretData) as SecretData;
      if (!JSON.parse(qs[0].publicData).options) continue;
      out += `\n## ${s.taskType}\n${p.title ?? ""}\n${p.text ?? x.transcript!.map((t) => (t.speaker ? `${t.speaker}: ` : "") + t.text).join("\n")}\n`;
      for (const q of qs) { const d = JSON.parse(q.publicData); out += `[${short(q.id)}] ${d.prompt ?? "Best response?"}\n${d.options.map((o: { id: string; text: string }) => ` ${o.id}) ${o.text}`).join("\n")}\n`; }
    }
    writeFileSync(`${dir}/sheet-${pad(n)}.md`, out);
  }
} else {
  let total = 0, same = 0;
  for (const f of readdirSync(dir).filter((x) => /^answers-\d\d\.json$/.test(x)).sort()) {
    const n = Number(f.slice(8, 10)), a = JSON.parse(readFileSync(`${dir}/${f}`, "utf8")).answers as Record<string, string>;
    if (!existsSync(`content/tests/test-${pad(n)}.json`)) continue;
    const r = load(n);
    const qs = r.questions.filter((q) => JSON.parse(q.answerKey).type === "choice");
    const bad = qs.filter((q) => a[short(q.id)] !== JSON.parse(q.answerKey).correct);
    total += qs.length; same += qs.length - bad.length;
    console.log(`T${n}: ${qs.length - bad.length}/${qs.length}`);
    for (const q of bad) {
      const d = JSON.parse(q.publicData), k = JSON.parse(q.answerKey);
      console.log(`  ${short(q.id)} "${(d.prompt ?? "response").slice(0, 110)}" key="${k.text}" solver="${d.options.find((o: { id: string }) => o.id === a[short(q.id)])?.text}"`);
    }
  }
  console.log(`Agreement ${same}/${total}`);
}
