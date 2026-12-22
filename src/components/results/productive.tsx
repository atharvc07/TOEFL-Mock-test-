import type { Report } from "@/lib/report";
import { band, pct } from "@/lib/format";
import { TASK_LABEL, type TaskType } from "@/lib/types";
import type { Alignment } from "@/lib/speech/align";

type Eval = Report["evals"][number];
const CRITERIA: Record<string, string> = {
  taskCompletion: "Task completion", grammar: "Grammar", vocabulary: "Vocabulary", organisation: "Organisation", clarity: "Clarity", coherence: "Coherence", development: "Development",
  relevance: "Relevance", completeness: "Completeness", naturalness: "Natural speech", fluency: "Fluency",
};
function Bullets({ title, items }: { title: string; items?: string[] }) {
  return items?.length ? <div><h4 className="font-medium">{title}</h4><ul className="mt-1 list-disc space-y-1 pl-5">{items.map((x) => <li key={x}>{x}</li>)}</ul></div> : null;
}
function Criteria({ c }: { c?: Record<string, number> }) {
  return c ? <dl className="flex flex-wrap gap-x-7 gap-y-2">{Object.entries(c).map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{CRITERIA[k] ?? k}</dt><dd className="font-semibold">{v.toFixed(1)}</dd></div>)}</dl> : null;
}
function Grammar({ e }: { e: Eval }) {
  const g = e.result.grammarIssues as { original: string; correction: string; explanation: string }[] | undefined;
  return g?.length ? <div><h4 className="font-medium">Grammar feedback</h4><table className="tbl mt-1"><thead><tr><th scope="col">You wrote or said</th><th scope="col">Correction</th><th scope="col">Why</th></tr></thead><tbody>{g.map((x, i) => <tr key={i}><td className="text-bad">{x.original}</td><td>{x.correction}</td><td>{x.explanation}</td></tr>)}</tbody></table></div> : null;
}

export function WritingReport({ r }: { r: Report }) {
  const s = r.sections.find((x) => x.section === "WRITING")!;
  const build = r.items.filter((i) => i.taskType === "BUILD_SENTENCE");
  return (
    <div className="space-y-8">
      <table className="tbl"><tbody>
        <tr><th scope="row" className="w-64">Build a Sentence</th><td>{band(s.detail?.tasks.BUILD_SENTENCE)} ({build.filter((b) => b.isCorrect).length} of {build.length} correct)</td></tr>
        <tr><th scope="row">Write an Email</th><td>{band(s.detail?.tasks.EMAIL)}</td></tr>
        <tr><th scope="row">Academic Discussion</th><td>{band(s.detail?.tasks.DISCUSSION)}</td></tr>
      </tbody></table>
      {build.length > 0 && <details><summary className="font-medium text-accent">Build a Sentence answers</summary><ol className="mt-3 list-decimal space-y-3 pl-6">{build.map((b) => <li key={b.id}><p className="text-muted">{b.prompt}</p><p className={b.isCorrect ? "text-accent" : "text-bad"}>{b.isCorrect ? "Correct: " : "Your answer: "}{b.isCorrect ? b.correct : b.yours || "Not answered"}</p>{!b.isCorrect && <><p><span className="text-muted">Correct answer: </span>{b.correct}</p><p>{b.explanation}</p></>}</li>)}</ol></details>}
      {r.writing.map((w) => {
        const e = r.evals.find((x) => x.questionId === w.questionId);
        const item = r.items.find((i) => i.id === w.questionId);
        return (
          <section key={w.questionId} className="space-y-4 border-t border-line pt-6">
            <h3>{TASK_LABEL[w.taskType as TaskType]} <span className="font-normal text-muted">{e ? `${band(e.band)} of 6.0` : "not evaluated yet"} · {w.words} words</span></h3>
            {e && <><Criteria c={e.result.criteria} />{(e.result.limits as string[] | undefined)?.map((l) => <p key={l} className="text-warn">{l}</p>)}<p className="max-w-prose">{e.result.feedback}</p></>}
            <div className="grid gap-5 md:grid-cols-2">
              <div><h4 className="mb-1 font-medium">Your original answer</h4><div className="prose-text rounded-md bg-wash p-4">{w.taskType === "EMAIL" && <p className="mb-2 text-muted">Subject: {w.subject || "(empty)"}</p>}{w.text || "(blank)"}</div></div>
              {w.corrected && <div><h4 className="mb-1 font-medium">Corrected version</h4><div className="prose-text rounded-md bg-tint p-4">{w.corrected}</div></div>}
            </div>
            {e && <><div className="grid gap-5 md:grid-cols-3"><Bullets title="Strengths" items={e.result.strengths} /><Bullets title="Weaknesses" items={e.result.weaknesses} /><Bullets title="Suggested improvements" items={e.result.suggestions} /></div><Grammar e={e} /></>}
            {(w.improved || item?.sample) && <details><summary className="font-medium text-accent">{w.improved ? "Improved sample response" : "Sample response"}</summary><p className="prose-text mt-2 rounded-md bg-wash p-4">{w.improved ?? item!.sample}</p></details>}
          </section>);
      })}
    </div>
  );
}

