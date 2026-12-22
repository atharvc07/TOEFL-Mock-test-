import { getConfig } from "./config";
import { db } from "./db";
import { ADVICE, GRAMMAR_LABEL } from "./recommend";
import type { Acoustics } from "./speech/acoustics";
import { SKILL_LABEL, TASK_LABEL, type TaskType } from "./types";

export interface Weakness { key: string; label: string; area: string; evidence: string; advice: string; severity: number }

/** Finds recurring problems in the given attempts, worst first. */
export async function findWeaknesses(attemptIds: string[]): Promise<Weakness[]> {
  if (!attemptIds.length) return [];
  const out: Weakness[] = [];
  const add = (key: string, label: string, area: string, evidence: string, severity: number) => out.push({ key, label, area, evidence, severity, advice: ADVICE[key] ?? ADVICE.other });

  const answers = await db.studentAnswer.findMany({ where: { attemptId: { in: attemptIds }, isCorrect: { not: null } }, select: { isCorrect: true, section: true, question: { select: { skill: true } } } });
  const skills = new Map<string, { n: number; ok: number; section: string; skill: string }>();
  for (const a of answers) {
    const k = `${a.section}:${a.question.skill}`;
    const s = skills.get(k) ?? { n: 0, ok: 0, section: a.section, skill: a.question.skill };
    s.n++; if (a.isCorrect) s.ok++;
    skills.set(k, s);
  }
  for (const s of skills.values()) if (s.n >= 3 && s.ok / s.n < 0.8) {
    const area = s.section[0] + s.section.slice(1).toLowerCase();
    add(s.skill, SKILL_LABEL[s.skill] ?? s.skill, area, `${s.ok} of ${s.n} correct`, 1 - s.ok / s.n);
  }

  const evals = await db.evaluationResult.findMany({ where: { attemptId: { in: attemptIds } } });
  const grammar = new Map<string, number>();
  for (const e of evals) for (const g of (JSON.parse(e.result).grammarIssues ?? []) as { category: string }[]) grammar.set(g.category, (grammar.get(g.category) ?? 0) + 1);
  for (const [k, n] of grammar) if (n >= 2) add(k, GRAMMAR_LABEL[k] ?? k, "Writing and speaking grammar", `${n} errors found`, Math.min(0.85, 0.3 + n * 0.07));

  const recs = await db.speakingRecording.findMany({ where: { attemptId: { in: attemptIds }, taskType: "INTERVIEW", acoustics: { not: null } } });
  const ac = recs.map((r) => ({ a: JSON.parse(r.acoustics!) as Acoustics, words: (r.transcript ?? "").split(/\s+/).filter(Boolean).length })).filter((x) => x.a.hasSpeech);
  if (ac.length) {
    const pauses = ac.reduce((s, x) => s + x.a.pauseCount, 0), talk = ac.reduce((s, x) => s + x.a.speechSec + x.a.pauseSec, 0), words = ac.reduce((s, x) => s + x.words, 0);
    const perMin = (pauses / talk) * 60, wpm = (words / talk) * 60;
    if (perMin > 8) add("pauses", "Speaking pauses", "Speaking", `${perMin.toFixed(0)} pauses over 0.5 s per minute`, Math.min(0.9, perMin / 25));
    if (words && wpm < 105) add("slow_speech", "Speech rate", "Speaking", `${wpm.toFixed(0)} words per minute`, Math.min(0.8, (140 - wpm) / 80));
    if (talk / ac.length < 28) add("short_answer", "Short interview answers", "Speaking", `${(talk / ac.length).toFixed(0)} s used on average`, 0.55);
  }
  const rep = evals.filter((e) => e.basis === "WORD_MATCH").map((e) => JSON.parse(e.result).alignment.accuracy as number);
  if (rep.length) {
    const m = rep.reduce((a, b) => a + b, 0) / rep.length;
    if (m < 0.9) add("repeat_accuracy", "Repeating sentences accurately", "Speaking", `${Math.round(m * 100)}% of words repeated`, 1 - m);
  }
  const pron = evals.filter((e) => e.basis === "AUDIO").map((e) => JSON.parse(e.result).pronunciation as number);
  if (pron.length) {
    const m = pron.reduce((a, b) => a + b, 0) / pron.length;
    if (m < 5) add("pronunciation", "Pronunciation", "Speaking", `${m.toFixed(1)} of 6 on average`, (6 - m) / 5);
  }
  return out.sort((a, b) => b.severity - a.severity);
}

