import type { AnswerValue } from "@/lib/types";

export class ApiError extends Error { constructor(message: string, public code: string, public status: number) { super(message); } }
export async function call<T = unknown>(url: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try { r = await fetch(url, init); } catch { throw new ApiError("The app server cannot be reached.", "OFFLINE", 0); }
  const j = await r.json().catch(() => ({ error: `Server error ${r.status}`, code: "SERVER" }));
  if (!r.ok) throw new ApiError(j.error, j.code, r.status);
  return j as T;
}
export const act = <T = unknown>(id: string, body: object, keepalive = false) =>
  call<T>(`/api/attempts/${id}/action`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive });
export interface Checked { correct: boolean | null; answer: string | null; explanation: string; transcript: { speaker?: string; text: string }[] | null; sample: string | null }
export interface PendingAnswer { questionId: string; answer?: AnswerValue; timeSpentMs: number }