function Repeated({ al }: { al: Alignment }) {
  const note = [
    al.missing.length && `Missing: ${al.missing.join(", ")}`, al.substituted.length && `Changed: ${al.substituted.map((s) => `${s.expected} → ${s.heard}`).join(", ")}`,
    al.added.length && `Added: ${al.added.join(", ")}`, al.moved.length && `Wrong position: ${al.moved.join(", ")}`,
  ].filter(Boolean);
  return <p className={note.length ? "" : "text-accent"}>{note.length ? note.join(". ") + "." : "Every word repeated."}</p>;
}
export function SpeakingReport({ r }: { r: Report }) {
  const s = r.sections.find((x) => x.section === "SPEAKING")!;
  const interview = r.evals.find((e) => e.questionId === "INTERVIEW");
  const items = r.items.filter((i) => i.section === "SPEAKING");
  return (
    <div className="space-y-8">
      {s.detail?.basis !== "AUDIO_AND_TRANSCRIPT" && r.recordings.length > 0 && <p className="rounded-md bg-warn-tint px-4 py-3">This assessment is transcript-based and incomplete. Pronunciation was not assessed, because no audio evaluation provider is configured. Timing figures are measured from your recordings.</p>}
      <table className="tbl"><tbody>
        <tr><th scope="row" className="w-64">Listen and Repeat</th><td>{band(s.detail?.tasks.REPEAT)}{s.accuracy !== null && ` (${pct(s.accuracy)} of words repeated)`}</td></tr>
        <tr><th scope="row">Take an Interview</th><td>{band(s.detail?.tasks.INTERVIEW)}</td></tr>
      </tbody></table>
      {interview && <section className="space-y-4"><h3>Interview feedback</h3><p className="max-w-prose">{interview.result.feedback}</p><div className="grid gap-5 md:grid-cols-3"><Bullets title="Strengths" items={interview.result.strengths} /><Bullets title="Weaknesses" items={interview.result.weaknesses} /><Bullets title="Suggested improvements" items={interview.result.suggestions} /></div><Grammar e={interview} /></section>}
      <section><h3>Your recordings</h3>
        <ol className="mt-3 divide-y divide-line">{items.map((i) => {
          const rec = r.recordings.find((x) => x.questionId === i.id);
          const e = r.evals.find((x) => x.questionId === i.id), audio = r.evals.find((x) => x.questionId === `${i.id}#audio`);
          const n = items.filter((x) => x.taskType === i.taskType).indexOf(i) + 1;
          const answer = i.taskType === "INTERVIEW" ? (interview?.result.answers as { number: number; feedback: string; betterVersion: string; criteria: Record<string, number> }[] | undefined)?.find((x) => x.number === n) : undefined;
          const ac = rec?.acoustics;
          const words = rec?.transcript?.split(/\s+/).filter(Boolean).length ?? 0;
          return (
            <li key={i.id} className="space-y-2 py-5">
              <p className="font-medium">{TASK_LABEL[i.taskType]} {n}{i.taskType === "INTERVIEW" ? `: ${i.prompt}` : `: ${i.transcript?.[0].text ?? ""}`}</p>
              {rec ? <audio controls preload="none" src={`/api/attempts/${r.id}/recordings/${i.id}`} className="h-9" /> : <p className="text-muted">No recording was saved.</p>}
              {rec?.transcript != null && <p><span className="text-muted">Transcript: </span>{rec.transcript || "(no speech detected)"}</p>}
              {e?.basis === "WORD_MATCH" && rec && <Repeated al={e.result.alignment} />}
              {i.taskType === "INTERVIEW" && ac?.hasSpeech && <p className="text-muted">{Math.round((words / (ac.speechSec + ac.pauseSec)) * 60)} words per minute, {ac.pauseCount} pauses over half a second, longest {ac.longestPauseSec.toFixed(1)} s, started after {ac.startDelaySec.toFixed(1)} s</p>}
              {audio && <p><span className="font-medium">Pronunciation {audio.result.pronunciation.toFixed(1)}, intelligibility {audio.result.intelligibility.toFixed(1)}.</span> {audio.result.comment} {(audio.result.issues as { word: string; problem: string; advice: string }[]).map((x) => `${x.word}: ${x.problem} ${x.advice}`).join(" ")}</p>}
              {answer && <><Criteria c={answer.criteria} /><p className="max-w-prose">{answer.feedback}</p><details><summary className="text-accent">A stronger version</summary><p className="prose-text mt-2 rounded-md bg-wash p-4">{answer.betterVersion}</p></details></>}
            </li>);
        })}</ol>
      </section>
    </div>
  );
}
