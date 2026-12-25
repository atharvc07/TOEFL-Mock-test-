/**
 * Exam state machine. The server owns the clock, the route and the answer keys;
 * the browser only displays what getExamState returns.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Prisma } from "@prisma/client";
import { findBrokenAudio, readManifest } from "../audio/manifest";
import { durationSec, getConfig, type AppConfig } from "../config";
import type { AnswerKey } from "../content/import";
import { db } from "../db";
import { AppError } from "../errors";
import { pad, WRITING_DIR } from "../paths";
import { adaptiveSectionBand, accuracy, chooseRoute, weightedAccuracy, type ScoredItem } from "../scoring";
import { SECTIONS, type AnswerValue, type ExamState, type Mode, type PublicStimulus, type Route, type Section, type StageKey, type StageClock } from "../types";
import { gradeObjective } from "./grading";
import { isAdaptive, stageDef, STAGES, timingKey } from "./stages";

/** Allows a save that left the browser just before the deadline to arrive. */
export const GRACE_MS = 4000;

type Attempt = Prisma.TestAttemptGetPayload<{ include: { stages: true; test: true } }>;
type Stage = Attempt["stages"][number];
const load = async (id: string): Promise<Attempt> => {
  const a = await db.testAttempt.findUnique({ where: { id }, include: { stages: { orderBy: { position: "asc" } }, test: true } });
  if (!a) throw new AppError("This attempt does not exist.", 404, "NOT_FOUND");
  return a;
};
const configOf = (a: { config: string }) => JSON.parse(a.config) as AppConfig;
export const wordCount = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

// ---------- Starting ----------

export async function checkTestReady(testId: string, sections: Section[] = SECTIONS) {
  const stimuli = await db.stimulus.findMany({
    where: { module: { testId, section: { in: sections } }, ttsHash: { not: null } }, select: { id: true, ttsHash: true },
  });
  return findBrokenAudio(stimuli);
}

export async function startAttempt(input: { testId: string; mode: Mode; sections?: Section[]; route?: Route | null }) {
  const test = await db.mockTest.findUnique({ where: { id: input.testId } });
  if (!test) throw new AppError("This test does not exist.", 404, "NOT_FOUND");
  const sections = input.mode === "STRICT" || !input.sections?.length ? SECTIONS : SECTIONS.filter((s) => input.sections!.includes(s));
  if (input.mode === "STRICT") {
    const open = await db.testAttempt.findFirst({ where: { testId: test.id, mode: "STRICT", status: "IN_PROGRESS" } });
    if (open) return { id: open.id, resumed: true };
  }
  const broken = await checkTestReady(test.id, sections);
  if (broken.length)
    throw new AppError(`${broken.length} audio recordings of this test are missing or damaged, so it cannot start. Run "npm run audio:generate -- ${test.number}" and try again.`, 409, "AUDIO_MISSING");
  const config = await getConfig();
  const last = await db.testAttempt.aggregate({ where: { testId: test.id }, _max: { number: true } });
  const attempt = await db.testAttempt.create({
    data: {
      testId: test.id, number: (last._max.number ?? 0) + 1, mode: input.mode, sections: JSON.stringify(sections),
      config: JSON.stringify(config), routeOverride: input.mode === "PRACTICE" ? input.route ?? null : null,
      stages: {
        create: STAGES.filter((s) => sections.includes(s.section)).map((s, i) => ({
          key: s.key, position: i, section: s.section, durationSec: durationSec(config, test.number, timingKey(s.key, null)),
          moduleId: isAdaptive(s.key) ? null : `${test.id}.${s.section.toLowerCase()}.${s.section === "READING" || s.section === "LISTENING" ? "router" : "single"}`,
        })),
      },
    },
  });
  return { id: attempt.id, resumed: false };
}

// ---------- State ----------

/**
 * The Listening clock stands still while a recording plays: starting a recording moves the deadline back by its remaining length.
 * AudioPlayback.startedAt is kept so that startedAt + length is the moment when the recording ends, also after an interruption.
 */
