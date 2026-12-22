/** Evaluates a finished attempt in the background. Safe to run again: only missing evaluations are requested. */
import { readFileSync } from "node:fs";
import path from "node:path";
import type { AppConfig } from "./config";
import { AiError, aiStatus, evaluateJson, evaluatePronunciation } from "./ai/provider";
import { interviewPrompt, INTERVIEW_SYSTEM, pronunciationPrompt, writingPrompt, WRITING_SYSTEM } from "./ai/prompts";
import { INTERVIEW_CRITERIA, InterviewEvalSchema, PronunciationSchema, WRITING_CRITERIA, WritingEvalSchema, type PronunciationEval } from "./ai/schemas";
import { db } from "./db";
import { RECORDINGS_DIR } from "./paths";
import { bandFrom, overallBand, roundHalf, weightedBand } from "./scoring";
import { align } from "./speech/align";
import { analyse, type Acoustics } from "./speech/acoustics";
import { sttStatus, transcribe } from "./speech/stt";
import { readWav } from "./speech/wav";
import type { Section } from "./types";

interface Job { running: boolean; step: string; errors: string[] }
const g = globalThis as unknown as { evalJobs?: Map<string, Job> };
const jobs = (g.evalJobs ??= new Map());

export const evaluationStatus = (id: string): Job => jobs.get(id) ?? { running: false, step: "", errors: [] };

export function startEvaluation(id: string) {
  if (jobs.get(id)?.running) return;
  const job: Job = { running: true, step: "Starting", errors: [] };
  jobs.set(id, job);
  void run(id, job).catch((e) => { console.error(e); job.errors.push("Evaluation stopped unexpectedly. See the terminal for details."); })
    .finally(() => { job.running = false; job.step = ""; });
}

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const round2 = (n: number) => Math.round(n * 100) / 100;

async function run(id: string, job: Job) {
  const a = await db.testAttempt.findUniqueOrThrow({ where: { id } });
  if (a.status !== "COMPLETED") return;
  const sections = JSON.parse(a.sections) as Section[];
  const attempt = async (step: string, fn: () => Promise<void>) => {
    job.step = step;
    try { await fn(); } catch (e) {
      if (!(e instanceof AiError)) console.error(`[evaluation] ${step}:`, e);
      job.errors.push(`${step}: ${(e as Error).message}`);
    }
  };
  if (sections.includes("WRITING")) await attempt("Evaluating writing", () => evaluateWriting(id));
  if (sections.includes("SPEAKING")) {
    await attempt("Transcribing recordings", () => transcribeAll(id));
    await attempt("Comparing repeated sentences", () => evaluateRepeat(id));
    // The interview score comes first, so that a used-up daily limit costs only the pronunciation part.
    await attempt("Evaluating interview", () => evaluateInterview(id));
    await attempt("Listening for pronunciation", () => evaluateAudio(id));
  }
  job.step = "Calculating scores";
  await recalculate(id);
}

const already = async (attemptId: string, questionId: string) => !!(await db.evaluationResult.findFirst({ where: { attemptId, questionId } }));

/** Band = mean of the criteria, limited when the task was largely not done. Shown to the student in the report. */
export function writingBand(criteria: Record<(typeof WRITING_CRITERIA)[number], number>, words: number, task: string): { band: number; limits: string[] } {
  let band = roundHalf(mean(WRITING_CRITERIA.map((k) => criteria[k])));
  const limits: string[] = [];
  const cap = (max: number, why: string) => { if (band > max) { band = max; limits.push(why); } };
  if (criteria.taskCompletion <= 2) cap(2.5, "Limited to 2.5 because the task was not completed.");
  const min = task === "DISCUSSION" ? 100 : 60;
  if (words < min / 2) cap(3, `Limited to 3.0 because the answer has fewer than ${min / 2} words.`);
  else if (words < min * 0.8) cap(4.5, `Limited to 4.5 because the answer is much shorter than ${min} words.`);
  return { band, limits };
}

