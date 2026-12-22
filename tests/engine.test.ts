import { beforeAll, describe, expect, it, vi } from "vitest";
import { useTempDatabase, seedTests } from "./helpers";

const broken: string[] = [];
vi.mock("@/lib/audio/manifest", () => ({ findBrokenAudio: () => broken, readManifest: () => ({}) }));
vi.mock("@/lib/evaluate", () => ({ startEvaluation: () => {}, evaluationStatus: () => ({ running: false, step: "", errors: [] }) }));

useTempDatabase();
const { db } = await import("@/lib/db");
const E = await import("@/lib/exam/engine");
beforeAll(async () => { await seedTests(1, 2); });

type State = Awaited<ReturnType<typeof E.getExamState>>;
/** Answers a share of the current module correctly, using the key that only the server knows. */
async function answersFor(s: State, share: number) {
  const n = s.current!.questions.length;
  return Promise.all(s.current!.questions.map(async (q, i) => {
    const k = JSON.parse((await db.question.findUniqueOrThrow({ where: { id: q.id } })).answerKey);
    const right = i < Math.round(n * share);
    return { questionId: q.id, timeSpentMs: 1000, answer: k.type === "choice" ? (right ? k.correct : ["a", "b", "c", "d"].find((x) => x !== k.correct)!) : k.type === "letters" ? (right ? k.missing : "zz") : null };
  }));
}
async function finishStage(id: string, share: number) {
  const s0 = await E.getExamState(id);
  const s = await E.beginStage(id, s0.current!.key);
  return E.submitStage(id, s.current!.key, s.current!.section === "READING" || s.current!.section === "LISTENING" ? await answersFor(s, share) : [], false);
}
const expire = (id: string, key: string, msAgo = 60_000) => db.attemptStage.updateMany({ where: { attemptId: id, key }, data: { deadlineAt: new Date(Date.now() - msAgo) } });
const code = (p: Promise<unknown>) => p.then(() => "OK", (e) => e.code);