const playEnd = (p: { stimulusId: string; startedAt: Date }) => p.startedAt.getTime() + (readManifest()[p.stimulusId]?.durationMs ?? 0);
/** A recording may finish a little later than calculated. Longer delays, such as a closed page, count as exam time. */
const MAX_AUDIO_LAG_MS = 10_000;
async function stageClock(stageId: string): Promise<StageClock> {
  const s = await db.attemptStage.findUniqueOrThrow({ where: { id: stageId } });
  let until = 0;
  if (s.section === "LISTENING" && s.moduleId && s.deadlineAt) {
    const open = await db.audioPlayback.findMany({ where: { attemptId: s.attemptId, completedAt: null, stimulusId: { startsWith: s.moduleId + "." } } });
    until = Math.max(0, ...open.map(playEnd));
  }
  return { deadlineAt: s.deadlineAt?.toISOString() ?? null, pausedUntil: until > Date.now() ? new Date(until).toISOString() : null, serverNow: new Date().toISOString() };
}

async function questionsOf(stage: Stage) {
  if (!stage.moduleId) return [];
  const { tasks } = stageDef(stage.key);
  return db.question.findMany({ where: { moduleId: stage.moduleId, ...(tasks ? { taskType: { in: tasks } } : {}) }, orderBy: { position: "asc" } });
}
const currentStage = (a: Attempt) => a.stages.find((s) => !s.submittedAt) ?? null;

/** Closes any stage whose deadline has passed, even when the browser was closed at the time. */
async function settle(id: string): Promise<Attempt> {
  for (let i = 0; i <= STAGES.length; i++) {
    const a = await load(id);
    const s = currentStage(a);
    if (a.status !== "IN_PROGRESS" || !s?.deadlineAt || Date.now() < s.deadlineAt.getTime() + GRACE_MS) return a;
    await finishStage(a, s, true);
  }
  return load(id);
}

export async function getExamState(id: string): Promise<ExamState> {
  const a = await settle(id);
  const cfg = configOf(a);
  const s = a.status === "IN_PROGRESS" ? currentStage(a) : null;
  let current: ExamState["current"] = null;
  if (s) {
    const def = stageDef(s.key);
    const questions = await questionsOf(s);
    const active = !!s.startedAt;
    current = {
      key: s.key as StageKey, section: def.section, label: def.label, moduleLabel: def.moduleLabel, status: active ? "ACTIVE" : "READY",
      startsSection: a.stages.filter((x) => x.section === s.section)[0].key === s.key,
      durationSec: s.durationSec, itemCount: questions.length, cursor: s.cursor,
      ...(await stageClock(s.id)), startedAt: s.startedAt?.toISOString() ?? null,
      stimuli: [], questions: [], answers: {}, playbacks: {},
    };
    if (active) {
      const ids = [...new Set(questions.map((q) => q.stimulusId))];
      const stimuli = await db.stimulus.findMany({ where: { id: { in: ids } }, orderBy: { position: "asc" } });
      let repeat = 0;
      current.stimuli = stimuli.map((x) => ({
        id: x.id, taskType: x.taskType, hasAudio: !!x.ttsHash, ...JSON.parse(x.publicData),
        ...(x.taskType === "REPEAT" ? { responseSec: cfg.repeatSeconds[repeat++] } : x.taskType === "INTERVIEW" ? { responseSec: cfg.interviewSeconds } : {}),
      }) as PublicStimulus);
      current.questions = questions.map((q) => ({ id: q.id, stimulusId: q.stimulusId, taskType: q.taskType, ...JSON.parse(q.publicData) }));
      const answers = await db.studentAnswer.findMany({ where: { attemptId: id, questionId: { in: questions.map((q) => q.id) } } });
      current.answers = Object.fromEntries(answers.map((x) => [x.questionId, JSON.parse(x.answer)]));
      const plays = await db.audioPlayback.findMany({ where: { attemptId: id, stimulusId: { in: ids } } });
      current.playbacks = Object.fromEntries(plays.map((p) => [p.stimulusId, { positionMs: p.positionMs, completed: !!p.completedAt }]));
    }
  }
  return {
    attempt: {
      id: a.id, testId: a.testId, testNumber: a.test.number, title: a.test.title, number: a.number, mode: a.mode as Mode, status: a.status,
      sections: JSON.parse(a.sections),
    },
    steps: a.stages.map((x) => ({ key: x.key as StageKey, section: x.section as Section, label: `${stageDef(x.key).label}: ${stageDef(x.key).moduleLabel}`, done: !!x.submittedAt })),
    current,
  };
}

