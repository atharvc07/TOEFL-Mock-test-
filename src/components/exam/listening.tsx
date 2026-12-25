"use client";
import { useEffect, useState } from "react";
import { act } from "./api";
import { AudioBar } from "./audio-bar";
import type { StageProps } from "./exam-client";
import { Options } from "./options";
import { PracticeCheck } from "./practice-check";
import { isAnswered } from "./use-answers";
import { usePlayer } from "./use-player";
import { TASK_LABEL } from "@/lib/types";

/** One recording, then its questions one at a time. Strict exams never go back. */
export function Listening(p: StageProps) {
  const { stage, a, state, practice } = p;
  const [index, setIndex] = useState(Math.min(stage.cursor, stage.questions.length - 1));
  const [heard, setHeard] = useState(() => new Set(Object.entries(stage.playbacks).filter(([, v]) => v.completed).map(([k]) => k)));
  const [finished, setFinished] = useState(stage.cursor >= stage.questions.length);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const q = stage.questions[index];
  const s = stage.stimuli.find((x) => x.id === q.stimulusId)!;
  const ready = heard.has(s.id);
  const last = index === stage.questions.length - 1;
  const { focusQuestion } = a;
  useEffect(() => { focusQuestion(ready && !finished ? q.id : null); }, [q.id, ready, finished, focusQuestion]);

  async function move(to: number) {
    setBusy(true); setError("");
    try {
      focusQuestion(null); // a question gets no more time once it is left
      await a.flush(false, true);
      await act(state.attempt.id, { type: "cursor", stage: stage.key, cursor: to });
      if (to >= stage.questions.length) setFinished(true); else { setIndex(to); setFinished(false); }
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }
  if (finished) return (
    <div className="mx-auto w-full max-w-xl flex-1 px-6 py-16"><h2>You have reached the end of this module</h2><p className="mt-2 text-muted">Submit the module to continue.</p>
      <div className="mt-6 flex gap-2">{practice && <button className="btn btn-line" onClick={() => move(stage.questions.length - 1)}>Back</button>}<button className="btn btn-main" onClick={p.onSubmit}>Submit module</button></div></div>
  );
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-2xl px-6 py-10">
        <p className="text-sm text-muted">{TASK_LABEL[s.taskType]} · Question {index + 1} of {stage.questions.length}</p>
        <h2 className="mt-1 mb-6">{s.setting}</h2>
        <Recording key={s.id} {...p} stimulusId={s.id} done={ready} onDone={() => setHeard((h) => new Set(h).add(s.id))} />
        {ready && (
          <div key={q.id} className="mt-6">
            <Options q={q} value={(a.answers[q.id] as string) ?? null} onChange={(v) => a.setAnswer(q.id, v, true)} />
            {practice && <PracticeCheck attemptId={state.attempt.id} stage={stage.key} questionId={q.id} a={a} />}
            {error && <p role="alert" className="mt-4 text-bad">{error}</p>}
            <div className="mt-8 flex gap-2">
              {practice && <button className="btn btn-line" disabled={index === 0 || busy} onClick={() => move(index - 1)}>Back</button>}
              <button className="btn btn-main" disabled={busy || (!practice && !isAnswered(a.answers[q.id]))} onClick={() => move(index + 1)}>{last ? "Finish" : "Next"}</button>
            </div>
            {!practice && <p className="mt-3 text-sm text-muted">You cannot return to a question after you continue.</p>}
          </div>
        )}
      </div>
    </div>
  );
}
function Recording({ state, stage, stimulusId, done, onDone, volume, practice, onClock }: StageProps & { stimulusId: string; done: boolean; onDone: () => void }) {
  const player = usePlayer(state.attempt.id, stage.key, stimulusId, volume, done, onDone, onClock);
  const { play } = player;
  useEffect(() => {
    if (done) return;
    const t = setTimeout(() => void play(), 900);
    return () => clearTimeout(t);
    // Starts once per recording; later volume changes must not start it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (done && !practice) return null;
  if (done && player.status !== "playing") return <button className="btn btn-line" onClick={() => void play()}>Play again</button>;
  return <AudioBar status={player.status} progress={player.progress} error={player.error} onPlay={() => void play()} />;
}
