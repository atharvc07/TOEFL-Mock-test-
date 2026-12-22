import { route } from "@/lib/errors";
import { saveRecording } from "@/lib/exam/recording";

export const POST = route(async (req: Request, ctx: { params: Promise<{ id: string }> }) => saveRecording((await ctx.params).id, await req.formData()));