async function activeStage(id: string, key: string) {
  const a = await settle(id);
  const s = currentStage(a);
  if (a.status !== "IN_PROGRESS" || !s || s.key !== key) throw new AppError("This part of the test is already submitted.", 409, "STAGE_CLOSED");
  if (!s.startedAt) throw new AppError("This part has not started.", 409, "NOT_STARTED");
  return { a, s };
}

/**
 * ETS publishes the time of a whole Listening module, recordings included. The clock stops during recordings,
 * so it starts with what is left for answering: module time minus the length of its recordings.
 */
const MIN_ANSWER_SEC = 8;
async function clockSeconds(s: Stage): Promise<number> {
  if (s.section !== "LISTENING" || !s.moduleId) return s.durationSec;
  const [stimuli, questions] = await Promise.all([db.stimulus.findMany({ where: { moduleId: s.moduleId }, select: { id: true } }), db.question.count({ where: { moduleId: s.moduleId } })]);
  const audioSec = stimuli.reduce((sum, x) => sum + (readManifest()[x.id]?.durationMs ?? 0), 0) / 1000;
  return Math.max(Math.round(s.durationSec - audioSec), questions * MIN_ANSWER_SEC);
}

export async function beginStage(id: string, key: string) {
  const a = await settle(id);
  const s = currentStage(a);
  if (!s || s.key !== key) throw new AppError("This part is not available.", 409, "STAGE_CLOSED");
  const seconds = a.mode === "STRICT" ? await clockSeconds(s) : s.durationSec;
  const now = new Date();
  // startedAt: null in the filter means a second click or tab can never restart the clock.
  await db.attemptStage.updateMany({
    where: { id: s.id, startedAt: null },
    data: { startedAt: now, durationSec: seconds, deadlineAt: a.mode === "STRICT" ? new Date(now.getTime() + seconds * 1000) : null },
  });
  return getExamState(id);
}

// ---------- Answers ----------

export interface AnswerInput { questionId: string; /** Left out when only viewing time is reported; the stored answer then stays as it is. */ answer?: AnswerValue; timeSpentMs?: number }

function validAnswer(taskType: string, v: AnswerValue): AnswerValue {
  if (v === null) return null;
  if (taskType === "BUILD_SENTENCE") { if (Array.isArray(v) && v.length <= 12 && v.every((x) => typeof x === "string")) return v; }
  else if (taskType === "EMAIL" || taskType === "DISCUSSION") {
    if (typeof v === "object" && "text" in v) return { ...(taskType === "EMAIL" ? { subject: String(v.subject ?? "").slice(0, 300) } : {}), text: String(v.text).slice(0, 20_000) };
  } else if (typeof v === "string" && v.length <= 60) return v;
  throw new AppError("The answer has the wrong format.");
}

/**
 * Saves every acceptable answer first and reports a refused one afterwards, so one bad item never costs the others.
 * With `lenient`, used when a module is submitted, refused items are dropped silently.
 */
