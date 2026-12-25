"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { StageClock } from "@/lib/types";
import { act, ApiError } from "./api";

export type PlayerStatus = "loading" | "ready" | "playing" | "done" | "blocked" | "error";
/** Plays one recording. In a strict exam the server allows one play and an interrupted recording continues where it stopped. */
export function usePlayer(attemptId: string, stage: string, stimulusId: string | null, volume: number, completed: boolean, onDone?: () => void, onClock?: (c: StageClock) => void) {
  const [status, setStatus] = useState<PlayerStatus>(completed ? "done" : "loading");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const audio = useRef<HTMLAudioElement | null>(null);
  const done = useRef(onDone);
  done.current = onDone;
  const clock = useRef(onClock);
  clock.current = onClock;
  const started = useRef(false);

  useEffect(() => { if (audio.current) audio.current.volume = volume; }, [volume]);

  const play = useCallback(async () => {
    if (!stimulusId || started.current) return;
    started.current = true;
    setError("");
    try {
      if (!audio.current) {
        const r = await fetch(`/api/attempts/${attemptId}/audio/${stimulusId}`);
        if (!r.ok) throw new ApiError(((await r.json()) as { error: string }).error, "AUDIO", r.status);
        const el = new Audio(URL.createObjectURL(await r.blob()));
        await new Promise<void>((ok, bad) => { el.onloadedmetadata = () => ok(); el.onerror = () => bad(new Error("This recording is damaged and cannot be played.")); });
        audio.current = el;
      }
      const el = audio.current;
      el.volume = volume;
      const { positionMs, ...now } = await act<{ positionMs: number } & StageClock>(attemptId, { type: "playback", stage, stimulusId, action: "start" });
      clock.current?.(now);
      el.currentTime = Math.min(positionMs / 1000, Math.max(0, el.duration - 0.2));
      let reported = positionMs;
      el.ontimeupdate = () => {
        setProgress(el.duration ? el.currentTime / el.duration : 0);
        const ms = el.currentTime * 1000;
        if (ms - reported > 2000) { reported = ms; act(attemptId, { type: "playback", stage, stimulusId, action: "progress", positionMs: ms }).catch(() => {}); }
      };
      el.onended = async () => {
        started.current = false;
        setProgress(1);
        await act<StageClock>(attemptId, { type: "playback", stage, stimulusId, action: "complete" }).then((c) => clock.current?.(c)).catch(() => {});
        setStatus("done");
        done.current?.();
      };
      await el.play();
      setStatus("playing");
    } catch (e) {
      started.current = false;
      // Browsers block sound until the page has been clicked, for example right after a refresh.
      if ((e as Error).name === "NotAllowedError") setStatus("blocked");
      else if (e instanceof ApiError && e.code === "NO_REPLAY") { setStatus("done"); done.current?.(); }
      else { setError((e as Error).message); setStatus("error"); }
    }
  }, [attemptId, stage, stimulusId, volume]);

  useEffect(() => () => {
    const el = audio.current;
    if (el) { el.onended = el.ontimeupdate = null; el.pause(); URL.revokeObjectURL(el.src); }
  }, []);
  return { status, progress, error, play };
}
