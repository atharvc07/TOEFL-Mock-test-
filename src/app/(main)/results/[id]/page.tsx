import Link from "next/link";
import { notFound } from "next/navigation";
import { EvaluationStatus } from "@/components/results/evaluation-status";
import { AdaptiveSummary, Review, TaskTable } from "@/components/results/objective";
import { SpeakingReport, WritingReport } from "@/components/results/productive";
import { AppError } from "@/lib/errors";
import { band, shortDate } from "@/lib/format";
import { getReport } from "@/lib/report";

export const dynamic = "force-dynamic";
export default async function ResultsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await getReport(id).catch((e) => { if (e instanceof AppError && e.status === 404) return null; throw e; });
  if (!r) notFound();
  if (r.status !== "COMPLETED") return (
    <div><h1>Mock Test {String(r.testNumber).padStart(2, "0")}</h1><p className="mt-2 text-muted">{r.status === "IN_PROGRESS" ? "This attempt is still in progress. The report opens when every section is submitted." : "This attempt was abandoned."}</p>{r.status === "IN_PROGRESS" && <Link className="btn btn-main mt-5" href={`/exam/${id}`}>Resume test</Link>}</div>
  );
  return (
    <div className="space-y-12">
      <section className="space-y-6">
        <div>
          <h1>Mock Test {String(r.testNumber).padStart(2, "0")}: {r.title}</h1>
          <p className="mt-1 text-muted">Attempt {r.number}, {r.mode === "STRICT" ? "Strict Exam Mode" : "Practice Mode"}, {shortDate(r.completedAt)}{r.autoSubmitted.length > 0 && `. ${r.autoSubmitted.length} ${r.autoSubmitted.length === 1 ? "part was" : "parts were"} submitted when time ran out`}{r.focusLosses > 0 && `. You left the exam window ${r.focusLosses} ${r.focusLosses === 1 ? "time" : "times"}`}.</p>
        </div>
        <EvaluationStatus report={{ id: r.id, job: r.job, pending: r.pending, ai: r.ai, stt: r.stt, sections: r.sections, recordings: r.recordings }} />
        <div>
          <p className="text-muted">AI-estimated TOEFL practice score</p>
          <dl className="mt-3 flex flex-wrap gap-x-12 gap-y-5">
            {r.sections.map((s) => <div key={s.section}><dt>{s.label}</dt><dd className="text-3xl font-semibold tabular-nums">{band(s.band)}<span className="text-base font-normal text-muted"> / 6.0</span></dd>{s.status === "TRANSCRIPT_ONLY" && <dd className="text-sm text-warn">Pronunciation not assessed</dd>}{s.band === null && <dd className="text-sm text-muted">Not evaluated</dd>}</div>)}
            {r.sections.length === 4 && <div className="border-l border-line pl-12"><dt>Overall</dt><dd className="text-3xl font-semibold text-accent tabular-nums">{band(r.overall)}<span className="text-base font-normal text-muted"> / 6.0</span></dd></div>}
          </dl>
          <p className="mt-4 text-sm text-muted">Not an official ETS score. The overall estimate is the mean of the four sections, rounded to the nearest half.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a className="btn btn-line" href={`/api/export?type=csv&attempt=${id}`}>Answers (CSV)</a><a className="btn btn-line" href={`/api/export?type=json&attempt=${id}`}>Full data (JSON)</a>
          {r.writing.length > 0 && <a className="btn btn-line" href={`/api/export?type=writing&attempt=${id}`}>Writing report</a>}
          {r.recordings.length > 0 && <a className="btn btn-line" href={`/api/export?type=audio&attempt=${id}`}>Recordings (ZIP)</a>}
        </div>
      </section>
      <section className="grid gap-8 md:grid-cols-2">
        <div><h2>Strengths</h2>{r.strengths.length ? <ul className="mt-3 list-disc space-y-1.5 pl-5">{r.strengths.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="mt-3 text-muted">No task reached 80% in this attempt.</p>}</div>
        <div><h2>Weaknesses</h2>{r.weaknesses.length ? <ul className="mt-3 list-disc space-y-1.5 pl-5">{r.weaknesses.slice(0, 6).map((w) => <li key={w.area + w.key}>{w.label} ({w.area.toLowerCase()}): {w.evidence}</li>)}</ul> : <p className="mt-3 text-muted">No clear weakness found.</p>}</div>
        <div className="md:col-span-2"><h2>Five recommended improvements</h2><ol className="mt-3 max-w-prose list-decimal space-y-1.5 pl-5">{r.tips.map((t) => <li key={t}>{t}</li>)}</ol></div>
      </section>
      {r.sections.map((s) => (
        <section key={s.section} className="space-y-6 border-t border-line pt-8">
          <h2>{s.label} <span className="font-normal text-muted">{band(s.band)} of 6.0</span></h2>
          {s.section === "WRITING" ? <WritingReport r={r} /> : s.section === "SPEAKING" ? <SpeakingReport r={r} /> : (
            <><AdaptiveSummary s={s} /><TaskTable tasks={r.tasks.filter((t) => t.section === s.section)} /><Review items={r.items.filter((i) => i.section === s.section)} attemptId={id} /></>
          )}
        </section>
      ))}
    </div>
  );
}
