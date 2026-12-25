"use client";
import { useState } from "react";
import type { AppConfig, TimingKey } from "@/lib/config";
import { shortDate } from "@/lib/format";
import { MicCheck } from "./exam/mic-check";

const TIMING: [TimingKey, string][] = [
  ["READING_1", "Reading, Module 1"], ["READING_2_LOWER", "Reading, Module 2 Lower"], ["READING_2_UPPER", "Reading, Module 2 Upper"],
  ["LISTENING_1", "Listening, Module 1"], ["LISTENING_2_LOWER", "Listening, Module 2 Lower"], ["LISTENING_2_UPPER", "Listening, Module 2 Upper"],
  ["WRITING_1", "Build a Sentence"], ["WRITING_2", "Write an Email"], ["WRITING_3", "Academic Discussion"], ["SPEAKING_1", "Speaking"],
];
const BANDS = ["reading", "listening", "writing", "speaking", "overall"] as const;
const steps = Array.from({ length: 11 }, (_, i) => 1 + i / 2);

export function SettingsForm({ initial, defaults, backups: b0, tests }: { initial: AppConfig; defaults: AppConfig; backups: { name: string; bytes: number; at: string }[]; tests: number }) {
  const [c, setC] = useState(initial);
  const [scoring, setScoring] = useState(JSON.stringify(initial.scoring, null, 2));
  const [form, setForm] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [backups, setBackups] = useState(b0);
  const [busy, setBusy] = useState(false);
  const override = form ? c.formTiming[form] ?? {} : null;

  async function save(value: AppConfig, scoringText: string) {
    setNote(null);
    try {
      const body = { ...value, scoring: JSON.parse(scoringText) };
      const r = await fetch("/api/config", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setC(j.config); setScoring(JSON.stringify(j.config.scoring, null, 2));
      setNote({ ok: true, text: "Settings saved. They apply to tests started from now on." });
    } catch (e) { setNote({ ok: false, text: e instanceof SyntaxError ? `The scoring JSON is not valid: ${e.message}` : (e as Error).message }); }
  }
  async function backup() {
    setBusy(true);
    const r = await fetch("/api/backup", { method: "POST" });
    const j = await r.json();
    setBusy(false);
    if (r.ok) setBackups(j.backups); else setNote({ ok: false, text: j.error });
  }
  function setTime(k: TimingKey, v: string) {
    if (!form) return setC({ ...c, timing: { ...c.timing, [k]: Number(v) } });
    const next = { ...override }; if (v === "") delete next[k]; else next[k] = Number(v);
    const all = { ...c.formTiming, [form]: next }; if (!Object.keys(next).length) delete all[form];
    setC({ ...c, formTiming: all });
  }
  return (
    <>
      <form className="space-y-10" onSubmit={(e) => { e.preventDefault(); void save(c, scoring); }}>
        <section>
          <h2>Scores and targets</h2>
          <p className="mt-1 text-muted">Your starting estimates are not official scores. The dashboard shows them until a completed test replaces them.</p>
          <table className="tbl mt-3"><thead><tr><th scope="col">Section</th><th scope="col">Starting estimate</th><th scope="col">Target</th></tr></thead><tbody>
            {BANDS.map((k) => <tr key={k}><th scope="row" className="capitalize">{k}</th>{(["profile", "targets"] as const).map((g) => (
              <td key={g}><select className="field w-28!" aria-label={`${k} ${g === "profile" ? "starting estimate" : "target"}`} value={c[g][k]} onChange={(e) => setC({ ...c, [g]: { ...c[g], [k]: Number(e.target.value) } })}>{steps.map((s) => <option key={s} value={s}>{s.toFixed(1)}</option>)}</select></td>))}</tr>)}
          </tbody></table>
        </section>
        <section>
          <h2>Timing</h2>
          <p className="mt-1 text-muted">Listening times include the recordings. The exam clock shows only the answering time that is left after them.</p>
          <label className="mt-3 block max-w-xs"><span className="mb-1 block">Apply to</span>
            <select className="field" value={form} onChange={(e) => setForm(e.target.value)}><option value="">All tests</option>{Array.from({ length: tests }, (_, i) => <option key={i} value={i + 1}>Test {String(i + 1).padStart(2, "0")} only{c.formTiming[i + 1] ? " (changed)" : ""}</option>)}</select></label>
          <div className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {TIMING.map(([k, label]) => (
              <label key={k} className="flex items-center justify-between gap-3"><span>{label}</span><span className="flex items-center gap-2"><input type="number" min={1} max={60} step={0.5} required={!form} className="field w-20!" value={form ? override![k] ?? "" : c.timing[k]} placeholder={form ? String(c.timing[k]) : undefined} onChange={(e) => setTime(k, e.target.value)} /><span className="text-muted">min</span></span></label>
            ))}
          </div>
        </section>
        <section>
          <h2>Adaptive routing</h2>
          <p className="mt-1 text-muted">After Module 1, a difficulty-weighted accuracy at or above the threshold leads to the upper module, otherwise the lower one. This is a practice rule; ETS does not publish its own.</p>
          <div className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {(["readingThreshold", "listeningThreshold"] as const).map((k) => (
              <label key={k} className="flex items-center justify-between gap-3"><span>{k === "readingThreshold" ? "Reading" : "Listening"} threshold</span><span className="flex items-center gap-2"><input type="number" min={0} max={100} className="field w-20!" value={Math.round(c.routing[k] * 100)} onChange={(e) => setC({ ...c, routing: { ...c.routing, [k]: Number(e.target.value) / 100 } })} /><span className="text-muted">%</span></span></label>
            ))}
          </div>
        </section>
        <section>
          <h2>Scoring model</h2>
          <p className="mt-1 text-muted">Difficulty weights, band tables and task weights. The README explains each value.</p>
          <details className="mt-3"><summary className="text-accent">Edit scoring as JSON</summary><textarea aria-label="Scoring JSON" spellCheck={false} rows={18} className="field mt-3 font-mono text-sm" value={scoring} onChange={(e) => setScoring(e.target.value)} /></details>
        </section>
        {note && <p role="status" className={`rounded-md p-3 ${note.ok ? "bg-tint text-accent" : "bg-bad-tint text-bad"}`}>{note.text}</p>}
        <div className="flex gap-2"><button className="btn btn-main">Save settings</button>
          <button type="button" className="btn btn-line" onClick={() => { if (confirm("Restore all default settings?")) { setC(defaults); setScoring(JSON.stringify(defaults.scoring, null, 2)); void save(defaults, JSON.stringify(defaults.scoring)); } }}>Restore defaults</button></div>
      </form>
      <section><h2>Microphone</h2><div className="mt-3"><MicCheck /></div></section>
      <section>
        <h2>Your data</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn btn-line" onClick={backup} disabled={busy}>{busy ? "Backing up…" : "Back up database"}</button>
          <a className="btn btn-line" href="/api/export?type=csv">Export answers (CSV)</a>
          <a className="btn btn-line" href="/api/export?type=json">Export everything (JSON)</a>
          <a className="btn btn-line" href="/api/export?type=audio">Export recordings (ZIP)</a>
        </div>
        {backups.length > 0 && <table className="tbl mt-4"><thead><tr><th scope="col">Backup in data/backups</th><th scope="col">Size</th><th scope="col">Date</th></tr></thead><tbody>{backups.slice(0, 8).map((b) => <tr key={b.name}><td>{b.name}</td><td>{(b.bytes / 1048576).toFixed(1)} MB</td><td>{shortDate(b.at)}</td></tr>)}</tbody></table>}
      </section>
    </>
  );
}