async function store(a: Attempt, s: Stage, inputs: AnswerInput[], lenient = false) {
  if (!inputs.length) return;
  let refused: AppError | null = null;
  const questions = await questionsOf(s);
  const linear = a.mode === "STRICT" && stageDef(s.key).linear;
  for (const x of inputs) {
    const i = questions.findIndex((q) => q.id === x.questionId);
    if (i < 0) { refused = new AppError("This question is not part of the current module.", 403, "WRONG_MODULE"); continue; }
    if (linear && i < s.cursor) {
      if (x.answer === undefined) continue;
      const old = await db.studentAnswer.findUnique({ where: { attemptId_questionId: { attemptId: a.id, questionId: x.questionId } } });
      if ((old?.answer ?? "null") !== JSON.stringify(x.answer)) refused = new AppError("You cannot change an earlier answer in this section.", 403, "NO_BACKTRACK");
      continue;
    }
    const q = questions[i];
    if (q.taskType === "REPEAT" || q.taskType === "INTERVIEW") throw new AppError("Speaking answers are saved as recordings.");
    const answer = x.answer === undefined ? undefined : JSON.stringify(validAnswer(q.taskType, x.answer));
    const spent = Math.min(Math.max(0, Math.round(x.timeSpentMs ?? 0)), 3_600_000);
    await db.studentAnswer.upsert({
      where: { attemptId_questionId: { attemptId: a.id, questionId: q.id } },
      create: { attemptId: a.id, testId: a.testId, section: s.section, moduleId: q.moduleId, questionId: q.id, answer: answer ?? "null", timeSpentMs: spent },
      update: { answer, timeSpentMs: { increment: spent }, submittedAt: new Date() },
    });
  }
  if (refused && !lenient) throw refused;
}
export async function saveAnswers(id: string, key: string, inputs: AnswerInput[]) {
  const { a, s } = await activeStage(id, key);
  await store(a, s, inputs);
  return { saved: inputs.length };
}
export async function moveCursor(id: string, key: string, cursor: number) {
  const { a, s } = await activeStage(id, key);
  const n = (await questionsOf(s)).length;
  const next = Math.min(Math.max(0, Math.floor(cursor)), n);
  await db.attemptStage.updateMany({
    where: { id: s.id, ...(a.mode === "STRICT" && stageDef(s.key).linear ? { cursor: { lt: next } } : {}) }, data: { cursor: next },
  });
  return { cursor: next };
}

// ---------- Audio playback ----------

export async function playback(id: string, key: string, stimulusId: string, action: "start" | "progress" | "complete", positionMs = 0) {
  const { a, s } = await activeStage(id, key);
  const st = await db.stimulus.findUnique({ where: { id: stimulusId } });
  if (!st?.ttsHash || st.moduleId !== s.moduleId) throw new AppError("This recording is not part of the current module.", 403, "WRONG_MODULE");
  const where = { attemptId_stimulusId: { attemptId: id, stimulusId } };
  const row = await db.audioPlayback.findUnique({ where });
  if (action === "start") {
    if (a.mode === "STRICT") {
      if (row?.completedAt) throw new AppError("This recording can be played only once.", 403, "NO_REPLAY");
      const questions = await questionsOf(s);
      const lastIndex = questions.map((q) => q.stimulusId).lastIndexOf(stimulusId);
      if (lastIndex < s.cursor) throw new AppError("This recording belongs to an earlier question.", 403, "NO_BACKTRACK");
    }
    // An interrupted recording continues where it stopped instead of restarting.
    const from = a.mode === "STRICT" ? row?.positionMs ?? 0 : 0, now = Date.now(), startedAt = new Date(now - from);
    const pause = playEnd({ stimulusId, startedAt }) - Math.max(now, row ? playEnd(row) : 0);
    await db.$transaction([
      db.audioPlayback.upsert({ where, create: { attemptId: id, stimulusId, startedAt }, update: { plays: { increment: 1 }, startedAt, ...(a.mode === "PRACTICE" ? { positionMs: 0 } : {}) } }),
      ...shiftDeadline(s, pause),
    ]);
    return { positionMs: from, ...(await stageClock(s.id)) };
  }
  if (!row) throw new AppError("Playback has not started.", 409);
  if (action === "progress") await db.audioPlayback.updateMany({ where: { id: row.id, positionMs: { lt: Math.round(positionMs) } }, data: { positionMs: Math.round(positionMs) } });
  else if (!row.completedAt) await db.$transaction([
    db.audioPlayback.update({ where, data: { completedAt: new Date() } }),
    ...shiftDeadline(s, Math.min(Date.now() - playEnd(row), MAX_AUDIO_LAG_MS)), // corrects the calculated end to the real one
  ]);
  return { ok: true, ...(await stageClock(s.id)) };
}
function shiftDeadline(s: Stage, ms: number) {
  return s.section === "LISTENING" && s.deadlineAt && ms ? [db.attemptStage.update({ where: { id: s.id }, data: { deadlineAt: new Date(s.deadlineAt.getTime() + ms) } })] : [];
}
/** The audio file itself is only served for the module being taken, or during review. */
export async function canStreamAudio(id: string, stimulusId: string) {
  const a = await load(id);
  if (a.status === "COMPLETED") return a.stages.some((s) => s.moduleId && stimulusId.startsWith(s.moduleId + "."));
  const s = currentStage(a);
  if (!s?.startedAt || !s.moduleId || !stimulusId.startsWith(s.moduleId + ".")) return false;
  if (a.mode === "PRACTICE") return true;
  const p = await db.audioPlayback.findUnique({ where: { attemptId_stimulusId: { attemptId: id, stimulusId } } });
  return !p?.completedAt;
}

