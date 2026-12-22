import { TestCard } from "@/components/test-card";
import { getDashboard } from "@/lib/analytics";

export const dynamic = "force-dynamic";
export default async function TestsPage() {
  const { cards } = await getDashboard();
  const groups = [[1, 5], [6, 10], [11, 15], [16, 20], [21, 25]] as const;
  return (
    <div className="space-y-10">
      <div><h1>Test library</h1><p className="mt-1 text-muted">Difficulty rises from Test 01 to Test 25. Each test holds a router module and two second-stage modules for Reading and for Listening.</p></div>
      {groups.map(([a, b]) => {
        const list = cards.filter((c) => c.number >= a && c.number <= b);
        return list.length > 0 && (
          <section key={a}>
            <h2>Tests {String(a).padStart(2, "0")} to {b}: {list[0].difficulty.toLowerCase()}</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{list.map((c) => <TestCard key={c.id} card={c} topics />)}</div>
          </section>
        );
      })}
    </div>
  );
}
