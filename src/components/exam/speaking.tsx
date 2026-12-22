"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { clock } from "@/lib/format";
import { TASK_LABEL } from "@/lib/types";
import { act, call } from "./api";
import { AudioBar } from "./audio-bar";
import type { StageProps } from "./exam-client";
import { MicCheck } from "./mic-check";
import { PracticeCheck } from "./practice-check";
import { beep, getMic, record, toWav, watchLevel, type Take } from "./recorder";
import { usePlayer } from "./use-player";

export function Speaking(p: StageProps) {
  const { stage, state, practice } = p;
  const [index, setIndex] = useState(Math.min(stage.cursor, stage.questions.length - 1));
  const [recorded, setRecorded] = useState(() => new Set(Object.entries(stage.answers).filter(([, v]) => v && typeof v === "object" && "recorded" in v).map(([k]) => k)));
  // After a refresh the page needs one click before it may play sound or open the microphone.
  const [open, setOpen] = useState(() => navigator.userActivation?.hasBeenActive ?? false);
  const [finished, setFinished] = useState(stage.cursor >= stage.questions.length);
  const [error, setError] = useState("");
  const q = stage.questions[index];

  async function next() {
    setError("");
    try {
      await act(state.attempt.id, { type: "cursor", stage: stage.key, cursor: index + 1 });
      if (index + 1 >= stage.questions.length) setFinished(true); else setIndex(index + 1);
    } catch (e) { setError((e as Error).message); }
  }
  if (finished) return (
    <div className="mx-auto w-full max-w-xl flex-1 px-6 py-16"><h2>You have reached the end of the Speaking section</h2><p className="mt-2 text-muted">Your recordings are saved. Submit the section to finish.</p><button className="btn btn-main mt-6" onClick={p.onSubmit}>Submit section</button></div>
  );
  if (!open) return (
    <div className="mx-auto w-full max-w-xl flex-1 px-6 py-16"><h2>Continue the Speaking section</h2><p className="mt-2 mb-5 text-muted">The clock is running. Check your microphone, then continue at question {index + 1}.</p><MicCheck /><button className="btn btn-main mt-6" onClick={() => setOpen(true)}>Continue</button></div>
  );
  return (
    <div className="min-h-0 flex-1 overflow-y-auto"><div className="mx-auto max-w-2xl px-6 py-10">
      <p className="text-sm text-muted">{TASK_LABEL[q.taskType]} · Question {index + 1} of {stage.questions.length}</p>
      <Item key={q.id} {...p} index={index} done={recorded.has(q.id)} onSaved={() => setRecorded((r) => new Set(r).add(q.id))} onNext={next} last={index === stage.questions.length - 1} />
      {error && <p role="alert" className="mt-4 text-bad">{error}</p>}
      {practice && index > 0 && <button className="btn btn-text mt-4" onClick={() => setIndex(index - 1)}>Previous question</button>}
    </div></div>
  );
}

