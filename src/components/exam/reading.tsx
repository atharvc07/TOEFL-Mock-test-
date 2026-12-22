"use client";
import { useEffect, useRef, useState } from "react";
import type { PublicStimulus } from "@/lib/types";
import { act } from "./api";
import type { StageProps } from "./exam-client";
import { Options } from "./options";
import { PracticeCheck } from "./practice-check";
import { QuestionNav } from "./question-nav";
import { isAnswered, type Answers } from "./use-answers";

export function Reading({ state, stage, a, practice }: StageProps) {
  const { questions, stimuli } = stage;
  const [index, setIndex] = useState(Math.min(stage.cursor, questions.length - 1));
  const q = questions[index];
  const s = stimuli.find((x) => x.id === q.stimulusId)!;
  const group = questions.filter((x) => x.stimulusId === s.id);
  const left = useRef<HTMLDivElement>(null);
  const { focusQuestion } = a;
  useEffect(() => { focusQuestion(q.id); }, [q.id, focusQuestion]);
  useEffect(() => { left.current?.scrollTo(0, 0); }, [s.id]);
  function go(i: number) {
    setIndex(i);
    act(state.attempt.id, { type: "cursor", stage: stage.key, cursor: i }).catch(() => {});
    if (questions[i].taskType === "COMPLETE_WORDS") requestAnimationFrame(() => document.getElementById(`gap-${questions[i].id}`)?.focus());
  }
  const groupEnd = questions.indexOf(group[group.length - 1]);
  const words = s.taskType === "COMPLETE_WORDS";
  const prev = words ? questions.indexOf(group[0]) - 1 : index - 1;
  const next = words ? groupEnd + 1 : index + 1;
  return (
    <>
      <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-2">
        <div ref={left} tabIndex={0} aria-label="Passage" className="min-h-0 overflow-y-auto border-line px-8 py-7 md:border-r">
          {words ? <WordsPassage s={s} a={a} active={q.id} onFocus={(id) => { focusQuestion(id); setIndex(questions.findIndex((x) => x.id === id)); }} /> : <Passage s={s} />}
        </div>
        <div className="min-h-0 overflow-y-auto px-8 py-7">
          <p className="mb-4 text-sm text-muted">{words ? `Questions ${questions.indexOf(group[0]) + 1} to ${groupEnd + 1}` : `Question ${index + 1}`} of {questions.length}</p>
          {words ? (
            <div className="max-w-prose space-y-3">
              <h2>Complete the words</h2>
              <p>Type the missing letters of each word in the paragraph. The number of underscores shows how many letters are missing. Spelling must be exact.</p>
              <p className="text-muted">{group.filter((x) => isAnswered(a.answers[x.id])).length} of {group.length} words filled in. Press Tab to move to the next word.</p>
              {practice && <PracticeCheck key={q.id} attemptId={state.attempt.id} stage={stage.key} questionId={q.id} a={a} label={`Check word ${index + 1}`} />}
            </div>
          ) : (
            <div key={q.id} className="max-w-prose">
              <Options q={q} value={(a.answers[q.id] as string) ?? null} onChange={(v) => a.setAnswer(q.id, v)} />
              {practice && <PracticeCheck attemptId={state.attempt.id} stage={stage.key} questionId={q.id} a={a} />}
            </div>
          )}
          <div className="mt-8 flex gap-2">
            <button className="btn btn-line" disabled={prev < 0} onClick={() => go(prev)}>Back</button>
            <button className="btn btn-main" disabled={next >= questions.length} onClick={() => go(next)}>Next</button>
          </div>
        </div>
      </div>
      <QuestionNav total={questions.length} current={index} answered={questions.map((x) => isAnswered(a.answers[x.id]))} onGo={go} />
    </>
  );
}

function Passage({ s }: { s: PublicStimulus }) {
  if (s.taskType === "DAILY_LIFE") return (
    <article className="panel max-w-prose p-6"><p className="text-sm text-muted first-letter:uppercase">{s.kind}</p><h2 className="mt-0.5 mb-3">{s.title}</h2><p className="prose-text">{s.text}</p></article>
  );
  return <article><h2 className="mb-4">{s.title}</h2>{s.text!.split(/\n\n+/).map((p, i) => <p key={i} className="prose-text mb-4">{p}</p>)}</article>;
}

function WordsPassage({ s, a, active, onFocus }: { s: PublicStimulus; a: Answers; active: string; onFocus: (id: string) => void }) {
  return (
    <article><h2 className="mb-4">{s.title}</h2>
      <p className="max-w-[62ch] leading-[2.3]">
        {s.tokens!.map((t, i) => t.t === "text" ? <span key={i}>{t.v}</span> : (
          <span key={i} className="whitespace-nowrap">
            <span className={active === t.questionId ? "font-semibold" : ""}>{t.shown}</span>
            <input id={`gap-${t.questionId}`} aria-label={`Missing ${t.length} letters after ${t.shown}`} maxLength={t.length} autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
              value={(a.answers[t.questionId] as string) ?? ""} placeholder={"_".repeat(t.length)} onFocus={() => onFocus(t.questionId)}
              onChange={(e) => a.setAnswer(t.questionId, e.target.value.replace(/[^A-Za-z]/g, "").toLowerCase())}
              style={{ width: `calc(${t.length}ch + .55rem)` }}
              className="mx-px rounded border border-[#b9c3bd] bg-white px-1 py-0.5 font-mono text-[.95em] leading-tight tracking-normal placeholder:text-[#7d8882] focus:border-accent" />
          </span>
        ))}
      </p>
    </article>
  );
}