export async function getDashboard() {
  const [tests, config, history] = await Promise.all([
    db.mockTest.findMany({ orderBy: { number: "asc" }, include: { attempts: { orderBy: { startedAt: "desc" }, select: { id: true, number: true, mode: true, status: true, startedAt: true, completedAt: true, progress: true } } } }),
    getConfig(),
    db.progressHistory.findMany({ where: { mode: "STRICT" }, orderBy: { createdAt: "asc" } }),
  ]);
  const cards = tests.map((t) => {
    const strict = t.attempts.filter((a) => a.mode === "STRICT");
    const done = strict.filter((a) => a.status === "COMPLETED");
    const bands = done.map((a) => a.progress?.overall).filter((b): b is number => b != null);
    const open = strict.find((a) => a.status === "IN_PROGRESS");
    const openPractice = t.attempts.find((a) => a.mode === "PRACTICE" && a.status === "IN_PROGRESS");
    return {
      id: t.id, number: t.number, title: t.title, difficulty: t.difficulty, topics: JSON.parse(t.topics) as string[],
      status: open ? "In progress" : done.length ? "Completed" : "Not started",
      latest: done[0]?.progress?.overall ?? null, best: bands.length ? Math.max(...bands) : null,
      attempts: t.attempts.length, lastAttempt: t.attempts[0]?.startedAt.toISOString() ?? null,
      openId: open?.id ?? null, openPracticeId: openPractice?.id ?? null,
      lastCompletedId: t.attempts.find((a) => a.status === "COMPLETED")?.id ?? null,
    };
  });
  const keys = ["reading", "listening", "writing", "speaking"] as const;
  const overall = history.map((h) => h.overall).filter((b): b is number => b != null);
  const section = Object.fromEntries(keys.map((k) => {
    const v = history.map((h) => h[k]).filter((b): b is number => b != null);
    return [k, { best: v.length ? Math.max(...v) : null, current: v.at(-1) ?? config.profile[k], measured: v.length > 0, target: config.targets[k] }];
  })) as Record<(typeof keys)[number], { best: number | null; current: number; measured: boolean; target: number }>;
  const completed = cards.filter((c) => c.status === "Completed" || (c.status === "In progress" && c.latest !== null)).length;
  return {
    cards, section, total: tests.length, completed, remaining: tests.length - completed,
    latest: history.at(-1)?.overall ?? null, best: overall.length ? Math.max(...overall) : null,
    average: overall.length ? overall.reduce((a, b) => a + b, 0) / overall.length : null,
    profileOverall: config.profile.overall, targetOverall: config.targets.overall,
  };
}
export type Dashboard = Awaited<ReturnType<typeof getDashboard>>;

export async function getProgress() {
  const [rows, config] = await Promise.all([
    db.progressHistory.findMany({ orderBy: { createdAt: "asc" }, include: { attempt: { select: { number: true, readingRoute: true, listeningRoute: true, test: { select: { number: true } } } } } }),
    getConfig(),
  ]);
  const recent = rows.slice(-6).map((r) => r.attemptId);
  const byTask = await db.studentAnswer.groupBy({ by: ["questionId", "isCorrect"], where: { attemptId: { in: recent }, isCorrect: { not: null } }, _count: true });
  const types = new Map((await db.question.findMany({ where: { id: { in: byTask.map((b) => b.questionId) } }, select: { id: true, taskType: true } })).map((q) => [q.id, q.taskType]));
  const tasks = new Map<string, { ok: number; n: number }>();
  for (const b of byTask) { const t = types.get(b.questionId)!; const x = tasks.get(t) ?? { ok: 0, n: 0 }; x.n += b._count; if (b.isCorrect) x.ok += b._count; tasks.set(t, x); }
  return {
    history: rows.map((r) => ({
      id: r.attemptId, test: r.attempt.test.number, attempt: r.attempt.number, mode: r.mode, date: r.createdAt.toISOString(),
      reading: r.reading, listening: r.listening, writing: r.writing, speaking: r.speaking, overall: r.overall,
      readingRoute: r.attempt.readingRoute, listeningRoute: r.attempt.listeningRoute,
    })),
    tasks: Object.keys(TASK_LABEL).filter((t) => tasks.has(t)).map((t) => ({ label: TASK_LABEL[t as TaskType], ...tasks.get(t)! })),
    weaknesses: await findWeaknesses(recent), targets: config.targets, profile: config.profile,
  };
}
