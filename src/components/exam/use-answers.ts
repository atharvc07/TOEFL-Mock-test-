"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AnswerValue } from "@/lib/types";
import { act, ApiError, type PendingAnswer } from "./api";

/** Holds the answers of one stage, saves changes automatically and measures the time spent on each question. */
export function useAnswers(attemptId: string, stage: string, initial: Record<string, AnswerValue>) {
  const [answers, setAnswers] = useState(initial);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">("saved");
  const latest = useRef(initial);
  const dirty = useRef(new Set<string>());
  const unconfirmed = useRef(new Set<string>()); // sent, but not answered by the server yet
  const spent = useRef(new Map<string, number>());
  const focus = useRef<{ id: string; at: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inFlight = useRef<Promise<void>>(Promise.resolve());
  const closed = useRef(false);

  // Answers that the server has not confirmed yet. They survive a refresh that happens before the save is finished.
  const key = `unsaved:${attemptId}:${stage}`;
  const remember = useCallback((ids: Iterable<string>) => {
    const v = Object.fromEntries([...ids].map((id) => [id, latest.current[id]]));
    try { if (Object.keys(v).length) sessionStorage.setItem(key, JSON.stringify(v)); else sessionStorage.removeItem(key); } catch { /* storage is off: the normal save still runs */ }
  }, [key]);

  const tick = useCallback(() => {
    const f = focus.current;
    if (!f) return;
    spent.current.set(f.id, (spent.current.get(f.id) ?? 0) + Date.now() - f.at);
    f.at = Date.now();
  }, []);
  const focusQuestion = useCallback((id: string | null) => { tick(); focus.current = id ? { id, at: Date.now() } : null; }, [tick]);

  /** Takes everything not yet stored: changed answers plus time on questions that were only viewed. */
  const drain = useCallback((): PendingAnswer[] => {
    tick();
    const ids = new Set([...dirty.current, ...spent.current.keys()]);
    const out = [...ids].map((questionId) => ({ questionId, ...(dirty.current.has(questionId) ? { answer: latest.current[questionId] ?? null } : {}), timeSpentMs: spent.current.get(questionId) ?? 0 }));
    dirty.current.clear(); spent.current.clear();
    return out;
  }, [tick]);
  const restore = useCallback((batch: PendingAnswer[]) => {
    for (const b of batch) { if (b.answer !== undefined) dirty.current.add(b.questionId); spent.current.set(b.questionId, (spent.current.get(b.questionId) ?? 0) + b.timeSpentMs); }
  }, []);

  /** `all` also sends time spent on questions whose answer did not change. */
  const flush = useCallback((keepalive = false, all = false): Promise<void> => {
    clearTimeout(timer.current);
    const run = async () => {
      if (closed.current || !(dirty.current.size || (all && spent.current.size))) return;
      const batch = drain();
      unconfirmed.current = new Set(batch.filter((b) => b.answer !== undefined).map((b) => b.questionId));
      setSaveState("saving");
      try { await act(attemptId, { type: "save", stage, answers: batch }, keepalive); unconfirmed.current.clear(); remember(dirty.current); setSaveState("saved"); }
      catch (e) {
        unconfirmed.current.clear();
        if (e instanceof ApiError && e.status >= 400 && e.status < 500) { setSaveState(e.code === "STAGE_CLOSED" ? "saved" : "error"); remember(dirty.current); return; }
        restore(batch); setSaveState("error");
        timer.current = setTimeout(() => void flush(), 3000);
      }
    };
    return (inFlight.current = inFlight.current.then(run));
  }, [attemptId, stage, drain, restore]);

  const setAnswer = useCallback((id: string, value: AnswerValue, now = false) => {
    latest.current = { ...latest.current, [id]: value };
    dirty.current.add(id);
    remember([...unconfirmed.current, ...dirty.current]);
    setAnswers(latest.current);
    clearTimeout(timer.current);
    if (now) void flush(); else timer.current = setTimeout(() => void flush(), 700);
  }, [flush, remember]);

  useEffect(() => {
    let left: Record<string, AnswerValue> = {};
    try { left = JSON.parse(sessionStorage.getItem(key) ?? "{}"); } catch { /* nothing to restore */ }
    for (const [id, v] of Object.entries(left)) setAnswer(id, v);
    // Runs once per stage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const hide = () => { if (document.visibilityState === "hidden") void flush(true); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", hide);
    return () => { document.removeEventListener("visibilitychange", hide); window.removeEventListener("pagehide", hide); clearTimeout(timer.current); };
  }, [flush]);

  /** Final hand-over: waits for running saves, then returns what is left for the submit request. */
  const finish = useCallback(async () => { clearTimeout(timer.current); await inFlight.current; const rest = drain(); closed.current = true; return rest; }, [drain]);
  const reopen = useCallback((batch: PendingAnswer[]) => { closed.current = false; restore(batch); }, [restore]);
  return { answers, setAnswer, focusQuestion, flush, finish, reopen, saveState };
}
export type Answers = ReturnType<typeof useAnswers>;
export const isAnswered = (v: AnswerValue | undefined) =>
  v == null ? false : typeof v === "string" ? v.length > 0 : Array.isArray(v) ? v.length > 0 : "text" in v ? v.text.trim().length > 0 : true;