type Phase = "listen" | "record" | "saving" | "saved" | "failed";
function Item({ state, stage, index, done, onSaved, onNext, last, volume, practice, a, registerFinal }: StageProps & { index: number; done: boolean; onSaved: () => void; onNext: () => void; last: boolean }) {
  const q = stage.questions[index];
  const s = stage.stimuli.find((x) => x.id === q.stimulusId)!;
  const heard = !!stage.playbacks[s.id]?.completed;
  const total = s.responseSec!;
  const [phase, setPhase] = useState<Phase>(done ? "saved" : heard ? "record" : "listen");
  const [left, setLeft] = useState(total);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const rec = useRef<{ stop: () => Promise<Take> } | null>(null);
  const take = useRef<Take | null>(null);
  const cleanup = useRef<() => void>(() => {});
  const repeat = q.taskType === "REPEAT";

  const upload = useCallback(async () => {
    setPhase("saving");
    try {
      const t = take.current!;
      const form = new FormData();
      form.set("questionId", q.id); form.set("original", t.original, "answer"); form.set("durationMs", String(t.durationMs));
      form.set("wav", await toWav(t.original), "answer.wav");
      await call(`/api/attempts/${state.attempt.id}/recordings`, { method: "POST", body: form });
      setVersion((v) => v + 1); setPhase("saved"); onSaved();
    } catch (e) { setError((e as Error).message); setPhase("failed"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.id, state.attempt.id]);
  const finish = useCallback(async () => {
    if (!rec.current) return;
    const r = rec.current;
    rec.current = null;
    cleanup.current();
    take.current = await r.stop();
    await upload();
  }, [upload]);
  const begin = useCallback(async () => {
    setError(""); setPhase("record"); setLeft(total);
    try {
      const mic = await getMic();
      await beep();
      rec.current = record(mic);
      const end = Date.now() + total * 1000;
      const unwatch = watchLevel(mic, setLevel);
      const i = setInterval(() => { const ms = end - Date.now(); setLeft(Math.max(0, ms / 1000)); if (ms <= 0) void finish(); }, 100);
      cleanup.current = () => { clearInterval(i); unwatch(); cleanup.current = () => {}; };
    } catch (e) { setError((e as Error).message); setPhase("failed"); }
  }, [total, finish]);

  const player = usePlayer(state.attempt.id, stage.key, s.id, volume, false, () => void begin());
  useEffect(() => {
    if (phase === "listen") { const t = setTimeout(() => void player.play(), 700); return () => clearTimeout(t); }
    if (phase === "record") void begin();
    // Runs once per question.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { registerFinal(finish); return () => { registerFinal(null); if (rec.current) { void rec.current.stop(); rec.current = null; } cleanup.current(); }; }, [finish, registerFinal]);

  return (
    <div className="mt-1">
      <h2>{repeat ? "Listen, then repeat exactly what you hear" : s.topic}</h2>
      <p className="mt-2 mb-7 text-muted">{repeat ? s.scenario : `Answer the interviewer's question. You have ${total} seconds.`}</p>
      {!repeat && <p className="mb-7 rounded-md bg-wash px-4 py-3 text-[1.1rem]">{s.question}</p>}
      {phase === "listen" && <AudioBar status={player.status} progress={player.progress} error={player.error} onPlay={() => void player.play()} />}
      {phase === "record" && (
        <div className="panel p-5">
          <div className="flex items-center justify-between"><p className="flex items-center gap-2 font-medium text-bad"><span className="h-2.5 w-2.5 rounded-full bg-bad" aria-hidden />Recording</p><span className="text-lg font-semibold tabular-nums" aria-label="Response time left">{clock(left * 1000)}</span></div>
          <div className="mt-4 h-1.5 overflow-hidden rounded bg-line"><div className="h-full bg-accent" style={{ width: `${(1 - left / total) * 100}%` }} /></div>
          <div className="mt-4 flex items-center justify-between gap-4"><div className="flex items-center gap-3 text-muted">Input level<div className="h-2 w-40 overflow-hidden rounded bg-line"><div className="h-full bg-ink/60" style={{ width: `${level * 100}%` }} /></div></div><button className="btn btn-line" disabled={total - left < 1} onClick={() => void finish()}>Finish answer</button></div>
        </div>
      )}
      {phase === "saving" && <p role="status">Saving your recording…</p>}
      {phase === "failed" && <div role="alert" className="space-y-3"><p className="text-bad">{error}</p><div className="flex gap-2"><button className="btn btn-main" onClick={() => void (take.current ? upload() : begin())}>{take.current ? "Save again" : "Try again"}</button><button className="btn btn-line" onClick={onNext}>Skip this question</button></div></div>}
      {phase === "saved" && (
        <div className="space-y-5">
          <div><p className="mb-2 font-medium text-accent">Recording saved</p><audio key={version} controls src={`/api/attempts/${state.attempt.id}/recordings/${q.id}?v=${version}`} aria-label="Your recording" /></div>
          <div className="flex gap-2">{practice && <button className="btn btn-line" onClick={() => { take.current = null; void begin(); }}>Record again</button>}<button className="btn btn-main" onClick={onNext}>{last ? "Finish" : "Next"}</button></div>
          {practice && <PracticeCheck attemptId={state.attempt.id} stage={stage.key} questionId={q.id} a={a} label="Show transcript" />}
        </div>
      )}
    </div>
  );
}
