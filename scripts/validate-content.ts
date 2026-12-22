/**
 * npm run content:validate              all tests + cross-test duplicate checks
 * npm run content:validate -- 3 4       only those tests (still compared with every existing test)
 * npm run content:validate -- --gaps 3  print the Complete the Words gaps of a test
 * npm run content:validate -- --words 3 print words missing from the dictionary (possible misspellings)
 */
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { TestContentSchema, type Mcq, type TestContent } from "../src/lib/content/schema";
import { buildCTest } from "../src/lib/content/ctest";
import { normalizeSentence, sentenceMatches } from "../src/lib/content/sentence";

const args = process.argv.slice(2);
const flag = args.find((a) => a.startsWith("--"));
const nums = args.filter((a) => /^\d+$/.test(a)).map(Number);
const wc = (s: string) => s.trim().split(/\s+/).length;
const file = (n: number) => `content/tests/test-${String(n).padStart(2, "0")}.json`;

const errors: string[] = [];
const tests = new Map<number, TestContent>();
const target = nums.length ? nums : Array.from({ length: 25 }, (_, i) => i + 1);
for (let n = 1; n <= 25; n++) {
  if (!existsSync(file(n))) { if (target.includes(n)) errors.push(`T${n}: file missing`); continue; }
  try {
    const r = TestContentSchema.safeParse(JSON.parse(readFileSync(file(n), "utf8")));
    if (r.success) { tests.set(n, r.data); if (r.data.number !== n) errors.push(`T${n}: number mismatch`); }
    else if (target.includes(n)) r.error.issues.slice(0, 25).forEach((i) => errors.push(`T${n}: ${i.path.join(".")}: ${i.message}`));
  } catch (e) { if (target.includes(n)) errors.push(`T${n}: ${(e as Error).message}`); }
}

type Stim = { id: string; text: string };
function stimuli(t: TestContent): Stim[] {
  const out: Stim[] = [];
  const add = (id: string, text: string) => out.push({ id: `T${t.number}.${id}`, text });
  for (const k of ["router", "lower", "upper"] as const) {
    t.reading[k].completeWords.forEach((c, i) => add(`R.${k}.cw${i}`, c.text));
    if ("dailyLife" in t.reading[k]) (t.reading[k] as TestContent["reading"]["router"]).dailyLife.forEach((c, i) => add(`R.${k}.dl${i}`, c.text));
    if ("academic" in t.reading[k]) (t.reading[k] as TestContent["reading"]["router"]).academic.forEach((c, i) => add(`R.${k}.ap${i}`, c.text));
    const l = t.listening[k];
    l.respond.forEach((c, i) => add(`L.${k}.r${i}`, c.say));
    l.conversations.forEach((c, i) => add(`L.${k}.c${i}`, c.lines.map((x) => x[1]).join(" ")));
    l.announcements.forEach((c, i) => add(`L.${k}.a${i}`, c.text));
    if ("talks" in l) l.talks.forEach((c, i) => add(`L.${k}.t${i}`, c.text));
  }
  t.writing.build.forEach((b, i) => add(`W.b${i}`, b.answer));
  add("W.email", t.writing.email.situation);
  add("W.disc", t.writing.discussion.professor.text + " " + t.writing.discussion.students.map((s) => s.text).join(" "));
  t.speaking.repeat.sentences.forEach((s, i) => add(`S.r${i}`, s));
  t.speaking.interview.questions.forEach((s, i) => add(`S.i${i}`, s));
  return out;
}

