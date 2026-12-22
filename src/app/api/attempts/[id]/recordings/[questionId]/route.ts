import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { db } from "@/lib/db";
import { AppError, route } from "@/lib/errors";
import { audioResponse } from "@/lib/file-response";
import { RECORDINGS_DIR } from "@/lib/paths";

export const GET = route(async (req: Request, ctx: { params: Promise<{ id: string; questionId: string }> }) => {
  const { id, questionId } = await ctx.params;
  const r = await db.speakingRecording.findUnique({ where: { attemptId_questionId: { attemptId: id, questionId } } });
  // The WAV copy is preferred for playback: browser recordings often lack a duration header.
  const rel = r && (r.wavFile ?? r.originalFile);
  if (!rel || !existsSync(path.join(RECORDINGS_DIR, rel))) throw new AppError("No recording was saved for this question.", 404, "NOT_FOUND");
  return audioResponse(req, readFileSync(path.join(RECORDINGS_DIR, rel)), rel.endsWith(".wav") ? "audio/wav" : rel.endsWith(".m4a") ? "audio/mp4" : `audio/${rel.split(".").pop()}`);
});
