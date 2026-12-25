"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ExamState, StageClock } from "@/lib/types";
import { act, ApiError, call } from "./api";
import { Listening } from "./listening";
import { MicCheck } from "./mic-check";
import { Reading } from "./reading";
import { releaseMic } from "./recorder";
import { Speaking } from "./speaking";
import { Timer } from "./timer";
import { isAnswered, useAnswers, type Answers } from "./use-answers";
import { BuildSentences, TextTask } from "./writing";

type Current = NonNullable<ExamState["current"]>;
export interface StageProps {
  state: ExamState; stage: Current; a: Answers; practice: boolean; volume: number;
  onClock: (c: StageClock) => void; onSubmit: () => void; registerFinal: (fn: (() => Promise<void>) | null) => void;
}

export function ExamClient({ initial }: { initial: ExamState }) {
  const router = useRouter();
  const [state, setState] = useState(initial);
  const [error, setError] = useState("");
  const [volume, setVolume] = useState(0.9);
  const id = state.attempt.id, strict = state.attempt.mode === "STRICT", active = state.current?.status === "ACTIVE";

  useEffect(() => { if (state.attempt.status !== "IN_PROGRESS") { releaseMic(); router.replace(`/results/${id}`); } }, [state.attempt.status, id, router]);
  useEffect(() => releaseMic, []);
  useEffect(() => {
    if (!active) return;
    const unload = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", unload);
    return () => window.removeEventListener("beforeunload", unload);
  }, [active]);
  useEffect(() => {
    if (!strict) return;
    // Keeps the Back button inside the exam and counts how often the student leaves the window.
    history.pushState(null, "", location.href);
    const back = () => history.pushState(null, "", location.href);
    // A refresh or a closed page also becomes hidden, but only after pagehide; that is not leaving the window.
    let leaving = false;
    const hide = () => { leaving = true; }, show = () => { leaving = false; };
    const vis = () => { if (document.visibilityState === "hidden" && !leaving) act(id, { type: "focusLoss" }, true).catch(() => {}); };
    window.addEventListener("popstate", back);
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("pagehide", hide); window.addEventListener("pageshow", show);
    return () => { window.removeEventListener("popstate", back); document.removeEventListener("visibilitychange", vis); window.removeEventListener("pagehide", hide); window.removeEventListener("pageshow", show); };
  }, [strict, id]);

  const reload = useCallback(async () => { setError(""); try { setState(await call<ExamState>(`/api/attempts/${id}`)); } catch (e) { setError((e as Error).message); } }, [id]);
  const begin = useCallback(async () => {
    setError("");
    try { setState(await act<ExamState>(id, { type: "begin", stage: state.current!.key })); }
    catch (e) { if (e instanceof ApiError && e.code === "STAGE_CLOSED") await reload(); else setError((e as Error).message); }
  }, [id, state, reload]);

  if (!state.current) return <p className="p-10 text-muted">Opening your report…</p>;
  if (!active) return <Ready key={state.current.key} state={state} stage={state.current} onBegin={begin} error={error} />;
  return <Stage key={state.current.key} state={state} stage={state.current} onState={setState} reload={reload} volume={volume} setVolume={setVolume} />;
}

