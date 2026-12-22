import type { Pcm } from "./wav";

/** Measured directly from the waveform. Describes timing only; it says nothing about pronunciation. */
export interface Acoustics {
  durationSec: number; hasSpeech: boolean; startDelaySec: number; speechSec: number;
  pauseCount: number; longestPauseSec: number; pauseSec: number;
}
const FRAME = 0.02;
const MIN_PAUSE = 0.5;

export function analyse({ sampleRate, samples }: Pcm): Acoustics {
  const size = Math.max(1, Math.round(sampleRate * FRAME));
  const rms: number[] = [];
  for (let i = 0; i + size <= samples.length; i += size) {
    let sum = 0;
    for (let j = i; j < i + size; j++) sum += samples[j] * samples[j];
    rms.push(Math.sqrt(sum / size));
  }
  const sorted = [...rms].sort((a, b) => a - b);
  const noise = sorted[Math.floor(sorted.length * 0.1)] ?? 0;
  const loud = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
  const threshold = Math.max(0.004, Math.min(noise * 3, loud * 0.35), loud * 0.08);
  const voiced = rms.map((r) => r > threshold);
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const durationSec = r2(samples.length / sampleRate);
  const speechFrames = voiced.filter(Boolean).length;
  if (loud < 0.006 || speechFrames * FRAME < 0.25)
    return { durationSec, hasSpeech: false, startDelaySec: durationSec, speechSec: 0, pauseCount: 0, longestPauseSec: 0, pauseSec: 0 };
  const first = voiced.indexOf(true), last = voiced.lastIndexOf(true);
  let run = 0, pauseCount = 0, longest = 0, pauseSec = 0;
  for (let i = first; i <= last; i++) {
    if (!voiced[i]) { run++; continue; }
    const s = run * FRAME;
    if (s >= MIN_PAUSE) { pauseCount++; pauseSec += s; longest = Math.max(longest, s); }
    run = 0;
  }
  return {
    durationSec, hasSpeech: true, startDelaySec: r2(first * FRAME), speechSec: r2((last - first + 1) * FRAME - pauseSec),
    pauseCount, longestPauseSec: r2(longest), pauseSec: r2(pauseSec),
  };
}
