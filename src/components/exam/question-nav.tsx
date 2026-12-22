"use client";
export function QuestionNav({ total, current, answered, onGo }: { total: number; current: number; answered: boolean[]; onGo: (i: number) => void }) {
  const left = answered.filter((x) => !x).length;
  return (
    <div className="flex items-center gap-4 border-t border-line px-6 py-2.5">
      <nav aria-label="Questions" className="flex flex-1 flex-wrap gap-1">
        {Array.from({ length: total }, (_, i) => (
          <button key={i} onClick={() => onGo(i)} aria-current={i === current ? "step" : undefined} aria-label={`Question ${i + 1}, ${answered[i] ? "answered" : "not answered"}`}
            className={`h-7 min-w-7 rounded border px-1 text-sm tabular-nums ${answered[i] ? "border-accent bg-accent text-white" : "border-[#b9c3bd] bg-white"} ${i === current ? "ring-2 ring-ink ring-offset-1" : ""}`}>{i + 1}</button>
        ))}
      </nav>
      <p className="text-sm whitespace-nowrap text-muted">{left ? `${left} unanswered` : "All answered"}</p>
    </div>
  );
}