const INFO: Record<string, string[]> = {
  READING: ["Two modules. The second one depends on your result in the first.", "Inside a module you can move between questions and change answers. After you submit a module you cannot return to it."],
  LISTENING: ["Two modules. The second one depends on your result in the first.", "The clock stops while a recording plays.", "Each recording plays once. Answer each question before you continue; you cannot go back.", "Put on headphones and set your volume now."],
  WRITING: ["Three timed tasks: Build a Sentence, Write an Email, and Write for an Academic Discussion."],
  SPEAKING: ["Listen and Repeat: seven sentences. Repeat each one after the tone.", "Take an Interview: four questions, 45 seconds each.", "Recording starts and stops by itself."],
};
function Ready({ state, stage, onBegin, error }: { state: ExamState; stage: Current; onBegin: () => Promise<void>; error: string }) {
  const practice = state.attempt.mode === "PRACTICE";
  const auto = !practice && !stage.startsSection;
  const [left, setLeft] = useState(10);
  const [busy, setBusy] = useState(false);
  const [mic, setMic] = useState(false);
  const run = useRef(async () => {});
  run.current = async () => { if (busy) return; setBusy(true); await onBegin(); setBusy(false); };
  useEffect(() => {
    if (!auto) return;
    const i = setInterval(() => setLeft((n) => n - 1), 1000);
    return () => clearInterval(i);
  }, [auto]);
  useEffect(() => { if (auto && left === 0) void run.current(); }, [auto, left]);
  const steps = [...new Set(state.steps.map((s) => s.section))];
  return (
    <main className="mx-auto max-w-2xl px-6 py-14">
      <p className="text-muted">Mock Test {String(state.attempt.testNumber).padStart(2, "0")} · {practice ? "Practice Mode" : "Strict Exam Mode"}</p>
      <h1 className="mt-1">{stage.startsSection ? `${stage.label} section` : `${stage.label}: ${stage.moduleLabel}`}</h1>
      <ol className="mt-5 flex gap-6 text-sm" aria-label="Sections">{steps.map((s) => { const done = state.steps.filter((x) => x.section === s).every((x) => x.done), now = s === stage.section; return <li key={s} className={now ? "font-semibold text-accent" : "text-muted"}>{s[0] + s.slice(1).toLowerCase()}{done && " ✓"}</li>; })}</ol>
      {stage.startsSection && <ul className="mt-7 list-disc space-y-2 pl-5">{INFO[stage.section].filter((t) => !practice || !/once|cannot|clock/.test(t)).map((t) => <li key={t}>{t}</li>)}{practice && <li>Practice Mode has no time limit. You can replay recordings and check each answer.</li>}</ul>}
      <p className="mt-6">{stage.startsSection && stage.section !== "SPEAKING" ? `First: ${stage.moduleLabel}, ` : ""}{stage.itemCount} {stage.itemCount === 1 ? "task" : "questions"}{!practice && `, ${stage.durationSec / 60} minutes${stage.section === "LISTENING" ? " including the recordings" : ""}`}. {!practice && stage.section === "LISTENING" && "The clock shows only your answering time. "} {!practice && "The clock keeps running if you close or refresh the page."}</p>
      {stage.section === "SPEAKING" && <div className="panel mt-6 p-5"><h3 className="mb-3">Microphone</h3><MicCheck onReady={() => setMic(true)} /></div>}
      {error && <p role="alert" className="mt-5 rounded-md bg-bad-tint p-3 text-bad">{error}</p>}
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <button className="btn btn-main" disabled={busy} onClick={() => void run.current()}>{stage.section === "SPEAKING" && !mic ? "Begin without a microphone check" : stage.startsSection ? `Begin ${stage.label}` : "Begin now"}</button>
        {auto && left > 0 && <span className="text-muted" aria-live="off">Starts automatically in {left} s</span>}
        {stage.startsSection && <a className="btn btn-text" href="/">Save and exit</a>}
      </div>
      <p className="mt-10 text-sm text-muted">Unofficial TOEFL-style practice simulator. Routing and scores are approximations.</p>
    </main>
  );
}

