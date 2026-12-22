"use client";
import type { PlayerStatus } from "./use-player";

export function AudioBar({ status, progress, error, onPlay }: { status: PlayerStatus; progress: number; error: string; onPlay: () => void }) {
  return (
    <div className="space-y-3">
      <div className="h-1.5 w-full overflow-hidden rounded bg-line" role="progressbar" aria-label="Recording" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-accent" style={{ width: `${progress * 100}%` }} /></div>
      <p className="text-muted" aria-live="polite">{status === "loading" ? "Loading recording" : status === "playing" ? "Playing" : status === "done" ? "Recording finished" : ""}</p>
      {status === "blocked" && <button className="btn btn-main" onClick={onPlay}>Continue</button>}
      {status === "error" && <div role="alert"><p className="mb-2 text-bad">{error}</p><button className="btn btn-line" onClick={onPlay}>Try again</button></div>}
    </div>
  );
}
