"use client";
import { useState } from "react";
import { act, type Checked } from "./api";
import type { Answers } from "./use-answers";

/** Practice Mode only. The server refuses this request during a strict exam. */
export function PracticeCheck({ attemptId, stage, questionId, a, label = "Check answer" }: { attemptId: string; stage: string; questionId: string; a: Answers; label?: string }) {
  const [r, setR] = useState<Checked | null>(null);
  const [error, setError] = useState("");
  async function check() {
    setError("");
    try { await a.flush(); setR(await act<Checked>(attemptId, { type: "check", stage, questionId })); } catch (e) { setError((e as Error).message); }
  }
  return (
    <div className="mt-6 border-t border-line pt-4">
      <button className="btn btn-line" onClick={check}>{label}</button>
      {error && <p role="alert" className="mt-2 text-bad">{error}</p>}
      {r && <div className="mt-3 space-y-2" aria-live="polite">
        {r.correct !== null && <p className={`font-medium ${r.correct ? "text-accent" : "text-bad"}`}>{r.correct ? "Correct." : "Not correct."}{!r.correct && r.answer && <span className="text-ink"> Answer: {r.answer}</span>}</p>}
        {!r.explanation && !r.sample && r.transcript && <p>The original text is in the transcript.</p>}
        {r.explanation && <p>{r.explanation}</p>}
        {r.sample && <div><p className="font-medium">Sample response</p><p className="prose-text">{r.sample}</p></div>}
        {r.transcript && <details><summary className="text-accent">Transcript</summary><div className="mt-2 space-y-1">{r.transcript.map((t, i) => <p key={i}>{t.speaker && <strong className="font-medium">{t.speaker}: </strong>}{t.text}</p>)}</div></details>}
      </div>}
    </div>
  );
}
