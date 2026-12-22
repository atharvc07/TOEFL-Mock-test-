import { TestCard } from "@/components/test-card";
import { getDashboard } from "@/lib/analytics";
import { band } from "@/lib/format";

export const dynamic = "force-dynamic";
const NAMES = { reading: "Reading", listening: "Listening", writing: "Writing", speaking: "Speaking" } as const;

export default async function DashboardPage() {
  const d = await getDashboard();
  const sections = Object.entries(NAMES).map(([k, label]) => ({ label, ...d.section[k as keyof typeof NAMES] }));
  const gaps = [...sections].sort((a, b) => b.target - b.current - (a.target - a.current)).filter((s) => s.target > s.current).slice(0, 2);
  const overallNow = d.latest ?? d.profileOverall;
  return (
    <div className="space-y-10">
      <section>
        <h1>Progress towards {band(d.targetOverall)}</h1>
        <p className="mt-1 text-muted">
          {d.latest === null ? `Starting estimate ${band(d.profileOverall)} overall, from your own profile and not verified. It is replaced by your first completed test.` : "AI-estimated TOEFL practice scores from your Strict Exam Mode attempts."}
        </p>
        <div className="mt-6 grid gap-x-12 gap-y-8 lg:grid-cols-[1fr_1.6fr]">
          <dl className="grid grid-cols-3 content-start gap-x-4 gap-y-5">
            {([["Latest overall", band(d.latest)], ["Best overall", band(d.best)], ["Average overall", d.average === null ? "–" : d.average.toFixed(1)], ["Tests", d.total], ["Completed", d.completed], ["Remaining", d.remaining]] as const).map(([k, v]) => (
              <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="text-2xl font-semibold">{v}</dd></div>
            ))}
          </dl>
          <table className="tbl">
            <thead><tr><th scope="col">Section</th><th scope="col">Current</th><th scope="col" className="w-2/5">Progress</th><th scope="col">Best</th><th scope="col">Target</th></tr></thead>
            <tbody>
              {[...sections, { label: "Overall", current: overallNow, best: d.best, target: d.targetOverall, measured: d.latest !== null }].map((s) => (
                <tr key={s.label}>
                  <th scope="row" className="!text-ink">{s.label}{gaps.some((g) => g.label === s.label) && <span className="ml-2 rounded bg-warn-tint px-1.5 py-0.5 text-sm font-medium text-warn">Priority</span>}</th>
                  <td>{band(s.current)}{!s.measured && <span className="text-muted"> est.</span>}</td>
                  <td className="align-middle!"><div className="h-2 rounded bg-line" role="img" aria-label={`${band(s.current)} of ${band(s.target)}`}><div className="h-2 rounded bg-accent" style={{ width: `${Math.min(100, (s.current / s.target) * 100)}%` }} /></div></td>
                  <td>{band(s.best)}</td><td>{band(s.target)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {gaps.length > 0 && <p className="mt-5">Focus on <strong className="font-semibold">{gaps.map((g) => g.label).join(" and ")}</strong>: {gaps.length > 1 ? "these sections are" : "this section is"} furthest from your target.</p>}
      </section>
      <section>
        <h2>Mock tests</h2>
        {d.cards.length === 0
          ? <p className="mt-3 text-muted">No tests are loaded. Stop the app and run <code>npm run seed</code>.</p>
          : <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{d.cards.map((c) => <TestCard key={c.id} card={c} />)}</div>}
      </section>
    </div>
  );
}
