import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { readManifest } from "@/lib/audio/manifest";
import { AppError, route } from "@/lib/errors";
import { canStreamAudio } from "@/lib/exam/engine";
import { audioResponse } from "@/lib/file-response";
import { AUDIO_DIR } from "@/lib/paths";

export const GET = route(async (req: Request, ctx: { params: Promise<{ id: string; stimulusId: string }> }) => {
  const { id, stimulusId } = await ctx.params;
  if (!(await canStreamAudio(id, stimulusId))) throw new AppError("This recording is not available now.", 403, "NO_REPLAY");
  const e = readManifest()[stimulusId];
  const file = e && path.join(AUDIO_DIR, e.file);
  if (!file || !existsSync(file)) throw new AppError("The recording is missing. Run npm run audio:generate.", 404, "AUDIO_MISSING");
  return audioResponse(req, readFileSync(file), e.file.endsWith(".wav") ? "audio/wav" : "audio/mpeg");
});
