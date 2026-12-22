import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { db } from "./db";
import { AppError } from "./errors";
import { answerText } from "./exam/grading";
import { pad, RECORDINGS_DIR } from "./paths";
import { getReport } from "./report";
import { TASK_LABEL, type TaskType } from "./types";

/** Quotes a cell and stops spreadsheet programs from running student text as a formula. */
export function csvCell(v: unknown): string {
  if (v == null) return "";
  let s = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export async function exportCsv(attemptId?: string) {
  const rows = await db.studentAnswer.findMany({ where: attemptId ? { attemptId } : {}, include: { question: true, attempt: { select: { number: true, mode: true } } }, orderBy: [{ testId: "asc" }, { attemptId: "asc" }, { questionId: "asc" }] });
  const head = ["test_id", "attempt_id", "attempt_number", "mode", "section", "module", "question_id", "task", "skill", "difficulty", "student_answer", "correct_answer", "is_correct", "score", "evaluation", "time_spent_seconds", "submitted_at"];
  const lines = rows.map((r) => [
    r.testId, r.attemptId, r.attempt.number, r.attempt.mode, r.section, r.moduleId.split(".").pop(), r.questionId, TASK_LABEL[r.question.taskType as TaskType], r.question.skill, r.question.difficulty,
    answerText(JSON.parse(r.question.answerKey), JSON.parse(r.answer), JSON.parse(r.question.publicData).options), r.correctAnswer, r.isCorrect, r.score, r.evaluation, Math.round(r.timeSpentMs / 1000), r.submittedAt.toISOString(),
  ].map(csvCell).join(","));
  return "\uFEFF" + [head.join(","), ...lines].join("\r\n") + "\r\n";
}
export async function exportJson(attemptId?: string) {
  const attempts = await db.testAttempt.findMany({
    where: attemptId ? { id: attemptId } : {}, orderBy: { startedAt: "asc" },
    include: { stages: true, answers: true, writing: true, recordings: true, evaluations: true, scores: true, playbacks: true, progress: true },
  });
  const parse = (s: string | null) => (s ? JSON.parse(s) : null);
  return JSON.stringify({
    exportedAt: new Date().toISOString(), note: "AI-estimated TOEFL practice scores. Not official ETS scores.",
    attempts: attempts.map((a) => ({
      ...a, sections: parse(a.sections), config: parse(a.config), answers: a.answers.map((x) => ({ ...x, answer: parse(x.answer) })),
      recordings: a.recordings.map((r) => ({ ...r, acoustics: parse(r.acoustics) })), evaluations: a.evaluations.map((e) => ({ ...e, result: parse(e.result) })), scores: a.scores.map((s) => ({ ...s, detail: parse(s.detail) })),
    })),
  }, null, 2);
}
export async function exportWriting(attemptId: string) {
  const r = await getReport(attemptId);
  const out = [`# Writing report: Mock Test ${pad(r.testNumber)}, attempt ${r.number}`, "", "AI-estimated TOEFL practice score. Not an official ETS score.", ""];
  const section = r.sections.find((s) => s.section === "WRITING");
  out.push(`Section estimate: ${section?.band?.toFixed(1) ?? "not evaluated"}`, "", "## Build a Sentence", "");
  r.items.filter((i) => i.taskType === "BUILD_SENTENCE").forEach((i, n) => out.push(`${n + 1}. ${i.isCorrect ? "Correct" : "Incorrect"}: ${i.yours || "(no answer)"}${i.isCorrect ? "" : `\n   Correct answer: ${i.correct}`}`));
  for (const w of r.writing) {
    const e = r.evals.find((x) => x.questionId === w.questionId);
    out.push("", `## ${TASK_LABEL[w.taskType as TaskType]}`, "", `Estimate: ${e?.band?.toFixed(1) ?? "not evaluated"} (${w.words} words)`, "", "### Your original answer", "", ...(w.taskType === "EMAIL" ? [`Subject: ${w.subject}`, ""] : []), w.text || "(blank)");
    if (e?.result.feedback) out.push("", "### Feedback", "", e.result.feedback, "", ...e.result.strengths.map((s: string) => `- Strength: ${s}`), ...e.result.weaknesses.map((s: string) => `- Weakness: ${s}`), ...e.result.suggestions.map((s: string) => `- Suggestion: ${s}`));
    if (e?.result.grammarIssues?.length) out.push("", "### Grammar", "", ...e.result.grammarIssues.map((g: { original: string; correction: string; explanation: string }) => `- "${g.original}" -> "${g.correction}": ${g.explanation}`));
    if (w.corrected) out.push("", "### Corrected version", "", w.corrected);
    if (w.improved) out.push("", "### Improved sample response", "", w.improved);
  }
  return { name: `test-${pad(r.testNumber)}-attempt-${pad(r.number, 3)}-writing.md`, text: out.join("\n") + "\n" };
}
export async function exportAudio(attemptId?: string) {
  const recs = await db.speakingRecording.findMany({ where: attemptId ? { attemptId } : {} });
  if (!recs.length) throw new AppError("There are no recordings to export yet.", 404, "EMPTY");
  const zip = new JSZip();
  for (const r of recs) {
    const f = path.join(RECORDINGS_DIR, r.originalFile);
    if (existsSync(f)) zip.file(r.originalFile, readFileSync(f));
    if (r.transcript) zip.file(r.originalFile.replace(/\.\w+$/, ".txt"), r.transcript);
  }
  return zip.generateAsync({ type: "nodebuffer" });
}
