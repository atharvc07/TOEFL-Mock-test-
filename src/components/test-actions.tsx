"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { SECTION_LABEL, SECTIONS, type Section } from "@/lib/types";

interface Props { id: string; number: number; openId: string | null; openPracticeId: string | null; lastCompletedId: string | null }

export function TestActions({ id, number, openId, openPracticeId, lastCompletedId }: Props) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<"STRICT" | "PRACTICE">("STRICT");
  const [sections, setSections] = useState<Section[]>(SECTIONS);
  const [route, setRoute] = useState<"" | "LOWER" | "UPPER">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function start() {
    setBusy(true); setError("");
    try {
      const r = await fetch("/api/attempts", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "STRICT" ? { testId: id, mode } : { testId: id, mode, sections, route: route || null }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      router.push(`/exam/${j.id}`);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {openId
          ? <Link className="btn btn-main" href={`/exam/${openId}`}>Resume test</Link>
          : <button className="btn btn-main" onClick={() => { setMode("STRICT"); setError(""); dialog.current?.showModal(); }}>{lastCompletedId ? "Retake test" : "Start test"}</button>}
        {openPracticeId && <Link className="btn btn-text" href={`/exam/${openPracticeId}`}>Resume practice</Link>}
        {openId && !openPracticeId && <button className="btn btn-text" onClick={() => { setMode("PRACTICE"); setError(""); dialog.current?.showModal(); }}>Practise</button>}
        {lastCompletedId && <Link className="btn btn-text" href={`/results/${lastCompletedId}`}>Review results</Link>}
      </div>
      <dialog ref={dialog} className="w-[30rem] max-w-[calc(100vw-2rem)] rounded-lg p-6" aria-labelledby={`start-${id}`}>
        <h2 id={`start-${id}`}>Mock Test {String(number).padStart(2, "0")}</h2>
        <fieldset className="mt-4 space-y-2">
          <legend className="sr-only">Mode</legend>
          {([["STRICT", "Strict Exam Mode", "All four sections, about 92 minutes at most. Timers run, recordings play once, and there is no going back."],
            ["PRACTICE", "Practice Mode", "No time limit. Replay audio, read transcripts and see explanations as you go."]] as const).map(([v, label, text]) => (
            <label key={v} className={`flex gap-3 rounded-md border p-3 ${mode === v ? "border-accent bg-tint" : "border-line"} ${openId && v === "STRICT" ? "opacity-50" : ""}`}>
              <input type="radio" name={`mode-${id}`} className="mt-1 accent-accent" checked={mode === v} disabled={!!openId && v === "STRICT"} onChange={() => setMode(v)} />
              <span><span className="font-medium">{label}</span><br /><span className="text-[.95rem] text-muted">{text}</span></span>
            </label>
          ))}
        </fieldset>
        {mode === "PRACTICE" && (
          <div className="mt-4 space-y-4">
            <fieldset>
              <legend className="mb-1 font-medium">Sections</legend>
              <div className="flex flex-wrap gap-x-5 gap-y-1">
                {SECTIONS.map((s) => (
                  <label key={s} className="flex items-center gap-2">
                    <input type="checkbox" className="accent-accent" checked={sections.includes(s)} onChange={(e) => setSections(SECTIONS.filter((x) => (x === s ? e.target.checked : sections.includes(x))))} />{SECTION_LABEL[s]}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="block"><span className="mb-1 block font-medium">Second Reading and Listening module</span>
              <select className="field" value={route} onChange={(e) => setRoute(e.target.value as typeof route)}>
                <option value="">Chosen from my Module 1 result</option><option value="LOWER">Always the lower module</option><option value="UPPER">Always the upper module</option>
              </select>
            </label>
          </div>
        )}
        {error && <p role="alert" className="mt-4 rounded-md bg-bad-tint p-3 text-bad">{error}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <button className="btn btn-line" onClick={() => dialog.current?.close()}>Cancel</button>
          <button className="btn btn-main" disabled={busy || (mode === "PRACTICE" && !sections.length)} onClick={start}>{busy ? "Checking audio…" : mode === "STRICT" ? "Start test" : "Start practice"}</button>
        </div>
      </dialog>
    </>
  );
}