async function evaluateWriting(id: string) {
  const subs = await db.writingSubmission.findMany({ where: { attemptId: id } });
  await Promise.all(subs.map(async (w) => {
    if (await already(id, w.questionId)) return;
    const q = await db.question.findUniqueOrThrow({ where: { id: w.questionId }, include: { stimulus: true } });
    const p = JSON.parse(q.stimulus.publicData);
    if (w.wordCount < 5) {
      await db.evaluationResult.create({ data: {
        attemptId: id, section: "WRITING", questionId: w.questionId, provider: "rule", model: "", basis: "TEXT", band: 1,
        result: JSON.stringify({ empty: true, feedback: "No answer was written, so this task scores 1.0.", strengths: [], weaknesses: ["The task was left blank."], suggestions: ["Always write something: even a short, relevant answer scores higher than a blank page."], grammarIssues: [], requirementsMet: [], limits: [] }),
      } });
      return;
    }
    if (!aiStatus().ready) return;
    const email = w.taskType === "EMAIL";
    const { value, provider, model } = await evaluateJson(WritingEvalSchema, WRITING_SYSTEM, writingPrompt({
      task: email ? "EMAIL" : "DISCUSSION",
      prompt: email ? `To: ${p.to}\n${p.situation}` : `Course: ${p.course}\n${p.professor.name} (professor): ${p.professor.text}\n${p.students.map((s: { name: string; text: string }) => `${s.name}: ${s.text}`).join("\n")}`,
      requirements: email ? p.requirements : ["Express an opinion on the professor's question", "Support the opinion with reasons or examples", "Contribute a point the two students did not make"],
      subject: email ? w.subject : undefined, text: w.originalText, words: w.wordCount,
    }));
    const { band, limits } = writingBand(value.criteria, w.wordCount, w.taskType);
    await db.$transaction([
      db.evaluationResult.create({ data: { attemptId: id, section: "WRITING", questionId: w.questionId, provider, model, basis: "TEXT", band, result: JSON.stringify({ ...value, limits }) } }),
      // originalText is deliberately not part of this update.
      db.writingSubmission.update({ where: { id: w.id }, data: { correctedText: value.correctedText, improvedSample: value.improvedSample } }),
      db.studentAnswer.updateMany({ where: { attemptId: id, questionId: w.questionId }, data: { score: band, evaluation: value.feedback } }),
    ]);
  }));
}

const wavOf = (r: { wavFile: string | null }) => { if (!r.wavFile) throw new Error("The recording has no analysable copy."); return readFileSync(path.join(RECORDINGS_DIR, r.wavFile)); };

async function transcribeAll(id: string) {
  const recs = await db.speakingRecording.findMany({ where: { attemptId: id, transcript: null }, orderBy: { questionId: "asc" } });
  for (const r of recs) {
    const wav = wavOf(r);
    const acoustics = analyse(readWav(wav));
    await db.speakingRecording.update({ where: { id: r.id }, data: { acoustics: JSON.stringify(acoustics) } });
    // Speech models invent words for silent audio, so silence is never sent to them.
    const t = acoustics.hasSpeech ? await transcribe(wav) : { text: "", by: "silence detection" };
    await db.speakingRecording.update({ where: { id: r.id }, data: { transcript: t.text, transcriptBy: t.by } });
  }
}

async function speakingItems(id: string, taskType: string) {
  const answers = await db.studentAnswer.findMany({ where: { attemptId: id, question: { taskType } }, include: { question: { include: { stimulus: true } } }, orderBy: { questionId: "asc" } });
  const recs = new Map((await db.speakingRecording.findMany({ where: { attemptId: id } })).map((r) => [r.questionId, r]));
  return answers.map((a) => ({ answer: a, question: a.question, rec: recs.get(a.questionId) ?? null }));
}

async function evaluateRepeat(id: string) {
  for (const { question, rec } of await speakingItems(id, "REPEAT")) {
    if ((await already(id, question.id)) || (rec && rec.transcript === null)) continue;
    const target = JSON.parse(question.stimulus.secretData).target as string;
    const al = align(target, rec?.transcript ?? "");
    const cfgBand = bandFrom((await configOf(id)).scoring.repeatBands, al.accuracy);
    await db.$transaction([
      db.evaluationResult.create({ data: { attemptId: id, section: "SPEAKING", questionId: question.id, provider: "word-match", model: rec?.transcriptBy ?? "", basis: "WORD_MATCH", band: cfgBand, result: JSON.stringify({ target, alignment: al }) } }),
      db.studentAnswer.updateMany({ where: { attemptId: id, questionId: question.id }, data: { score: round2(al.accuracy), correctAnswer: target, evaluation: rec ? `${al.matched} of ${al.expectedCount} words repeated` : "Not answered" } }),
    ]);
  }
}
const configOf = async (id: string) => JSON.parse((await db.testAttempt.findUniqueOrThrow({ where: { id }, select: { config: true } })).config) as AppConfig;

