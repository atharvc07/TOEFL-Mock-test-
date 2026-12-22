"use client";
import { useEffect, useRef, useState } from "react";
import { getMic, record, watchLevel } from "./recorder";

export function MicCheck({ onReady }: { onReady?: () => void }) {
  const [state, setState] = useState<"idle" | "live" | "recording">("idle");
  const [level, setLevel] = useState(0);
  const [heard, setHeard] = useState(false);
  const [error, setError] = useState("");
  const [url, setUrl] = useState("");
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  async function open() {
    setError("");
    try {
      const s = await getMic();
      stop.current?.();
      stop.current = watchLevel(s, (v) => { setLevel(v); if (v > 0.12) setHeard(true); });
      setState("live"); onReady?.();
      return s;
    } catch (e) { setError((e as Error).message); return null; }
  }
  async function sample() {
    const s = await open();
    if (!s) return;
    setState("recording");
    const r = record(s);
    setTimeout(async () => { const t = await r.stop(); setUrl(URL.createObjectURL(t.original)); setState("live"); }, 4000);
  }
  return (
    <div className="space-y-3">
      {state === "idle" ? <button type="button" className="btn btn-line" onClick={open}>Check microphone</button> : (
        <>
          <div className="flex items-center gap-3"><span className="text-muted">Input level</span><div className="h-2 w-56 overflow-hidden rounded bg-line" role="meter" aria-label="Microphone level" aria-valuenow={Math.round(level * 100)} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-accent" style={{ width: `${level * 100}%` }} /></div>
            <span className={heard ? "text-accent" : "text-muted"}>{heard ? "Microphone works" : "Say a few words"}</span></div>
          <div className="flex items-center gap-3"><button type="button" className="btn btn-line" disabled={state === "recording"} onClick={sample}>{state === "recording" ? "Recording 4 seconds…" : "Record a sample"}</button>{url && <audio controls src={url} className="h-9" />}</div>
        </>
      )}
      {error && <p role="alert" className="text-bad">{error}</p>}
    </div>
  );
}
