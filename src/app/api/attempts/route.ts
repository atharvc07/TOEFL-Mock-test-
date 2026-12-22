import { z } from "zod";
import { route } from "@/lib/errors";
import { startAttempt } from "@/lib/exam/engine";

const Body = z.object({
  testId: z.string(), mode: z.enum(["STRICT", "PRACTICE"]),
  sections: z.array(z.enum(["READING", "LISTENING", "WRITING", "SPEAKING"])).optional(),
  route: z.enum(["LOWER", "UPPER"]).nullable().optional(),
});
export const POST = route(async (req: Request) => startAttempt(Body.parse(await req.json())));
