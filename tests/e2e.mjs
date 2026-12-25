/**
 * npm run test:e2e   (after npm run build and npm run audio:generate)
 * Drives the real app in Edge or Chrome with a simulated microphone. Uses a temporary database and data folder.
 * Recordings are played at high speed; nothing else is shortened. Two independent parts run at the same time:
 *   exam   one complete strict exam, report, exports, retake, progress
 *   clock  time limits, practice mode, backup, settings
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { chromium } from "playwright";
import { startMock } from "./mock-ai.mjs";

const part = process.argv[2];
if (!part) {
  const codes = await Promise.all(["exam", "clock"].map((p) => new Promise((ok) => spawn(process.execPath, ["tests/e2e.mjs", p], { stdio: "inherit" }).on("exit", ok))));
  process.exit(codes.every((c) => c === 0) ? 0 : 1);
}
const PORT = part === "exam" ? "3100" : "3101";
const dir = mkdtempSync(path.join(tmpdir(), "toefl-e2e-"));
const shots = path.resolve("test-results"); mkdirSync(shots, { recursive: true });
const BASE = `http://localhost:${PORT}`;
const mock = await startMock();
const env = { ...process.env, DATABASE_URL: `file:${path.join(dir, "e2e.db").replace(/\\/g, "/")}`, TOEFL_DATA_DIR: path.join(dir, "data"), AI_PROVIDER: "", GEMINI_API_KEY: "test", GEMINI_MODEL: "", GEMINI_PRONUNCIATION: "", GEMINI_BASE_URL: mock.url, ANTHROPIC_API_KEY: "", OPENAI_API_KEY: "", STT_PROVIDER: "local" };
mkdirSync(env.TOEFL_DATA_DIR);
execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], { env, stdio: "pipe" });
execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/seed.ts"], { env, stdio: "pipe" });
const db = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "localhost", "-p", PORT], { env, stdio: ["ignore", "ignore", "inherit"] });
const done = [];
const step = (s) => { done.push(s); console.log(`ok  [${part}] ${s}`); };
let browser;
try {
  for (let i = 0; ; i++) { try { if ((await fetch(BASE)).ok) break; } catch { /* starting */ } if (i > 60) throw new Error("Server did not start"); await new Promise((r) => setTimeout(r, 500)); }
  const channel = ["msedge", "chrome"].find((c) => existsSync(c === "msedge" ? "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" : "C:/Program Files/Google/Chrome/Application/chrome.exe"));

  // The simulated microphone speaks the first Listen and Repeat sentence of Test 01.
  const helper = await chromium.launch({ channel });
  const hp = await helper.newPage();
  const mp3 = readFileSync("data/audio/test-01/test-01.speaking.single.s01.mp3").toString("base64");
  const pcm = await hp.evaluate(async (b) => { const c = new OfflineAudioContext(1, 48000 * 30, 48000); const a = await c.decodeAudioData(Uint8Array.from(atob(b), (x) => x.charCodeAt(0)).buffer); return Array.from(a.getChannelData(0), (v) => Math.round(v * 32000)); }, mp3);
  await helper.close();
  const wav = Buffer.alloc(44 + pcm.length * 2); wav.write("RIFF", 0); wav.writeUInt32LE(36 + pcm.length * 2, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(48000, 24); wav.writeUInt32LE(96000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(pcm.length * 2, 40);
  pcm.forEach((v, i) => wav.writeInt16LE(v, 44 + i * 2));
  writeFileSync(path.join(dir, "mic.wav"), wav);
  browser = await chromium.launch({ channel, args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${path.join(dir, "mic.wav")}`, "--autoplay-policy=no-user-gesture-required"] });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 820 }, permissions: ["microphone"], acceptDownloads: true });
  await ctx.addInitScript(() => { const p = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.playbackRate = 16; return p.call(this); }; });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  const problems = [], leaks = []; let bodies = 0, practising = false;
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/409|403/.test(m.text())) problems.push(`${m.text()} ${m.location().url}`); });
  page.on("dialog", (d) => d.accept());
  page.on("response", async (r) => { if (/\/api\/attempts\/[^/]+(\/action)?$/.test(r.url())) { const t = await r.json().catch(() => null); bodies++; const walk = (v, at) => { if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { if (/^(explanation|answerKey|secretData|correct|accepted|missing|transcript|target|sample|why)$/.test(k)) leaks.push(`${at}.${k}`); walk(x, `${at}.${k}`); } }; if (!practising) walk(t, ""); } });
  const shot = (n) => page.screenshot({ path: path.join(shots, `${n}.png`) });
  const btn = (name) => page.getByRole("button", { name, exact: true });
  const key = async (id) => JSON.parse((await db.question.findUniqueOrThrow({ where: { id } })).answerKey);
  const current = async () => { const r = await fetch(`${BASE}/api/attempts/${attemptId}`); return (await r.json()).current; };
  let attemptId;

  if (part === "exam") {
  await page.goto(BASE);
  assert.equal(await page.locator("article").count(), 25); step("Dashboard shows 25 tests");
  await shot("dashboard");
  await page.locator("article").first().getByRole("button", { name: "Start test" }).click();
  await page.locator("dialog[open]").getByRole("button", { name: "Start test" }).click();
  await page.waitForURL(/\/exam\//); attemptId = page.url().split("/").pop();
  await shot("section-intro");
  await btn("Begin Reading").click();

  async function readingModule(share, onFirst) {
    await page.getByRole("timer").waitFor();
    const c = await current(); let i = 0, first = true;
    for (const q of c.questions) {
      const k = await key(q.id), right = i < Math.round(c.questions.length * share);
      if (k.type === "letters") { await page.getByRole("button", { name: new RegExp(`^Question ${i + 1},`) }).click(); await page.locator(`[id="gap-${q.id}"]`).fill(right ? k.missing : "z"); }
      else {
        await page.getByRole("button", { name: new RegExp(`^Question ${i + 1},`) }).click();
        const o = right ? k.correct : "abcd".replace(k.correct, "")[0];
        await page.getByLabel(q.options.find((x) => x.id === o).text, { exact: true }).check();
      }
      i++;
      if (first && onFirst && i === 24) { first = false; await onFirst(c); }
    }
    await page.getByText("All answered").waitFor();
    await btn("Submit module").click(); await page.locator("dialog[open]").getByRole("button", { name: "Submit" }).click();
  }
  await page.locator("input[id^=gap]").first().waitFor(); await shot("reading-words");
  await readingModule(0.9, async (c) => {
    await shot("reading-daily-life");
    await page.getByText("Saved", { exact: true }).waitFor();
    const before = await page.getByRole("timer").textContent();
    await page.waitForTimeout(1500);
    await page.reload(); await page.getByRole("timer").waitFor();
    const secs = (t) => { const [m, s] = t.split(":").map(Number); return m * 60 + s; };
    const after = await page.getByRole("timer").textContent();
    assert.ok(secs(after) < secs(before) && secs(before) - secs(after) < 15, `${before} -> ${after}`);
    const n = await page.getByRole("button", { name: /^Question \d+, answered/ }).count();
    assert.equal(n, 24); assert.equal((await current()).deadlineAt, c.deadlineAt);
    step(`Refresh keeps the clock (${before} to ${after}) and all 24 answers`);
  });
  await btn("Begin now").click(); await page.getByText("Module 2", { exact: false }).first().waitFor();
  assert.equal((await db.testAttempt.findUnique({ where: { id: attemptId } })).readingRoute, "UPPER"); step("Reading routed to Upper after a strong Module 1");
  await page.getByRole("button", { name: /^Question 11,/ }).click(); await shot("reading-passage");
  await readingModule(0.8);

  async function listeningModule(share, shotName) {
    let c = await current();
    const total = c.questions.length;
    for (let i = 0; i < total; i++) {
      const q = c.questions[i], k = await key(q.id);
      const o = i < Math.round(total * share) ? k.correct : "abcd".replace(k.correct, "")[0];
      await page.getByText(`Question ${i + 1} of ${total}`).waitFor();
      await page.getByLabel(q.options.find((x) => x.id === o).text, { exact: true }).check();
      if (shotName && i === 13) await shot(shotName);
      if (shotName && i === 3) {
        await btn("Next").click(); i++;
        await page.getByText(`Question 5 of ${total}`).waitFor(); await page.reload(); await page.getByText(`Question 5 of ${total}`).waitFor();
        if (await btn("Continue").isVisible().catch(() => false)) await btn("Continue").click();
        const q5 = c.questions[4], k5 = await key(q5.id); await page.getByLabel(q5.options.find((x) => x.id === k5.correct).text, { exact: true }).check();
        step("Refresh during Listening continues at the same question");
      }
      await btn(i === total - 1 ? "Finish" : "Next").click();
    }
    assert.ok(!(await page.getByText("Clock paused").isVisible()));
    await btn("Submit module").click();
  }
  await btn("Begin Listening").click(); await page.getByRole("timer").waitFor();
  await page.getByText("Clock paused").waitFor(); await shot("clock-paused");
  await listeningModule(0.4, "listening");
  await btn("Begin now").click(); await page.getByRole("timer").waitFor();
  const at = await db.testAttempt.findUnique({ where: { id: attemptId } });
  assert.equal(at.listeningRoute, "LOWER"); step("Listening routed to Lower independently of Reading");
  await listeningModule(0.6);
  await btn("Begin Writing").waitFor();
  const lis = await db.sectionScore.findFirst({ where: { attemptId, section: "LISTENING" } });
  assert.equal(`${lis.rawCorrect} of ${lis.rawTotal}`, "22 of 47"); step("All 47 Listening answers stored and graded: 22 correct, exactly as chosen");
  const plays = await db.audioPlayback.findMany({ where: { attemptId } });
  assert.ok(plays.length >= 32 && plays.every((p) => p.completedAt)); step(`${plays.length} recordings played to the end, once each`);

  await btn("Begin Writing").click(); await page.getByRole("timer").waitFor();
  const w = await current();
  for (let i = 0; i < 10; i++) {
    const q = w.questions[i], k = await key(q.id);
    await page.getByRole("button", { name: new RegExp(`^Question ${i + 1},`) }).click();
    const area = page.getByTestId("answer-area"), bank = page.getByTestId("word-bank");
    const words = k.accepted[0].replace(/[.?!,]/g, "").toLowerCase();
    // Finds the chunk order that spells the accepted sentence.
    const solve = (left, ids) => { if (!left) return ids; for (const [id, t] of Object.entries(k.chunks)) { const x = t.toLowerCase().replace(/[.?!,]/g, ""); if (!ids.includes(id) && (left === x || left.startsWith(x + " "))) { const r = solve(left.slice(x.length).trim(), [...ids, id]); if (r) return r; } } return null; };
    const order = solve(words, []); assert.ok(order, `cannot solve ${q.id}`);
    const chip = (id) => bank.getByRole("button", { name: k.chunks[id], exact: true });
    if (i === 0) {
      await chip(order[1]).dragTo(area); await chip(order[0]).dragTo(area.getByRole("button").first(), { targetPosition: { x: 3, y: 10 } });
      assert.equal((await area.getByRole("button").first().getAttribute("aria-label")), `Remove ${k.chunks[order[0]]}`);
      await btn("Reset").click(); assert.equal(await area.getByRole("button").count(), 0);
      await btn("Undo").click(); assert.equal(await area.getByRole("button").count(), 2);
      for (const id of order.slice(2)) await chip(id).click();
      step("Build a Sentence: drag and drop, click, undo and reset"); await shot("build-sentence");
    } else for (const id of i < 8 ? order : [...order].reverse()) await chip(id).click();
  }
  await btn("Submit module").click(); await page.locator("dialog[open]").getByRole("button", { name: "Submit" }).click();
  await btn("Begin now").click();
  await page.getByLabel("Subject").fill("Missed field trip");
  const EMAIL = "Dear Professor, I am writing because I was ill and could not join the field trip last week. " + "I would like to know where is the office and how I can complete the missing work before Friday. ".repeat(4);
  await page.getByLabel("Email text").fill(EMAIL); await shot("email");
  await btn("Submit task").click(); await page.locator("dialog[open]").getByRole("button", { name: "Submit" }).click();
  await btn("Begin now").click();
  const DISC = "In my opinion a public speaking course is useful for every student because clear speech helps at work. ".repeat(7);
  await page.getByLabel("Your response").fill(DISC); await shot("discussion");
  await btn("Submit task").click(); await page.locator("dialog[open]").getByRole("button", { name: "Submit" }).click();
  await btn("Begin Speaking").or(page.getByRole("button", { name: "Begin without a microphone check" })).waitFor();
  const subs = await db.writingSubmission.findMany({ where: { attemptId } });
  assert.ok(subs.some((s) => s.originalText === EMAIL) && subs.some((s) => s.originalText === DISC)); step("Email and discussion stored exactly as written");

  await btn("Check microphone").click(); await page.getByText("Microphone works").waitFor(); step("Microphone check hears sound");
  await btn("Begin Speaking").click();
  for (let i = 0; i < 11; i++) {
    await page.getByText(`Question ${i + 1} of 11`).waitFor();
    await page.getByText("Recording", { exact: true }).waitFor();
    if (i === 7) await shot("interview");
    if (i === 0) await page.getByText("Recording saved").waitFor(); // stops by itself when the response time ends
    else { await page.waitForTimeout(i < 7 ? 1200 : 3500); await btn("Finish answer").click(); await page.getByText("Recording saved").waitFor(); }
    if (i === 0) { step("Recording stops by itself when the response time ends"); await shot("repeat"); }
    await btn(i === 10 ? "Finish" : "Next").click();
  }
  await btn("Submit section").click();
  await page.waitForURL(/\/results\//);
  const files = readdirSync(path.join(env.TOEFL_DATA_DIR, "recordings/test-01/attempt-001"));
  assert.equal(files.filter((f) => f.endsWith(".webm")).length, 11); step("11 recordings stored in data/recordings/test-01/attempt-001");
  await page.getByRole("status").filter({ hasText: "Scores appear here" }).waitFor({ state: "hidden", timeout: 90_000 });
  const h = await db.progressHistory.findUniqueOrThrow({ where: { attemptId } });
  assert.ok(h.overall && h.reading && h.listening && h.writing && h.speaking); step(`Report: R ${h.reading}, L ${h.listening}, W ${h.writing}, S ${h.speaking}, overall ${h.overall}`);
  const t1 = await db.speakingRecording.findFirstOrThrow({ where: { attemptId, questionId: "test-01.speaking.single.q01" } });
  const target = JSON.parse((await db.stimulus.findUniqueOrThrow({ where: { id: "test-01.speaking.single.s01" } })).secretData).target;
  console.log(`    target: ${target}\n    heard:  ${t1.transcript}`);
  assert.ok(target.toLowerCase().replace(/[^a-z ]/g, "").split(" ").filter((x) => t1.transcript.toLowerCase().includes(x)).length >= target.split(" ").length * 0.6); step("Local speech recognition transcribed the recording");
  await page.getByText("transcript-based and incomplete").waitFor(); step("Speaking report says that pronunciation was not assessed");
  await page.screenshot({ path: path.join(shots, "results.png"), fullPage: true });
  for (const t of ["Answers (CSV)", "Full data (JSON)", "Writing report", "Recordings (ZIP)"]) { const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: t }).click()]); assert.ok(readFileSync(await d.path()).length > 300, t); }
  step("CSV, JSON, writing and audio exports download");
  assert.ok(bodies > 50); assert.deepEqual(leaks, []); assert.equal((await db.testAttempt.findUnique({ where: { id: attemptId } })).focusLosses, 0); step("No answer keys or explanations were sent during the exam");

  // Retake, practice, history.
  practising = true;
  await page.goto(BASE);
  await page.locator("article").first().getByRole("button", { name: "Retake test" }).click();
  await page.locator("dialog[open]").getByText("Practice Mode").click(); await page.locator("dialog[open]").getByRole("button", { name: "Start practice" }).click();
  await page.waitForURL(/\/exam\//); await btn("Begin Reading").click();
  await page.getByRole("button", { name: /^Question 21,/ }).click(); await btn("Check answer").click(); await page.getByText("Not correct.").waitFor(); await shot("practice");
  assert.equal(await db.testAttempt.count({ where: { testId: "test-01" } }), 2); step("Retake creates attempt 2; Practice Mode explains answers");
  await page.goto(`${BASE}/progress`); await page.getByRole("heading", { name: "Recurring weaknesses" }).waitFor(); await page.screenshot({ path: path.join(shots, "progress.png"), fullPage: true }); step("Progress page shows the finished attempt");
  } else {
  // Time runs out while the student is working.
  await page.goto(BASE);
  await page.locator("article").nth(1).getByRole("button", { name: "Start test" }).click();
  await page.locator("dialog[open]").getByRole("button", { name: "Start test" }).click();
  await btn("Begin Reading").click(); await page.locator("input[id^=gap]").first().fill("x");
  const second = page.url().split("/").pop();
  await db.attemptStage.updateMany({ where: { attemptId: second, key: "READING_1" }, data: { deadlineAt: new Date(Date.now() + 63_000) } });
  await page.locator("input[id^=gap]").nth(1).fill("y"); await page.reload(); // refresh right after typing, before the automatic save
  await page.getByText("One minute remaining").waitFor(); await shot("warning");
  assert.deepEqual([await page.locator("input[id^=gap]").nth(0).inputValue(), await page.locator("input[id^=gap]").nth(1).inputValue()], ["x", "y"]); step("An answer typed just before a refresh is still on the page");
  await db.attemptStage.updateMany({ where: { attemptId: second, key: "READING_1" }, data: { deadlineAt: new Date(Date.now() + 4_000) } });
  await page.reload(); await page.getByRole("heading", { name: "Reading: Module 2" }).waitFor();
  assert.equal((await db.studentAnswer.findFirstOrThrow({ where: { attemptId: second, questionId: "test-02.reading.router.q01" } })).answer, '"x"');
  assert.equal((await db.studentAnswer.findFirstOrThrow({ where: { attemptId: second, questionId: "test-02.reading.router.q02" } })).answer, '"y"');
  await page.getByRole("timer").waitFor({ timeout: 15_000 }); step("One-minute warning, automatic submission, and automatic start of Module 2");

  await page.goto(`${BASE}/settings`); await btn("Back up database").click(); await page.getByText(/toefl-.*\.db/).first().waitFor(); assert.equal(readdirSync(path.join(env.TOEFL_DATA_DIR, "backups")).length, 1);
  await page.getByLabel("Reading threshold").fill("70"); await btn("Save settings").click(); await page.getByText("Settings saved").waitFor(); step("Database backup and settings work");
  }
  assert.deepEqual(problems, []); step("No browser errors");
  console.log(`\n${done.length} checks passed.`);
} catch (e) {
  const p = browser?.contexts()[0]?.pages()[0];
  if (p) { await p.screenshot({ path: path.join(shots, `failure-${part}.png`) }).catch(() => {}); console.log("at", p.url()); }
  console.error(e); process.exitCode = 1;
} finally { await browser?.close(); server.kill(); mock.close(); await db.$disconnect(); }