function check(t: TestContent) {
  const e = (m: string) => errors.push(`T${t.number}: ${m}`);
  const range = (id: string, s: string, lo: number, hi: number) => { const n = wc(s); if (n < lo || n > hi) e(`${id}: ${n} words, expected ${lo}-${hi}`); };
  let longest = 0, total = 0;
  const options = (id: string, a: string, w: string[], why: string) => {
    const all = [a, ...w].map((x) => x.toLowerCase().trim());
    if (new Set(all).size !== 4) e(`${id}: duplicate options`);
    if (all.some((x) => /^(all|none|both) of the above|^all of these/.test(x))) e(`${id}: "all/none of the above" not allowed`);
    if (/\b(option|choice|answer) [A-D1-4]\b/.test(why)) e(`${id}: explanation refers to an option letter (options are shuffled)`);
    total++; if (w.every((x) => a.length > x.length * 1.1)) longest++;
  };
  const mcqs = (id: string, qs: Mcq[], stimulus: string) => qs.forEach((q, i) => {
    options(`${id}.q${i}`, q.answer, q.wrong, q.why);
    if (q.skill === "insertion") {
      const opts = [q.answer, ...q.wrong].sort().join("");
      if (opts !== "[A][B][C][D]") e(`${id}.q${i}: insertion options must be [A] [B] [C] [D]`);
      for (const m of ["[A]", "[B]", "[C]", "[D]"]) if (stimulus.split(m).length !== 2) e(`${id}: passage must contain ${m} exactly once`);
    } else if (q.skill === "vocabulary") {
      const m = q.q.match(/["“”']([^"“”]+?)["“”'](?=[\s,.?])/);
      if (m && !stimulus.toLowerCase().includes(m[1].toLowerCase().replace(/[,.]$/, ""))) e(`${id}.q${i}: "${m[1]}" is not in the text`);
    }
  });
  let insertion = 0, organisation = 0;
  for (const k of ["router", "lower", "upper"] as const) {
    const r = t.reading[k] as Partial<TestContent["reading"]["router"]>;
    r.completeWords!.forEach((c, i) => {
      range(`R.${k}.completeWords[${i}]`, c.text, 55, 110);
      const g = buildCTest(c.text).gaps.length;
      if (g !== 10) e(`R.${k}.completeWords[${i}]: only ${g} gaps can be made, need 10 (lengthen the text)`);
    });
    r.dailyLife?.forEach((c, i) => { range(`R.${k}.dailyLife[${i}]`, c.text, 45, 190); mcqs(`R.${k}.dailyLife[${i}]`, c.questions, c.text); });
    r.academic?.forEach((c, i) => {
      range(`R.${k}.academic[${i}]`, c.text, 170, 330);
      if (c.text.split(/\n\n/).length < 2) e(`R.${k}.academic[${i}]: needs 2+ paragraphs separated by \\n\\n`);
      mcqs(`R.${k}.academic[${i}]`, c.questions, c.text);
      insertion += c.questions.filter((q) => q.skill === "insertion").length;
      organisation += c.questions.filter((q) => q.skill === "organisation").length;
      if (/\[A\]/.test(c.text) && !c.questions.some((q) => q.skill === "insertion")) e(`R.${k}.academic[${i}]: markers without an insertion question`);
    });
    const l = t.listening[k] as Partial<TestContent["listening"]["router"]>;
    l.respond!.forEach((c, i) => { range(`L.${k}.respond[${i}]`, c.say, 3, 30); options(`L.${k}.respond[${i}]`, c.answer, c.wrong, c.why); });
    l.conversations!.forEach((c, i) => {
      const id = `L.${k}.conversations[${i}]`;
      const names = c.speakers.map((s) => s.name);
      c.lines.forEach(([n]) => { if (!names.includes(n)) e(`${id}: line speaker "${n}" is not in speakers`); });
      range(id, c.lines.map((x) => x[1]).join(" "), 80, 230);
      mcqs(id, c.questions, c.lines.map((x) => x[1]).join(" "));
    });
    l.announcements!.forEach((c, i) => { range(`L.${k}.announcements[${i}]`, c.text, 55, 150); mcqs(`L.${k}.announcements[${i}]`, c.questions, c.text); });
    l.talks?.forEach((c, i) => { range(`L.${k}.talks[${i}]`, c.text, 160, 310); mcqs(`L.${k}.talks[${i}]`, c.questions, c.text); });
  }
  if (insertion < 1) e("needs at least one sentence-insertion question");
  if (organisation < 1) e("needs at least one organisation question");
  if (longest / total > 0.4) e(`the correct option is clearly the longest in ${longest}/${total} questions (max 40%) - lengthen distractors or trim answers`);
  t.writing.build.forEach((b, i) => {
    if (!sentenceMatches(b.chunks, [b.answer])) e(`W.build[${i}]: chunks in order do not produce the answer`);
    if (!/[.?!]$/.test(b.answer)) e(`W.build[${i}]: answer needs end punctuation`);
    if (new Set(b.chunks.map(normalizeSentence)).size !== b.chunks.length) e(`W.build[${i}]: identical chunks`);
    if (b.extra && b.chunks.some((c) => normalizeSentence(c) === normalizeSentence(b.extra!))) e(`W.build[${i}]: extra chunk equals a real one`);
    if (/^[A-Z]/.test(b.chunks[0]) && !/^(I\b|I')/.test(b.chunks[0])) e(`W.build[${i}]: do not capitalise the first chunk (it gives the order away)`);
    b.alternatives.forEach((a) => {
      const w = (s: string) => normalizeSentence(s).split(" ").sort().join(" ");
      if (w(a) !== w(b.answer)) e(`W.build[${i}]: alternative uses different words`);
    });
  });
  range("W.email.sample", t.writing.email.sample, 90, 200);
  range("W.discussion.sample", t.writing.discussion.sample, 100, 200);
  let prev = 0;
  t.speaking.repeat.sentences.forEach((s, i) => { range(`S.repeat[${i}]`, s, 4, 24); if (wc(s) < prev - 2) e(`S.repeat[${i}]: sentences must grow in length`); prev = wc(s); });
}

for (const n of target) { const t = tests.get(n); if (t) check(t); }

// Cross-test duplicate detection: shared 5-word sequences between any two stimuli.
const all = [...tests.values()].flatMap(stimuli);
const grams = all.map((s) => { const w = normalizeSentence(s.text).replace(/[^a-z0-9' ]/g, "").split(" "); const set = new Set<string>(); for (let i = 0; i + 5 <= w.length; i++) set.add(w.slice(i, i + 5).join(" ")); return set; });
const seen = new Map<string, number>();
const index = new Map<string, number[]>();
all.forEach((s, i) => {
  const key = normalizeSentence(s.text);
  if (seen.has(key)) errors.push(`duplicate text: ${s.id} = ${all[seen.get(key)!].id}`); else seen.set(key, i);
  const overlap = new Map<number, number>();
  for (const g of grams[i]) { const at = index.get(g) ?? []; at.forEach((j) => overlap.set(j, (overlap.get(j) ?? 0) + 1)); at.push(i); index.set(g, at); }
  for (const [j, n] of overlap) if (n >= 3 && n / Math.min(grams[i].size, grams[j].size) > 0.15) errors.push(`near-duplicate: ${s.id} ~ ${all[j].id} (${n} shared 5-word sequences)`);
});

if (flag === "--gaps") for (const n of nums) for (const k of ["router", "lower", "upper"] as const)
  tests.get(n)?.reading[k].completeWords.forEach((c) => console.log(`T${n} ${k}: ` + buildCTest(c.text).tokens.map((x) => (x.t === "text" ? x.v : `${x.shown}{${x.missing}}`)).join("") + "\n"));
if (flag === "--words") {
  const dict = new Set(createRequire(import.meta.url)("an-array-of-english-words") as string[]);
  for (const n of target) {
    const t = tests.get(n); if (!t) continue;
    const words = new Set((JSON.stringify(t).replace(/\\n/g, " ").match(/\b[a-z][a-z]{2,}\b/g) ?? []));
    console.log(`T${n}:`, [...words].filter((w) => !dict.has(w)).join(" "));
  }
}
if (errors.length) { console.log(errors.join("\n")); console.log(`\n${errors.length} problem(s)`); process.exit(1); }
console.log(`OK: ${target.length} test(s) valid; ${all.length} stimuli compared for duplicates.`);