describe("strict exam", () => {
  it("routes Reading and Listening independently and stores every answer", async () => {
    const { id } = await E.startAttempt({ testId: "test-01", mode: "STRICT" });
    let s = await finishStage(id, 1);
    expect(s.current!.key).toBe("READING_2");
    expect(s.current!.durationSec).toBe(540);
    s = await finishStage(id, 1);
    expect(s.current!.key).toBe("LISTENING_1");
    s = await finishStage(id, 0);
    expect(s.current!.durationSec).toBe(420);
    s = await finishStage(id, 0);
    const a = await db.testAttempt.findUniqueOrThrow({ where: { id }, include: { scores: true, answers: true } });
    expect([a.readingRoute, a.listeningRoute]).toEqual(["UPPER", "LOWER"]);
    expect(a.answers.filter((x) => x.section === "READING")).toHaveLength(50);
    expect(a.answers.filter((x) => x.section === "LISTENING")).toHaveLength(47);
    expect(a.answers.every((x) => x.correctAnswer && x.isCorrect !== null)).toBe(true);
    expect(a.scores.find((x) => x.section === "READING")!.band).toBe(6);
    expect(a.scores.find((x) => x.section === "LISTENING")!.band).toBe(1);
    while (s.current) s = await finishStage(id, 0);
    expect(s.attempt.status).toBe("COMPLETED");
    expect(await db.writingSubmission.count({ where: { attemptId: id } })).toBe(2);
    const again = await E.startAttempt({ testId: "test-01", mode: "STRICT" });
    expect(again.resumed).toBe(false);
    expect((await db.testAttempt.findUniqueOrThrow({ where: { id: again.id } })).number).toBe(2);
    expect(await db.studentAnswer.count({ where: { attemptId: id } })).toBe(50 + 47 + 12 + 11);
    await E.abandonAttempt(again.id);
  });

  it("never sends keys, transcripts or the other route to the browser", async () => {
    const { id } = await E.startAttempt({ testId: "test-02", mode: "STRICT" });
    expect((await E.getExamState(id)).current!.questions).toEqual([]);
    const s = await E.beginStage(id, "READING_1");
    const json = JSON.stringify(s);
    expect(json).not.toMatch(/answerKey|explanation|"correct"|transcript|secretData|\.upper\.|\.lower\./);
    for (const q of await db.question.findMany({ where: { moduleId: "test-02.reading.router" } })) if (q.explanation.length > 20) expect(json).not.toContain(q.explanation);
    await E.abandonAttempt(id);
  });

  it("keeps the deadline on refresh, second begin and resume", async () => {
    const { id } = await E.startAttempt({ testId: "test-02", mode: "STRICT" });
    const d = (await E.beginStage(id, "READING_1")).current!.deadlineAt;
    await new Promise((r) => setTimeout(r, 30));
    expect((await E.getExamState(id)).current!.deadlineAt).toBe(d);
    expect((await E.beginStage(id, "READING_1")).current!.deadlineAt).toBe(d);
    expect(await E.startAttempt({ testId: "test-02", mode: "STRICT" })).toEqual({ id, resumed: true });
    const s = await E.getExamState(id), q = s.current!.questions.at(-1)!;
    await E.saveAnswers(id, "READING_1", [{ questionId: q.id, answer: "a", timeSpentMs: 5 }]);
    expect((await E.getExamState(id)).current!.answers[q.id]).toBe("a");

    expect(await code(E.checkAnswer(id, "READING_1", q.id))).toBe("STRICT");
    expect(await code(E.saveAnswers(id, "READING_1", [{ questionId: "test-02.reading.upper.q01", answer: "a" }]))).toBe("WRONG_MODULE");

    await expire(id, "READING_1");
    const after = await E.getExamState(id);
    expect(after.current!.key).toBe("READING_2");
    expect(after.current!.status).toBe("READY");
    expect((await db.attemptStage.findFirstOrThrow({ where: { attemptId: id, key: "READING_1" } })).autoSubmitted).toBe(true);
    expect(await code(E.saveAnswers(id, "READING_1", [{ questionId: q.id, answer: "b" }]))).toBe("STAGE_CLOSED");
    expect(JSON.parse((await db.studentAnswer.findFirstOrThrow({ where: { attemptId: id, questionId: q.id } })).answer)).toBe("a");
    await E.abandonAttempt(id);
  });

  it("allows one play per recording, continues interrupted ones, and blocks going back", async () => {
    const { id } = await E.startAttempt({ testId: "test-02", mode: "STRICT" });
    await finishStage(id, 1); await finishStage(id, 1);
    const s = await E.beginStage(id, "LISTENING_1");
    const [q1] = s.current!.questions, st = q1.stimulusId;
    expect(await E.playback(id, "LISTENING_1", st, "start")).toEqual({ positionMs: 0 });
    await E.playback(id, "LISTENING_1", st, "progress", 2400);
    expect(await E.playback(id, "LISTENING_1", st, "start")).toEqual({ positionMs: 2400 });
    expect(await E.canStreamAudio(id, st)).toBe(true);
    await E.playback(id, "LISTENING_1", st, "complete");
    expect(await code(E.playback(id, "LISTENING_1", st, "start"))).toBe("NO_REPLAY");
    expect(await E.canStreamAudio(id, st)).toBe(false);
    expect(await E.canStreamAudio(id, "test-02.listening.upper.s01")).toBe(false);
    await E.saveAnswers(id, "LISTENING_1", [{ questionId: q1.id, answer: "a" }]);
    await E.moveCursor(id, "LISTENING_1", 1);
    expect(await code(E.saveAnswers(id, "LISTENING_1", [{ questionId: q1.id, answer: "b" }]))).toBe("NO_BACKTRACK");
    // A late time record for a closed question must not cost the next answer.
    const q2 = s.current!.questions[1];
    await E.saveAnswers(id, "LISTENING_1", [{ questionId: q1.id, answer: "a", timeSpentMs: 40 }, { questionId: q2.id, answer: "c" }]);
    expect((await E.getExamState(id)).current!.answers[q2.id]).toBe("c");
    await E.saveAnswers(id, "LISTENING_1", [{ questionId: q2.id, timeSpentMs: 40 }]); // time alone never blanks an answer
    expect((await E.getExamState(id)).current!.answers[q2.id]).toBe("c");
    await E.moveCursor(id, "LISTENING_1", 0);
    expect((await E.getExamState(id)).current!.cursor).toBe(1);
    await E.abandonAttempt(id);
  });

  it("is safe when the timer and the button submit together", async () => {
    const { id } = await E.startAttempt({ testId: "test-02", mode: "STRICT" });
    const s = await E.beginStage(id, "READING_1");
    const a = await answersFor(s, 0.5);
    await E.submitStage(id, "READING_1", a, false);
    const r = await E.submitStage(id, "READING_1", a, true);
    expect(r.current!.key).toBe("READING_2");
    expect(await db.studentAnswer.count({ where: { attemptId: id } })).toBe(35);
    await E.abandonAttempt(id);
  });

  it("does not start a test with missing audio", async () => {
    broken.push("test-02.listening.router.s01");
    expect(await code(E.startAttempt({ testId: "test-02", mode: "STRICT" }))).toBe("AUDIO_MISSING");
    broken.length = 0;
  });
});

describe("practice mode", () => {
  it("has no deadline, reveals explanations and honours the chosen route and sections", async () => {
    const { id } = await E.startAttempt({ testId: "test-02", mode: "PRACTICE", sections: ["READING"], route: "UPPER" });
    const s = await E.beginStage(id, "READING_1");
    expect(s.current!.deadlineAt).toBeNull();
    const r = await E.checkAnswer(id, "READING_1", s.current!.questions.at(-1)!.id);
    expect(r.explanation.length).toBeGreaterThan(5);
    await E.submitStage(id, "READING_1", [], false);
    expect((await db.testAttempt.findUniqueOrThrow({ where: { id } })).readingRoute).toBe("UPPER");
    await E.beginStage(id, "READING_2");
    expect((await E.submitStage(id, "READING_2", [], false)).attempt.status).toBe("COMPLETED");
  });
});