function Stage({ state, stage, onState, reload, volume, setVolume }: { state: ExamState; stage: Current; onState: (s: ExamState) => void; reload: () => Promise<void>; volume: number; setVolume: (v: number) => void }) {
  const id = state.attempt.id, practice = state.attempt.mode === "PRACTICE";
  const a = useAnswers(id, stage.key, stage.answers);
  const [clock, setClock] = useState<StageClock>(stage);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const final = useRef<(() => Promise<void>) | null>(null);
  const registerFinal = useCallback((fn: (() => Promise<void>) | null) => { final.current = fn; }, []);
  const busy = useRef(false);

  async function submit(auto: boolean) {
    if (busy.current) return;
    busy.current = true; setSubmitting(true); setError(""); dialog.current?.close();
    if (final.current) await final.current().catch(() => {}); // stores a recording that is still running
    const rest = await a.finish();
    for (let n = 0; ; n++) {
      try { onState(await act<ExamState>(id, { type: "submit", stage: stage.key, answers: stage.section === "SPEAKING" ? [] : rest, auto })); return; }
      catch (e) {
        if (e instanceof ApiError && e.status >= 400 && e.status < 500) { await reload(); a.reopen(rest); setError(e.message); break; } // a closed stage is replaced by the reload; otherwise the student can try again
        if (!auto || n >= 30) { a.reopen(rest); setError(`${(e as Error).message} Your answers are kept in this window. Try again.`); break; }
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
    busy.current = false; setSubmitting(false);
  }
  const unanswered = stage.questions.filter((q) => !isAnswered(a.answers[q.id])).length;
  const ask = () => { void a.flush(); dialog.current?.showModal(); };
  const textTask = stage.key === "WRITING_2" || stage.key === "WRITING_3";
  const linear = stage.section === "LISTENING" || stage.section === "SPEAKING";
  const props: StageProps = { state, stage, a, practice, volume, onClock: setClock, onSubmit: () => void submit(false), registerFinal };
  const View = stage.section === "READING" ? Reading : stage.section === "LISTENING" ? Listening : stage.section === "SPEAKING" ? Speaking : stage.key === "WRITING_1" ? BuildSentences : TextTask;
  return (
    <div className="flex h-dvh flex-col">
      <header className="flex h-14 shrink-0 items-center gap-5 border-b border-line px-6">
        <p className="font-semibold">{stage.label}<span className="font-normal text-muted"> · {stage.moduleLabel}</span></p>
        <p className="hidden text-sm text-muted lg:block">Mock Test {String(state.attempt.testNumber).padStart(2, "0")}{practice && ", Practice Mode"}</p>
        <div className="ml-auto flex items-center gap-5">
          <span role="status" className={`text-sm ${a.saveState === "error" ? "text-bad" : "text-muted"}`}>{a.saveState === "saving" ? "Saving…" : a.saveState === "error" ? "Not saved, retrying" : linear ? "" : "Saved"}</span>
          {linear && <label className="flex items-center gap-2 text-sm text-muted">Volume<input type="range" min={0.1} max={1} step={0.05} value={volume} onChange={(e) => setVolume(Number(e.target.value))} className="w-24 accent-accent" /></label>}
          <Timer deadlineAt={clock.deadlineAt} pausedUntil={clock.pausedUntil} startedAt={stage.startedAt!} serverNow={stage.serverNow} durationSec={stage.durationSec} onExpire={() => void submit(true)} />
          {(!linear || practice) && <button className="btn btn-main" onClick={ask}>{textTask ? "Submit task" : "Submit module"}</button>}
          {practice && <a className="btn btn-text" href="/">Exit</a>}
        </div>
      </header>
      {error && <p role="alert" className="bg-bad-tint px-6 py-2 text-bad">{error}</p>}
      {submitting ? <p role="status" className="flex-1 p-10 text-muted">Submitting your answers…</p> : <View {...props} />}
      <dialog ref={dialog} className="w-[26rem] max-w-[calc(100vw-2rem)] rounded-lg p-6">
        <h2>Submit {stage.moduleLabel}?</h2>
        <p className="mt-2">{unanswered ? `${unanswered} of ${stage.questions.length} ${stage.questions.length === 1 ? "task" : "questions"} ${unanswered === 1 ? "is" : "are"} unanswered. ` : ""}You cannot return to this part after you submit it.</p>
        <div className="mt-6 flex justify-end gap-2"><button className="btn btn-line" onClick={() => dialog.current?.close()}>Keep working</button><button className="btn btn-main" onClick={() => void submit(false)}>Submit</button></div>
      </dialog>
    </div>
  );
}
