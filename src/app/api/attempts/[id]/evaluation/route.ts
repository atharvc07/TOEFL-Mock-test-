import { route } from "@/lib/errors";
import { evaluationStatus } from "@/lib/evaluate";

export const GET = route(async (_: Request, ctx: { params: Promise<{ id: string }> }) => evaluationStatus((await ctx.params).id));
