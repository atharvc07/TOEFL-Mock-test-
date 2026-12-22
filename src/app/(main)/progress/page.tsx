import Link from "next/link";
import { ScoreChart } from "@/components/progress-charts";
import { getProgress } from "@/lib/analytics";
import { band, pct, routeName, shortDate } from "@/lib/format";

export const dynamic = "force-dynamic";
const KEYS = ["reading", "listening", "writing", "speaking"] as const;

export default async function ProgressPage() {
  const p = await getProgress();
  const strict = p.history.filter((h) => h.mode === "STRICT");
  const points = (k: (typeof KEYS)[number] | "overall") => strict.map((h) => ({ label: `T${h.test}${h.attempt > 1 ? ` #${h.attempt}` : ""}`, date: h.date, value: h[k] }));
  if (!p.history.length) return (
    <div><h1>Progress</h1><p className="mt-2 max-w-prose text-muted">Score charts, task accuracy and recurring weaknesses appear here after your first completed test.</p><Link href="/tests" className="btn btn-main mt-5">Choose a test</Link></div>
  );
  return (
    <div className="space-y-10">
      <div><h1>Progress</h1><p className="mt-1 text-muted">AI-estimated TOEFL practice scores. Charts show Strict Exam Mode attempts only.</p></div>
      <section className="space-y-8">
        <ScoreChart title="Overall" points={points("overall")} target={p.targets.overall} tall />
        <div className="grid gap-x-10 gap-y-8 md:grid-cols-2">{KEYS.map((k) => <ScoreChart key={k} title={k[0].toUpperCase() + k.slice(1)} points={points(k)} target={p.targets[k]} />)}</div>
      </section>
      <section>
        <h2>Recurring weaknesses</h2>
        <p className="mt-1 text-muted">From your {p.history.length === 1 ? "one completed attempt" : `last ${Math.min(6, p.history.length)} completed attempts`}, practice included.</p>
        {p.weaknesses.length === 0 ? <p className="mt-3">No recurring weakness found.</p> : (
          <table className="tbl mt-3"><thead><tr><th scope="col">Weakness</th><th scope="col">Area</th><th scope="col">Evidence</th><th scope="col">What to practise</th></tr></thead>
            <tbody>{p.weaknesses.slice(0, 10).map((w) => <tr key={w.area + w.key}><td className="font-medium">{w.label}</td><td>{w.area}</td><td className="whitespace-nowrap">{w.evidence}</td><td>{w.advice}</td></tr>)}</tbody></table>
        )}
      </section>
      {p.tasks.length > 0 && <section>
        <h2>Accuracy by task</h2>
        <table className="tbl mt-3"><thead><tr><th scope="col">Task</th><th scope="col">Correct</th><th scope="col">Accuracy</th></tr></thead>
          <tbody>{p.tasks.map((t) => <tr key={t.label}><td>{t.label}</td><td>{t.ok} of {t.n}</td><td>{pct(t.ok / t.n)}</td></tr>)}</tbody></table>
      </section>}
      <section>
        <h2>All attempts</h2>
        <div className="overflow-x-auto"><table className="tbl mt-3">
          <thead><tr>{["Test", "Attempt", "Mode", "Date", "Reading", "Listening", "Writing", "Speaking", "Overall", ""].map((h, i) => <th scope="col" key={i}>{h}</th>)}</tr></thead>
          <tbody>{[...p.history].reverse().map((h) => (
            <tr key={h.id}><td>{String(h.test).padStart(2, "0")}</td><td>{h.attempt}</td><td>{h.mode === "STRICT" ? "Strict" : "Practice"}</td><td className="whitespace-nowrap">{shortDate(h.date)}</td>
              <td>{band(h.reading)} <span className="text-muted">{h.readingRoute && routeName(h.readingRoute)}</span></td><td>{band(h.listening)} <span className="text-muted">{h.listeningRoute && routeName(h.listeningRoute)}</span></td>
              <td>{band(h.writing)}</td><td>{band(h.speaking)}</td><td className="font-semibold">{band(h.overall)}</td><td><Link className="text-accent hover:underline" href={`/results/${h.id}`}>Report</Link></td></tr>
          ))}</tbody></table></div>
      </section>
    </div>
  );
}
