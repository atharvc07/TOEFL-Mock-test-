"use client";
import { useEffect, useState } from "react";
import { act } from "./api";
import type { StageProps } from "./exam-client";
import { PracticeCheck } from "./practice-check";
import { QuestionNav } from "./question-nav";
import { SentenceBuilder } from "./sentence-builder";
import { isAnswered } from "./use-answers";

export function BuildSentences({ state, stage, a, practice }: StageProps) {
  const [index, setIndex] = useState(Math.min(stage.cursor, stage.questions.length - 1));
  const q = stage.questions[index];
  const s = stage.stimuli.find((x) => x.id === q.stimulusId)!;
  const { focusQuestion } = a;
  useEffect(() => { focusQuestion(q.id); }, [q.id, focusQuestion]);
  const go = (i: number) => { setIndex(i); act(state.attempt.id, { type: "cursor", stage: stage.key, cursor: i }).catch(() => {}); };
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-6 py-10">
          <p className="text-sm text-muted">Question {index + 1} of {stage.questions.length}</p>
          <h2 className="mt-1">Put the words in order to make a correct reply</h2>
          <p className="mt-6 rounded-md bg-wash px-4 py-3">{s.context}</p>
          <SentenceBuilder key={q.id} q={q} value={(a.answers[q.id] as string[]) ?? []} onChange={(v) => a.setAnswer(q.id, v)} />
          {practice && <PracticeCheck key={`c${q.id}`} attemptId={state.attempt.id} stage={stage.key} questionId={q.id} a={a} />}
          <div className="mt-8 flex gap-2"><button className="btn btn-line" disabled={index === 0} onClick={() => go(index - 1)}>Back</button><button className="btn btn-main" disabled={index === stage.questions.length - 1} onClick={() => go(index + 1)}>Next</button></div>
        </div>
      </div>
      <QuestionNav total={stage.questions.length} current={index} answered={stage.questions.map((x) => isAnswered(a.answers[x.id]))} onGo={go} />
    </>
  );
}

const count = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);
export function TextTask({ state, stage, a, practice }: StageProps) {
  const q = stage.questions[0], s = stage.stimuli[0];
  const v = (a.answers[q.id] as { subject?: string; text: string } | null) ?? { subject: "", text: "" };
  const email = q.taskType === "EMAIL";
  const { focusQuestion } = a;
  useEffect(() => { focusQuestion(q.id); }, [q.id, focusQuestion]);
  const words = count(v.text);
  const set = (x: Partial<typeof v>) => a.setAnswer(q.id, { ...(email ? { subject: v.subject ?? "" } : {}), text: v.text, ...x });
  const plain = { autoComplete: "off", autoCorrect: "off", spellCheck: false } as const;
  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-2">
      <div tabIndex={0} aria-label="Task" className="min-h-0 overflow-y-auto border-line px-8 py-7 md:border-r">
        {email ? (
          <div className="max-w-prose"><h2>Write an email</h2><p className="mt-4">{s.situation}</p><p className="mt-5">Write to {s.to}. In your email:</p><ul className="mt-2 list-disc space-y-1 pl-5">{s.requirements!.map((r) => <li key={r}>{r}</li>)}</ul><p className="mt-5 text-muted">Write as much as you can in complete sentences.</p></div>
        ) : (
          <div className="max-w-prose"><h2>Write for an academic discussion</h2><p className="mt-2 text-muted">Your class is {s.course}. Read the professor&apos;s question and two replies, then write your own. Give your opinion, support it, and add a new point. Aim for at least 100 words.</p>
            <div className="mt-6 space-y-5"><section><h3>{s.professor!.name}</h3><p className="mt-1">{s.professor!.text}</p></section>{s.students!.map((x) => <section key={x.name} className="border-l-2 border-line pl-4"><h3>{x.name}</h3><p className="mt-1">{x.text}</p></section>)}</div></div>
        )}
      </div>
      <div className="flex min-h-0 flex-col overflow-y-auto px-8 py-7">
        {email && <><label className="flex items-center gap-3"><span className="w-16 text-muted">To</span><input className="field bg-wash!" readOnly value={s.to} /></label>
          <label className="mt-2 flex items-center gap-3"><span className="w-16 text-muted">Subject</span><input className="field" maxLength={200} {...plain} value={v.subject ?? ""} onChange={(e) => set({ subject: e.target.value })} /></label></>}
        <textarea aria-label={email ? "Email text" : "Your response"} className="field mt-3 min-h-72 flex-1 resize-none p-4! leading-relaxed" {...plain} value={v.text} onChange={(e) => set({ text: e.target.value })} />
        <p className="mt-2 text-sm text-muted" aria-live="off"><span className={!email && words >= 100 ? "font-medium text-accent" : "font-medium text-ink"}>{words} words</span>{!email && " (at least 100 recommended)"}</p>
        {practice && <PracticeCheck attemptId={state.attempt.id} stage={stage.key} questionId={q.id} a={a} label="Show a sample response" />}
      </div>
    </div>
  );
}
