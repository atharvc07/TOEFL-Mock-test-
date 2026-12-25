"use client";
import { useEffect, useRef, useState } from "react";
import { clock } from "@/lib/format";

interface Props { deadlineAt: string | null; pausedUntil: string | null; startedAt: string; serverNow: string; durationSec: number; onExpire: () => void }
/** Counts down to the server's deadline. The offset corrects for a wrong computer clock during the session. */
export function Timer({ deadlineAt, pausedUntil, startedAt, serverNow, durationSec, onExpire }: Props) {
  const [offset] = useState(() => new Date(serverNow).getTime() - Date.now());
  const [now, setNow] = useState(() => Date.now() + offset);
  const [warning, setWarning] = useState("");
  const fired = useRef(false);
  const expire = useRef(onExpire);
  expire.current = onExpire;
  const end = deadlineAt ? new Date(deadlineAt).getTime() : null;
  const hold = pausedUntil ? new Date(pausedUntil).getTime() : 0;
  // Kept across pauses, so that each warning appears once per module.
  const seen = useRef({ five: false, one: false, first: true });

  useEffect(() => {
    const s = seen.current;
    let hide: ReturnType<typeof setTimeout>;
    const tick = () => {
      const t = Date.now() + offset;
      setNow(t);
      if (!end) return;
      const left = end - Math.max(t, hold);
      const warn = (text: string) => { setWarning(text); clearTimeout(hide); hide = setTimeout(() => setWarning(""), 8000); };
      if (left <= 60_000 && !s.one) { s.one = s.five = true; if (left > 0) warn(s.first ? "Less than one minute remaining" : "One minute remaining"); }
      else if (left <= 300_000 && !s.five) { s.five = true; if (durationSec > 330 && !s.first) warn("Five minutes remaining"); }
      s.first = false;
      if (left <= 0 && !fired.current) { fired.current = true; expire.current(); }
    };
    tick();
    const i = setInterval(tick, 250);
    return () => { clearInterval(i); clearTimeout(hide); };
  }, [end, hold, offset, durationSec]);

  const paused = hold > now;
  const left = end ? end - Math.max(now, hold) : now - new Date(startedAt).getTime();
  return (
    <>
      {paused && <span className="text-sm text-muted">Clock paused</span>}
      <span role="timer" className={`min-w-14 text-right text-lg font-semibold tabular-nums ${paused ? "text-muted" : end && left <= 60_000 ? "text-bad" : ""}`} aria-label={end ? "Time remaining" : "Time used"}>{clock(left)}</span>
      <div aria-live="assertive" className="pointer-events-none fixed inset-x-0 top-2.5 z-20 flex justify-center">
        {warning && <p className="rounded-md bg-warn-tint px-4 py-2 font-medium text-warn ring-1 ring-warn/25">{warning}</p>}
      </div>
    </>
  );
}