// ---------- Submitting ----------

export async function submitStage(id: string, key: string, inputs: AnswerInput[], auto: boolean) {
  const a = await load(id);
  const s = currentStage(a);
  // Submitting twice (double click, or timer and button together) is harmless.
  if (a.status !== "IN_PROGRESS" || !s || s.key !== key) return getExamState(id);
  if (!s.startedAt) throw new AppError("This part has not started.", 409, "NOT_STARTED");
  if (!s.deadlineAt || Date.now() < s.deadlineAt.getTime() + GRACE_MS) await store(a, s, inputs, true);
  await finishStage(a, s, auto);
  return getExamState(id);
}

async function scoredItems(tx: Prisma.TransactionClient, attemptId: string, moduleIds: string[]): Promise<ScoredItem[]> {
  const rows = await tx.studentAnswer.findMany({ where: { attemptId, moduleId: { in: moduleIds } }, include: { question: { select: { difficulty: true } } } });
  return rows.map((r) => ({ difficulty: r.question.difficulty, score: r.score ?? 0 }));
}

async function finishStage(a: Attempt, s: Stage, auto: boolean) {
  const cfg = configOf(a);
  const questions = await questionsOf(s);
  const completed = await db.$transaction(async (tx) => {
    const claim = await tx.attemptStage.updateMany({ where: { id: s.id, submittedAt: null }, data: { submittedAt: new Date(), autoSubmitted: auto } });
    if (!claim.count) return false;
    const saved = new Map((await tx.studentAnswer.findMany({ where: { attemptId: a.id, questionId: { in: questions.map((q) => q.id) } } })).map((x) => [x.questionId, x]));
    for (const q of questions) {
      const row = saved.get(q.id);
      const answer = row ? JSON.parse(row.answer) : null;
      const g = gradeObjective(JSON.parse(q.answerKey) as AnswerKey, answer);
      const data = g ? { isCorrect: g.score === 1, score: g.score, correctAnswer: g.correct, evaluation: g.score === 1 ? "Correct" : answer === null ? "Not answered" : "Incorrect" } : {};
      await tx.studentAnswer.upsert({
        where: { attemptId_questionId: { attemptId: a.id, questionId: q.id } }, update: data,
        create: { attemptId: a.id, testId: a.testId, section: s.section, moduleId: q.moduleId, questionId: q.id, answer: "null", ...data, ...(g ? {} : { evaluation: "Not answered" }) },
      });
      if (q.taskType === "EMAIL" || q.taskType === "DISCUSSION") {
        const v = (answer ?? { text: "" }) as { subject?: string; text: string };
        await tx.writingSubmission.create({ data: { attemptId: a.id, testId: a.testId, questionId: q.id, taskType: q.taskType, subject: v.subject ?? "", originalText: v.text, wordCount: wordCount(v.text) } });
      }
    }
    if (s.key === "READING_1" || s.key === "LISTENING_1") {
      const section = s.section as "READING" | "LISTENING";
      const r = (a.routeOverride as Route | null) ?? chooseRoute(await scoredItems(tx, a.id, [s.moduleId!]), section, cfg);
      const key = `${section}_2` as StageKey;
      await tx.testAttempt.update({ where: { id: a.id }, data: section === "READING" ? { readingRoute: r } : { listeningRoute: r } });
      await tx.attemptStage.update({
        where: { attemptId_key: { attemptId: a.id, key } },
        data: { moduleId: `${a.testId}.${section.toLowerCase()}.${r.toLowerCase()}`, durationSec: durationSec(cfg, a.test.number, timingKey(key, r)) },
      });
    }
    if (s.key === "READING_2" || s.key === "LISTENING_2") {
      const r = (s.moduleId!.endsWith(".upper") ? "UPPER" : "LOWER") as Route;
      const m1 = await scoredItems(tx, a.id, [`${a.testId}.${s.section.toLowerCase()}.router`]);
      const m2 = await scoredItems(tx, a.id, [s.moduleId!]);
      const all = [...m1, ...m2];
      const { adjusted, band } = adaptiveSectionBand(all, r, cfg);
      const data = {
        rawCorrect: all.reduce((n, i) => n + i.score, 0), rawTotal: all.length, accuracy: accuracy(all), adjusted, band, status: "FINAL",
        detail: JSON.stringify({
          route: r, forced: !!a.routeOverride, threshold: s.section === "READING" ? cfg.routing.readingThreshold : cfg.routing.listeningThreshold,
          module1: { correct: m1.reduce((n, i) => n + i.score, 0), total: m1.length, accuracy: accuracy(m1), adjusted: weightedAccuracy(m1, cfg) },
          module2: { correct: m2.reduce((n, i) => n + i.score, 0), total: m2.length, accuracy: accuracy(m2), adjusted: weightedAccuracy(m2, cfg) },
        }),
      };
      await tx.sectionScore.upsert({ where: { attemptId_section: { attemptId: a.id, section: s.section } }, create: { attemptId: a.id, section: s.section, ...data }, update: data });
    }
    if (await tx.attemptStage.count({ where: { attemptId: a.id, submittedAt: null } })) return false;
    await tx.testAttempt.update({ where: { id: a.id }, data: { status: "COMPLETED", completedAt: new Date() } });
    return true;
  }, { timeout: 20_000 });

  if (s.section === "WRITING" && s.key !== "WRITING_1") {
    // A plain-text copy of the untouched original, kept apart from the database.
    const w = await db.writingSubmission.findFirst({ where: { attemptId: a.id, questionId: questions[0].id } });
    if (w) {
      const dir = path.join(WRITING_DIR, a.testId, `attempt-${pad(a.number, 3)}`);
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(dir, `${w.taskType.toLowerCase()}.txt`), (w.taskType === "EMAIL" ? `Subject: ${w.subject}\n\n` : "") + w.originalText);
    }
  }
  if (completed) {
    const { startEvaluation } = await import("../evaluate");
    startEvaluation(a.id);
  }
}

export async function abandonAttempt(id: string) {
  await db.testAttempt.updateMany({ where: { id, status: "IN_PROGRESS" }, data: { status: "ABANDONED" } });
  return { ok: true };
}

/** Practice Mode only: reveals the answer, explanation and transcript of one question. */
export async function checkAnswer(id: string, key: string, questionId: string) {
  const { a, s } = await activeStage(id, key);
  if (a.mode !== "PRACTICE") throw new AppError("Answers are hidden in Strict Exam Mode.", 403, "STRICT");
  const q = (await questionsOf(s)).find((x) => x.id === questionId);
  if (!q) throw new AppError("This question is not part of the current module.", 403, "WRONG_MODULE");
  const st = await db.stimulus.findUniqueOrThrow({ where: { id: q.stimulusId } });
  const row = await db.studentAnswer.findUnique({ where: { attemptId_questionId: { attemptId: id, questionId } } });
  const g = gradeObjective(JSON.parse(q.answerKey), row ? JSON.parse(row.answer) : null);
  const secret = JSON.parse(st.secretData);
  return { correct: g ? g.score === 1 : null, answer: g?.correct ?? null, explanation: q.explanation, transcript: st.ttsHash ? secret.transcript : null, sample: secret.sample ?? null };
}
