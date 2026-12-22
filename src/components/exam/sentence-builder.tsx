"use client";
import { useRef, useState } from "react";
import type { PublicQuestion } from "@/lib/types";

/** Click a word to add or remove it, or drag it to any position. */
export function SentenceBuilder({ q, value, onChange }: { q: PublicQuestion; value: string[]; onChange: (v: string[]) => void }) {
  const [history, setHistory] = useState<string[][]>([]);
  const [over, setOver] = useState<number | null>(null);
  const drag = useRef<string | null>(null);
  const chunks = q.chunks!;
  const text = (id: string) => chunks.find((c) => c.id === id)!.text;
  const bank = chunks.filter((c) => !value.includes(c.id));
  const update = (v: string[]) => { if (v.join() === value.join()) return; setHistory((h) => [...h, value]); onChange(v); };
  function drop(at: number) {
    const id = drag.current;
    drag.current = null; setOver(null);
    if (!id) return;
    const from = value.indexOf(id);
    const rest = value.filter((x) => x !== id);
    const to = from >= 0 && from < at ? at - 1 : at;
    update([...rest.slice(0, to), id, ...rest.slice(to)]);
  }
  const chip = "rounded-md border border-[#b9c3bd] bg-white px-3 py-1.5 select-none hover:border-accent cursor-grab active:cursor-grabbing";
  const dragProps = (id: string) => ({ draggable: true, onDragStart: (e: React.DragEvent) => { drag.current = id; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", id); }, onDragEnd: () => { drag.current = null; setOver(null); } });
  const show = (t: string, i: number) => (i === 0 ? t[0].toUpperCase() + t.slice(1) : t);
  return (
    <div className="mt-6">
      <div data-testid="answer-area" aria-label="Your sentence" className="flex min-h-16 flex-wrap items-center gap-y-2 rounded-md border border-dashed border-[#9aa69f] p-3"
        onDragOver={(e) => { e.preventDefault(); if (e.target === e.currentTarget) setOver(value.length); }} onDrop={(e) => { e.preventDefault(); drop(over ?? value.length); }}>
        {value.length === 0 && <span className="text-muted">Click words or drag them here</span>}
        {value.map((id, i) => (
          <span key={id} className={`flex border-l-2 pl-1.5 ${over === i ? "border-accent" : "border-transparent"}`}
            onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); setOver(e.clientX < r.left + r.width / 2 ? i : i + 1); }}>
            <button {...dragProps(id)} className={chip} aria-label={`Remove ${text(id)}`} onClick={() => update(value.filter((x) => x !== id))}>{show(text(id), i)}</button>
          </span>
        ))}
        {value.length > 0 && <span className={`border-l-2 pl-1 text-lg ${over === value.length ? "border-accent" : "border-transparent"}`}>{q.end}</span>}
      </div>
      <div data-testid="word-bank" aria-label="Words" className="mt-4 flex min-h-11 flex-wrap gap-2" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); const id = drag.current; drag.current = null; setOver(null); if (id) update(value.filter((x) => x !== id)); }}>
        {bank.map((c) => <button key={c.id} {...dragProps(c.id)} className={chip} onClick={() => update([...value, c.id])}>{c.text}</button>)}
      </div>
      <div className="mt-4 flex items-center gap-2">
        <button className="btn btn-line" disabled={!history.length} onClick={() => { const h = history[history.length - 1]; setHistory(history.slice(0, -1)); onChange(h); }}>Undo</button>
        <button className="btn btn-line" disabled={!value.length} onClick={() => update([])}>Reset</button>
        {q.hasExtra && <span className="text-sm text-muted">One word or phrase does not belong.</span>}
      </div>
    </div>
  );
}