async function evaluateAudio(id: string) {
  if (!aiStatus().pronunciation) return;
  const recs = await db.speakingRecording.findMany({ where: { attemptId: id } });
  const queue = recs.filter((r) => r.acoustics && (JSON.parse(r.acoustics) as Acoustics).hasSpeech);
  await Promise.all(Array.from({ length: 3 }, async () => {
    for (let r = queue.shift(); r; r = queue.shift()) {
      const key = `${r.questionId}#audio`;
      if (await already(id, key)) continue;
      const q = await db.question.findUniqueOrThrow({ where: { id: r.questionId }, include: { stimulus: true } });
      const context = r.taskType === "REPEAT" ? `They were asked to repeat: "${JSON.parse(q.stimulus.secretData).target}".` : `They were answering: "${JSON.parse(q.stimulus.publicData).question}".`;
      const { value, provider, model } = await evaluatePronunciation(PronunciationSchema, pronunciationPrompt(context), wavOf(r));
      await db.evaluationResult.create({ data: { attemptId: id, section: "SPEAKING", questionId: key, provider, model, basis: "AUDIO", band: roundHalf(mean([value.pronunciation, value.intelligibility, value.fluency])), result: JSON.stringify(value) } });
    }
  }));
}

async function evaluateInterview(id: string) {
  const items = await speakingItems(id, "INTERVIEW");
  if (!items.length || (await already(id, "INTERVIEW")) || items.some((x) => x.rec && x.rec.transcript === null)) return;
  if (items.every((x) => !x.rec?.transcript)) {
    await db.evaluationResult.create({ data: { attemptId: id, section: "SPEAKING", questionId: "INTERVIEW", provider: "rule", model: "", basis: "TRANSCRIPT", band: 1, result: JSON.stringify({ empty: true, answers: [], strengths: [], weaknesses: ["No speech was recorded in the interview."], suggestions: ["Check the microphone in Settings before the next test."], feedback: "No speech was recorded, so the interview scores 1.0.", grammarIssues: [] }) } });
    return;
  }
  if (!aiStatus().ready) return;
  const topic = JSON.parse(items[0].question.stimulus.publicData).topic;
  const { value, provider, model } = await evaluateJson(InterviewEvalSchema, INTERVIEW_SYSTEM, interviewPrompt(topic, items.map((x) => {
    const ac = x.rec?.acoustics ? (JSON.parse(x.rec.acoustics) as Acoustics) : null;
    const words = (x.rec?.transcript ?? "").split(/\s+/).filter(Boolean).length;
    return {
      question: JSON.parse(x.question.stimulus.publicData).question, transcript: x.rec?.transcript ?? "",
      timing: ac?.hasSpeech ? `${words} words, ${wpm(words, ac)} words per minute, start delay ${ac.startDelaySec} s, ${ac.pauseCount} pauses over 0.5 s (longest ${ac.longestPauseSec} s)` : "no speech",
    };
  })), (v) => (new Set(v.answers.map((y) => y.number)).size === 4 && v.answers.every((y) => y.number >= 1 && y.number <= 4) ? null : "expected four answers"));
  const perAnswer = [...value.answers].sort((x, y) => x.number - y.number).map((x) => roundHalf(mean(INTERVIEW_CRITERIA.map((k) => x.criteria[k]))));
  const band = roundHalf(mean([...value.answers].map((x) => mean(INTERVIEW_CRITERIA.map((k) => x.criteria[k])))));
  await db.$transaction([
    db.evaluationResult.create({ data: { attemptId: id, section: "SPEAKING", questionId: "INTERVIEW", provider, model, basis: "TRANSCRIPT", band, result: JSON.stringify(value) } }),
    ...items.map((x, i) => db.studentAnswer.updateMany({ where: { attemptId: id, questionId: x.question.id }, data: { score: perAnswer[i], evaluation: value.answers.find((y) => y.number === i + 1)!.feedback } })),
  ]);
}
export const wpm = (words: number, a: Acoustics) => (a.speechSec + a.pauseSec > 0 ? Math.round((words / (a.speechSec + a.pauseSec)) * 60) : 0);

