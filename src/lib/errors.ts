import { NextResponse } from "next/server";
import { ZodError } from "zod";

export class AppError extends Error {
  constructor(message: string, public status = 400, public code = "BAD_REQUEST") { super(message); }
}
/** Wraps a route handler so that every failure returns JSON. */
export function route<A extends unknown[]>(fn: (...args: A) => Promise<Response | object>) {
  return async (...args: A): Promise<Response> => {
    try {
      const r = await fn(...args);
      return r instanceof Response ? r : NextResponse.json(r);
    } catch (e) {
      if (e instanceof AppError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
      if (e instanceof ZodError) return NextResponse.json({ error: e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "), code: "INVALID" }, { status: 400 });
      console.error(e);
      return NextResponse.json({ error: "Something went wrong on the server. See the terminal for details.", code: "SERVER" }, { status: 500 });
    }
  };
}
