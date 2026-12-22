"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Report } from "@/lib/report";
import { act, call } from "../exam/api";

export function EvaluationStatus({ report: r }: { report: Pick<Report, "id" | "job" | "pending" | "ai" | "stt" | "sections" | "recordings"> }) {
  const router = useRouter();
  const [job, setJob] = useState(r.job);
  useEffect(() => setJob(r.job), [r.job]);
  useEffect(() => {
    if (!job.running) return;
    const t = setInterval(async () => {
      try { const j = await call<Report["job"]>(`/api/attempts/${r.id}/evaluation`); setJob(j); if (!j.running) router.refresh(); } catch { /* the next poll tries again */ }
    }, 1500);
    return () => clearInterval(t);
  }, [job.running, r.id, router]);
  async function run() { await act(r.id, { type: "evaluate" }); setJob({ running: true, step: "Starting", errors: [] }); }

  if (job.running) return <p role="status" className="rounded-md bg-tint px-4 py-3 text-accent">{job.step || "Evaluating"}… Scores appear here when this is done.</p>;
  if (!r.pending && !job.errors.length) return null;
  const has = (s: string) => r.sections.some((x) => x.section === s && x.status === "INCOMPLETE");
  const missing = [
    ...((has("WRITING") || has("SPEAKING")) && !r.ai.ready ? ["No AI provider is configured, so written answers and the interview have no score yet. Add a free GEMINI_API_KEY to the .env file and restart the app."] : []),
    ...(has("SPEAKING") && !r.stt.ready ? [`Recordings are not transcribed yet. ${r.stt.hint}`] : []),
  ];
  return (
    <div className="space-y-2 rounded-md bg-warn-tint px-4 py-3">
      <p className="font-medium text-warn">Some answers are not evaluated</p>
      {missing.map((m) => <p key={m}>{m}</p>)}
      {job.errors.map((m) => <p key={m}>{m}</p>)}
      <p className="text-muted">Your answers are saved. You can evaluate them at any time.</p>
      <button className="btn btn-line" onClick={() => void run()}>Evaluate now</button>
    </div>
  );
}
