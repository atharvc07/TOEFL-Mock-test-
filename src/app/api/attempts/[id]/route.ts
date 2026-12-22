import { route } from "@/lib/errors";
import { getExamState } from "@/lib/exam/engine";

export const GET = route(async (_: Request, ctx: { params: Promise<{ id: string }> }) => getExamState((await ctx.params).id));
