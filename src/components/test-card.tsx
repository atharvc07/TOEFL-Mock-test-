import type { Dashboard } from "@/lib/analytics";
import { band, shortDate } from "@/lib/format";
import { TestActions } from "./test-actions";

type Card = Dashboard["cards"][number];
export function TestCard({ card: c, topics = false }: { card: Card; topics?: boolean }) {
  return (
    <article className="panel flex flex-col p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3>Test {String(c.number).padStart(2, "0")}</h3>
        <span className={`text-sm ${c.status === "Completed" ? "text-accent" : c.status === "In progress" ? "text-warn" : "text-muted"}`}>{c.status}</span>
      </div>
      <p className="mt-0.5 text-muted">{c.title}</p>
      {topics && <p className="mt-2 text-sm text-muted">{c.topics.join(", ")}</p>}
      <dl className="mt-3 mb-4 grid grid-cols-4 gap-2 text-sm">
        {([["Latest", band(c.latest)], ["Best", band(c.best)], ["Attempts", c.attempts], ["Last", c.lastAttempt ? shortDate(c.lastAttempt).replace(/ \d{4}$/, "") : "–"]] as const).map(([k, v]) => (
          <div key={k}><dt className="text-muted">{k}</dt><dd className="font-medium tabular-nums">{v}</dd></div>
        ))}
      </dl>
      <div className="mt-auto"><TestActions {...c} /></div>
    </article>
  );
}
