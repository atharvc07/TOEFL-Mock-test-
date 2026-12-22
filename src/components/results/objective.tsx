import type { Report, ReportItem } from "@/lib/report";
import { pct, routeName } from "@/lib/format";
import { TASK_LABEL } from "@/lib/types";

export function AdaptiveSummary({ s }: { s: Report["sections"][number] }) {
  const d = s.detail;
  if (!d) return null;
  return (
    <table className="tbl"><tbody>
      <tr><th scope="row" className="w-64">Module 1 accuracy</th><td>{d.module1.correct} of {d.module1.total} ({pct(d.module1.accuracy)})</td></tr>
      <tr><th scope="row">Selected route</th><td>{routeName(d.route)}. {d.forced ? "You chose this route in Practice Mode." : `Weighted Module 1 result ${pct(d.module1.adjusted)}, threshold ${pct(d.threshold)}.`}</td></tr>
      <tr><th scope="row">Module 2 accuracy</th><td>{d.module2.correct} of {d.module2.total} ({pct(d.module2.accuracy)})</td></tr>
      <tr><th scope="row">Raw number correct</th><td>{s.rawCorrect} of {s.rawTotal} ({pct(s.accuracy)})</td></tr>
      <tr><th scope="row">Difficulty-adjusted practice score</th><td>{pct(s.adjusted)}</td></tr>
      <tr><th scope="row">AI-estimated TOEFL band</th><td className="font-semibold">{s.band?.toFixed(1)}{d.route === "LOWER" && <span className="font-normal text-muted"> (the lower route reaches 4.5 at most)</span>}</td></tr>
    </tbody></table>
  );
}
export function TaskTable({ tasks }: { tasks: Report["tasks"] }) {
  return <table className="tbl"><thead><tr><th scope="col" className="w-64">Task</th><th scope="col">Correct</th><th scope="col">Accuracy</th></tr></thead><tbody>{tasks.map((t) => <tr key={t.taskType}><td>{t.label}</td><td>{t.correct} of {t.total}</td><td>{pct(t.correct / t.total)}</td></tr>)}</tbody></table>;
}
function Source({ item, attemptId }: { item: ReportItem; attemptId: string }) {
  const st = item.stimulus;
  return (
    <details><summary className="text-accent">{item.hasAudio ? "Recording and transcript" : "Passage"}</summary>
      <div className="mt-2 max-h-96 overflow-y-auto rounded-md bg-wash p-4">
        {item.hasAudio && <audio controls preload="none" src={`/api/attempts/${attemptId}/audio/${item.stimulusId}`} className="mb-3 h-9" />}
        {item.transcript?.map((t, i) => <p key={i} className="mb-1">{t.speaker && <strong className="font-medium">{t.speaker}: </strong>}{t.text}</p>)}
        {st.text && <p className="prose-text">{st.text}</p>}
      </div>
    </details>
  );
}
/** Mistakes grouped by passage or recording, so each source is shown once. */
export function Review({ items, attemptId }: { items: ReportItem[]; attemptId: string }) {
  const wrong = items.filter((i) => !i.isCorrect);
  if (!wrong.length) return <p>No mistakes in this section.</p>;
  const groups = [...new Set(wrong.map((i) => i.stimulusId))].map((id) => wrong.filter((i) => i.stimulusId === id));
  return (
    <details><summary className="font-medium text-accent">Mistakes and explanations ({wrong.length})</summary>
      <div className="mt-4 space-y-8">{groups.map((g) => (
        <section key={g[0].stimulusId}>
          <h4 className="font-medium">{TASK_LABEL[g[0].taskType]}{g[0].stimulus.title && `: ${g[0].stimulus.title}`} <span className="font-normal text-muted">Module {g[0].module}</span></h4>
          {g[0].taskType === "COMPLETE_WORDS" ? (
            <table className="tbl mt-2 max-w-md"><thead><tr><th scope="col">Your word</th><th scope="col">Correct word</th></tr></thead><tbody>{g.map((i) => <tr key={i.id}><td className="text-bad">{i.yours || "Not answered"}</td><td>{i.correct}</td></tr>)}</tbody></table>
          ) : <>
            {g[0].taskType !== "RESPOND" && <div className="mt-1"><Source item={g[0]} attemptId={attemptId} /></div>}
            <ul className="mt-3 space-y-5">{g.map((i) => (
              <li key={i.id}>
                <p className="font-medium">{i.taskType === "RESPOND" ? `“${i.prompt}”` : i.prompt}</p>
                <p className="mt-1"><span className="text-muted">Your answer: </span><span className="text-bad">{i.yours || "Not answered"}</span></p>
                <p><span className="text-muted">Correct answer: </span>{i.correct}</p>
                <p className="mt-1 max-w-prose">{i.explanation}</p>
              </li>))}</ul>
          </>}
        </section>))}</div>
    </details>
  );
}
