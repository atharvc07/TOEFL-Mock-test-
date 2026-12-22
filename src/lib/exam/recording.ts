import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { db } from "../db";
import { AppError } from "../errors";
import { pad, RECORDINGS_DIR } from "../paths";
import { readWav } from "../speech/wav";
import { GRACE_MS } from "./engine";

const EXT: Record<string, string> = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/wav": "wav" };
const MAX_BYTES = 20 * 1024 * 1024;

export async function saveRecording(attemptId: string, form: FormData) {
  const questionId = String(form.get("questionId") ?? "");
  const original = form.get("original"), wav = form.get("wav");
  if (!(original instanceof Blob) || !original.size || original.size > MAX_BYTES) throw new AppError("The recording is empty or too large.");
  const a = await db.testAttempt.findUnique({ where: { id: attemptId }, include: { stages: { where: { key: "SPEAKING_1" } } } });
  const stage = a?.stages[0];
  if (!a || !stage?.startedAt || stage.submittedAt || a.status !== "IN_PROGRESS") throw new AppError("The Speaking section is not open.", 409, "STAGE_CLOSED");
  // Recordings take a moment to encode and upload, so they get a longer allowance than text answers.
  if (stage.deadlineAt && Date.now() > stage.deadlineAt.getTime() + GRACE_MS) throw new AppError("Time for this section is over.", 409, "STAGE_CLOSED");
  const q = await db.question.findUnique({ where: { id: questionId } });
  if (!q || q.moduleId !== stage.moduleId) throw new AppError("This question is not part of the current section.", 403, "WRONG_MODULE");
  const existing = await db.speakingRecording.findUnique({ where: { attemptId_questionId: { attemptId, questionId } } });
  if (existing && a.mode === "STRICT") throw new AppError("This answer is already recorded.", 409, "ALREADY_RECORDED");

  const ext = EXT[original.type.split(";")[0]];
  if (!ext) throw new AppError(`Unsupported recording format: ${original.type}`);
  const dir = path.posix.join(a.testId, `attempt-${pad(a.number, 3)}`);
  mkdirSync(path.join(RECORDINGS_DIR, dir), { recursive: true });
  let base = `${q.taskType.toLowerCase()}-${pad(q.position)}`;
  for (let n = 2; existsSync(/* turbopackIgnore: true */ path.join(/* turbopackIgnore: true */ RECORDINGS_DIR, dir, `${base}.${ext}`)); n++) base = `${q.taskType.toLowerCase()}-${pad(q.position)}-take${n}`;
  const originalFile = `${dir}/${base}.${ext}`;
  writeFileSync(/* turbopackIgnore: true */ path.join(/* turbopackIgnore: true */ RECORDINGS_DIR, originalFile), Buffer.from(await original.arrayBuffer()));
  let wavFile: string | null = null;
  if (wav instanceof Blob && wav.size > 44) {
    const data = Buffer.from(await wav.arrayBuffer());
    if (readWav(data).sampleRate !== 16000) throw new AppError("The analysis copy must be 16 kHz.");
    wavFile = `${dir}/${base}.16k.wav`;
    writeFileSync(/* turbopackIgnore: true */ path.join(/* turbopackIgnore: true */ RECORDINGS_DIR, wavFile), data);
  }
  const data = { originalFile, wavFile, durationMs: Math.round(Number(form.get("durationMs")) || 0), transcript: null, transcriptBy: null, acoustics: null, submittedAt: new Date() };
  await db.$transaction([
    db.speakingRecording.upsert({ where: { attemptId_questionId: { attemptId, questionId } }, update: data, create: { attemptId, testId: a.testId, questionId, taskType: q.taskType, ...data } }),
    db.studentAnswer.upsert({
      where: { attemptId_questionId: { attemptId, questionId } }, update: { answer: '{"recorded":true}', submittedAt: new Date(), timeSpentMs: data.durationMs },
      create: { attemptId, testId: a.testId, section: "SPEAKING", moduleId: q.moduleId, questionId, answer: '{"recorded":true}', timeSpentMs: data.durationMs },
    }),
  ]);
  return { saved: true };
}
