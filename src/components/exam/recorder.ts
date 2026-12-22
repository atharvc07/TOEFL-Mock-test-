"use client";
let stream: MediaStream | null = null;

export async function getMic(): Promise<MediaStream> {
  if (stream?.getAudioTracks().some((t) => t.readyState === "live")) return stream;
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser cannot record audio. Use a current version of Chrome or Edge on http://localhost:3000.");
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    return stream;
  } catch (e) {
    const name = (e as Error).name;
    throw new Error(name === "NotAllowedError" ? "Microphone access is blocked. Allow it in the browser's address bar and try again."
      : name === "NotFoundError" ? "No microphone was found. Connect one and try again." : "The microphone could not be opened. Close other apps that use it and try again.");
  }
}
export function releaseMic() { stream?.getTracks().forEach((t) => t.stop()); stream = null; }

/** Calls back with a 0-1 input level until the returned function is called. */
export function watchLevel(s: MediaStream, onLevel: (v: number) => void): () => void {
  const ctx = new AudioContext();
  const node = ctx.createAnalyser();
  node.fftSize = 1024;
  ctx.createMediaStreamSource(s).connect(node);
  const buf = new Float32Array(node.fftSize);
  const i = setInterval(() => { node.getFloatTimeDomainData(buf); onLevel(Math.min(1, Math.sqrt(buf.reduce((a, b) => a + b * b, 0) / buf.length) * 6)); }, 80);
  return () => { clearInterval(i); void ctx.close(); };
}
export interface Take { original: Blob; durationMs: number }
export function record(s: MediaStream): { stop: () => Promise<Take> } {
  const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported(t));
  const rec = new MediaRecorder(s, type ? { mimeType: type, audioBitsPerSecond: 64_000 } : undefined);
  const parts: Blob[] = [];
  const t0 = performance.now();
  rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  const ended = new Promise<Take>((ok) => { rec.onstop = () => ok({ original: new Blob(parts, { type: rec.mimeType || type }), durationMs: performance.now() - t0 }); });
  rec.start(1000);
  return { stop: () => { if (rec.state !== "inactive") rec.stop(); return ended; } };
}
/** 16 kHz mono WAV, the format speech recognition needs. The original recording is stored as well. */
export async function toWav(blob: Blob): Promise<Blob> {
  const ctx = new AudioContext();
  const decoded = await ctx.decodeAudioData(await blob.arrayBuffer()).finally(() => ctx.close());
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * 16000)), 16000);
  const src = off.createBufferSource();
  src.buffer = decoded; src.connect(off.destination); src.start();
  const data = (await off.startRendering()).getChannelData(0);
  const v = new DataView(new ArrayBuffer(44 + data.length * 2));
  const str = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  str(0, "RIFF"); v.setUint32(4, 36 + data.length * 2, true); str(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, data.length * 2, true);
  data.forEach((x, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true));
  return new Blob([v], { type: "audio/wav" });
}
export function beep(): Promise<void> {
  return new Promise((ok) => {
    const ctx = new AudioContext(), o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 880; g.gain.value = 0.12; o.connect(g).connect(ctx.destination);
    o.onended = () => { void ctx.close(); ok(); };
    o.start(); o.stop(ctx.currentTime + 0.18);
    setTimeout(ok, 500);
  });
}