/** Rebuilds the Writing, Speaking and overall scores from stored evaluations. */
export async function recalculate(id: string) {
  const a = await db.testAttempt.findUniqueOrThrow({ where: { id }, include: { evaluations: true } });
  const cfg = JSON.parse(a.config) as AppConfig;
  const sections = JSON.parse(a.sections) as Section[];
  const evalOf = (q: string) => a.evaluations.find((e) => e.questionId === q);
  const put = (section: Section, data: { rawCorrect?: number; rawTotal?: number; accuracy?: number; band: number | null; status: string; detail: string }) =>
    db.sectionScore.upsert({ where: { attemptId_section: { attemptId: id, section } }, create: { attemptId: id, section, ...data }, update: data });

  if (sections.includes("WRITING")) {
    const build = await db.studentAnswer.findMany({ where: { attemptId: id, question: { taskType: "BUILD_SENTENCE" } } });
    const correct = build.filter((b) => b.isCorrect).length;
    const buildBand = build.length ? bandFrom(cfg.scoring.buildBands, correct / build.length) : null;
    const subs = await db.writingSubmission.findMany({ where: { attemptId: id } });
    const of = (t: string) => { const s = subs.find((x) => x.taskType === t); return s ? evalOf(s.questionId)?.band ?? null : null; };
    const w = cfg.scoring.writingWeights;
    const tasks = { BUILD_SENTENCE: buildBand, EMAIL: of("EMAIL"), DISCUSSION: of("DISCUSSION") };
    const band = weightedBand([{ band: tasks.BUILD_SENTENCE, weight: w.BUILD_SENTENCE }, { band: tasks.EMAIL, weight: w.EMAIL }, { band: tasks.DISCUSSION, weight: w.DISCUSSION }]);
    await put("WRITING", { rawCorrect: correct, rawTotal: build.length, accuracy: build.length ? correct / build.length : 0, band, status: band === null ? "INCOMPLETE" : "FINAL", detail: JSON.stringify({ tasks, weights: w }) });
  }
  if (sections.includes("SPEAKING")) {
    const repeatQ = await db.question.findMany({ where: { moduleId: `${a.testId}.speaking.single`, taskType: "REPEAT" }, select: { id: true } });
    const rep = repeatQ.map((q) => evalOf(q.id));
    const acc = rep.every(Boolean) ? mean(rep.map((e) => JSON.parse(e!.result).alignment.accuracy as number)) : null;
    const audio = a.evaluations.filter((e) => e.basis === "AUDIO").map((e) => ({ q: e.questionId.replace("#audio", ""), v: JSON.parse(e.result) as PronunciationEval }));
    const heard = await db.speakingRecording.findMany({ where: { attemptId: id } });
    const spoken = heard.filter((r) => r.acoustics && JSON.parse(r.acoustics).hasSpeech);
    const audioBased = spoken.length > 0 && audio.length >= spoken.length;
    const isRepeat = (q: string) => repeatQ.some((x) => x.id === q);
    /** When recordings were assessed directly, pronunciation makes up 30% of each task. */
    const blend = (band: number | null, items: typeof audio) => band !== null && audioBased && items.length
      ? roundHalf(band * 0.7 + mean(items.map((x) => mean([x.v.pronunciation, x.v.intelligibility]))) * 0.3) : band;
    const tasks = {
      REPEAT: blend(acc === null ? null : bandFrom(cfg.scoring.repeatBands, acc), audio.filter((x) => isRepeat(x.q))),
      INTERVIEW: blend(evalOf("INTERVIEW")?.band ?? null, audio.filter((x) => !isRepeat(x.q))),
    };
    const w = cfg.scoring.speakingWeights;
    const band = weightedBand([{ band: tasks.REPEAT, weight: w.REPEAT }, { band: tasks.INTERVIEW, weight: w.INTERVIEW }]);
    await put("SPEAKING", {
      accuracy: acc ?? undefined, band, status: band === null ? "INCOMPLETE" : audioBased || !spoken.length ? "FINAL" : "TRANSCRIPT_ONLY",
      detail: JSON.stringify({ tasks, weights: w, basis: audioBased ? "AUDIO_AND_TRANSCRIPT" : "TRANSCRIPT_ONLY", stt: sttStatus().label }),
    });
  }
  const scores = Object.fromEntries((await db.sectionScore.findMany({ where: { attemptId: id } })).map((s) => [s.section, s.band])) as Partial<Record<Section, number | null>>;
  const data = { reading: scores.READING ?? null, listening: scores.LISTENING ?? null, writing: scores.WRITING ?? null, speaking: scores.SPEAKING ?? null, overall: overallBand(scores) };
  await db.progressHistory.upsert({ where: { attemptId: id }, update: data, create: { attemptId: id, testId: a.testId, mode: a.mode, createdAt: a.completedAt ?? new Date(), ...data } });
}
