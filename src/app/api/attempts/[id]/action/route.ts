import { z } from "zod";
import { db } from "@/lib/db";
import { route } from "@/lib/errors";
import { startEvaluation } from "@/lib/evaluate";
import { abandonAttempt, beginStage, checkAnswer, moveCursor, playback, saveAnswers, submitStage } from "@/lib/exam/engine";

const Answer = z.object({
  questionId: z.string(), timeSpentMs: z.number().optional(),
  answer: z.union([z.string(), z.array(z.string()), z.object({ subject: z.string().optional(), text: z.string() }), z.null()]).optional(),
});
const stage = z.string();
const Body = z.discriminatedUnion("type", [
  z.object({ type: z.literal("begin"), stage }),
  z.object({ type: z.literal("save"), stage, answers: z.array(Answer).max(60) }),
  z.object({ type: z.literal("cursor"), stage, cursor: z.number() }),
  z.object({ type: z.literal("playback"), stage, stimulusId: z.string(), action: z.enum(["start", "progress", "complete"]), positionMs: z.number().optional() }),
  z.object({ type: z.literal("submit"), stage, answers: z.array(Answer).max(60), auto: z.boolean() }),
  z.object({ type: z.literal("check"), stage, questionId: z.string() }),
  z.object({ type: z.literal("focusLoss") }),
  z.object({ type: z.literal("abandon") }),
  z.object({ type: z.literal("evaluate") }),
]);
export const POST = route(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const b = Body.parse(await req.json());
  switch (b.type) {
    case "begin": return beginStage(id, b.stage);
    case "save": return saveAnswers(id, b.stage, b.answers);
    case "cursor": return moveCursor(id, b.stage, b.cursor);
    case "playback": return playback(id, b.stage, b.stimulusId, b.action, b.positionMs);
    case "submit": return submitStage(id, b.stage, b.answers, b.auto);
    case "check": return checkAnswer(id, b.stage, b.questionId);
    case "abandon": return abandonAttempt(id);
    case "focusLoss": await db.testAttempt.updateMany({ where: { id, status: "IN_PROGRESS" }, data: { focusLosses: { increment: 1 } } }); return { ok: true };
    case "evaluate": startEvaluation(id); return { ok: true };
  }
});
