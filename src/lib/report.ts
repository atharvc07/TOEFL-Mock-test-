import { findWeaknesses } from "./analytics";
import { aiStatus } from "./ai/provider";
import type { AnswerKey, SecretData } from "./content/import";
import { db } from "./db";
import { AppError } from "./errors";
import { evaluationStatus } from "./evaluate";
import { answerText } from "./exam/grading";
import { sttStatus } from "./speech/stt";
import { SECTIONS, SECTION_LABEL, TASK_LABEL, type GapToken, type Section, type TaskType } from "./types";

const FALLBACK_TIPS = [
  "Take the next test in Strict Exam Mode at the same time of day as your real exam.",
  "Review every mistake in this report and explain aloud why the correct answer is right.",
  "Record one 45-second answer to an everyday question each day and listen to it once.",
  "Write one 100-word opinion paragraph in ten minutes, then check only articles and verb endings.",
  "Read one short academic article a day and summarise each paragraph in a sentence.",
];

export async function getReport(id: string) {
  const a = await db.testAttempt.findUnique({
    where: { id },
    include: {
      test: true, stages: { orderBy: { position: "asc" } }, scores: true, progress: true, evaluations: { orderBy: { createdAt: "asc" } }, writing: true, recordings: true,
      answers: { include: { question: { include: { stimulus: true } } } },
    },
  });
  if (!a) throw new AppError("This attempt does not exist.", 404, "NOT_FOUND");
  const order = new Map(a.stages.map((s) => [s.moduleId, s.position]));
  a.answers.sort((x, y) => (order.get(x.moduleId) ?? 0) - (order.get(y.moduleId) ?? 0) || x.question.position - y.question.position);

  const items = a.answers.map((x) => {
    const pub = JSON.parse(x.question.publicData), st = JSON.parse(x.question.stimulus.publicData);
    const secret = JSON.parse(x.question.stimulus.secretData) as SecretData;
    const key = JSON.parse(x.question.answerKey) as AnswerKey;
    const answer = JSON.parse(x.answer);
    const gap = (st.tokens as GapToken[] | undefined)?.find((t) => t.t === "gap" && t.questionId === x.questionId);
    const shown = gap && gap.t === "gap" ? gap.shown : "";
    return {
      id: x.questionId, section: x.section as Section, module: x.moduleId.endsWith("router") ? 1 : x.moduleId.endsWith("single") ? 0 : 2,
      taskType: x.question.taskType as TaskType, position: x.question.position, stimulusId: x.question.stimulusId, hasAudio: !!x.question.stimulus.ttsHash,
      prompt: (pub.prompt ?? st.context ?? st.question ?? (x.question.taskType === "RESPOND" ? secret.transcript?.[0].text : null) ?? "") as string,
      yours: shown && answer ? shown + answer : answerText(key, answer, pub.options),
      correct: shown ? shown + (key.type === "letters" ? key.missing : "") : key.type === "order" ? key.accepted[0] : x.correctAnswer ?? "",
      isCorrect: x.isCorrect, score: x.score, explanation: x.question.explanation, evaluation: x.evaluation,
      skill: x.question.skill, timeSpentMs: x.timeSpentMs, stimulus: st, sample: secret.sample ?? null,
      transcript: x.question.stimulus.ttsHash ? secret.transcript ?? null : null,
    };
  });

  const evals = a.evaluations.map((e) => ({ questionId: e.questionId, section: e.section, provider: e.provider, model: e.model, basis: e.basis, band: e.band, result: JSON.parse(e.result), at: e.createdAt.toISOString() }));
  const tasks = Object.entries(TASK_LABEL).flatMap(([t, label]) => {
    const v = items.filter((i) => i.taskType === t && i.isCorrect !== null);
    return v.length ? [{ taskType: t as TaskType, section: v[0].section, label, correct: v.filter((i) => i.isCorrect).length, total: v.length }] : [];
  });
  const weaknesses = a.status === "COMPLETED" ? await findWeaknesses([id]) : [];
  const aiTips = evals.filter((e) => e.provider !== "word-match").flatMap((e) => (e.result.suggestions ?? []) as string[]);
  const tips = [...weaknesses.slice(0, 3).map((w) => w.advice), ...aiTips.slice(0, 2), ...weaknesses.slice(3).map((w) => w.advice), ...aiTips.slice(2), ...FALLBACK_TIPS];

  const strengths = [
    ...tasks.filter((t) => t.total >= 3 && t.correct / t.total >= 0.8).map((t) => `${t.label}: ${t.correct} of ${t.total} correct.`),
    ...evals.flatMap((e) => ((e.result.strengths ?? []) as string[]).slice(0, 2)),
  ];
  const job = evaluationStatus(id);
  const ai = aiStatus(), stt = sttStatus();
  const pending = a.status === "COMPLETED" && a.scores.some((s) => s.status === "INCOMPLETE");
  return {
    id, testId: a.testId, testNumber: a.test.number, title: a.test.title, number: a.number, mode: a.mode, status: a.status,
    startedAt: a.startedAt.toISOString(), completedAt: a.completedAt?.toISOString() ?? null, focusLosses: a.focusLosses,
    sections: SECTIONS.filter((s) => (JSON.parse(a.sections) as Section[]).includes(s)).map((s) => {
      const score = a.scores.find((x) => x.section === s);
      return { section: s, label: SECTION_LABEL[s], band: score?.band ?? null, status: score?.status ?? "PENDING", rawCorrect: score?.rawCorrect ?? null, rawTotal: score?.rawTotal ?? null, accuracy: score?.accuracy ?? null, adjusted: score?.adjusted ?? null, detail: score ? JSON.parse(score.detail) : null };
    }),
    overall: a.progress?.overall ?? null, items, tasks, evals,
    writing: a.writing.map((w) => ({ questionId: w.questionId, taskType: w.taskType, subject: w.subject, text: w.originalText, words: w.wordCount, corrected: w.correctedText, improved: w.improvedSample })),
    recordings: a.recordings.map((r) => ({ questionId: r.questionId, transcript: r.transcript, by: r.transcriptBy, durationMs: r.durationMs, acoustics: r.acoustics ? JSON.parse(r.acoustics) : null })),
    strengths: [...new Set(strengths)].slice(0, 6), weaknesses, tips: [...new Set(tips)].slice(0, 5),
    job, pending, ai: { ready: ai.ready, model: ai.model, pronunciation: ai.pronunciation }, stt: { ready: stt.ready, label: stt.label, hint: stt.hint ?? null },
    autoSubmitted: a.stages.filter((s) => s.autoSubmitted).map((s) => s.key),
  };
}
export type Report = Awaited<ReturnType<typeof getReport>>;
export type ReportItem = Report["items"][number];
