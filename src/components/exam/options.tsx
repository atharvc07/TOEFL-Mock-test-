"use client";
import type { PublicQuestion } from "@/lib/types";

export function Options({ q, value, onChange }: { q: PublicQuestion; value: string | null; onChange: (v: string) => void }) {
  return (
    <fieldset>
      <legend className={q.prompt ? "mb-4 text-[1.05rem] font-medium" : "sr-only"}>{q.prompt ?? "Choose the best response"}</legend>
      <div className="space-y-2">
        {q.options!.map((o) => (
          <label key={o.id} className={`flex cursor-pointer gap-3 rounded-md border px-3.5 py-2.5 ${value === o.id ? "border-accent bg-tint" : "border-line hover:bg-wash"}`}>
            <input type="radio" name={q.id} className="mt-1 accent-accent" checked={value === o.id} onChange={() => onChange(o.id)} /><span>{o.text}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
