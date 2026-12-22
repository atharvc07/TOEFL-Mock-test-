import { describe, expect, it } from "vitest";
import { ConfigSchema, DEFAULT_CONFIG as cfg } from "@/lib/config";
import { buildCTest } from "@/lib/content/ctest";
import { sentenceMatches } from "@/lib/content/sentence";
import { gradeObjective } from "@/lib/exam/grading";
import { csvCell } from "@/lib/export";
import { adaptiveSectionBand, chooseRoute, overallBand, roundHalf, weightedAccuracy, weightedBand } from "@/lib/scoring";
import { analyse } from "@/lib/speech/acoustics";
import { align } from "@/lib/speech/align";
import { readWav, writeWav } from "@/lib/speech/wav";

const items = (n: number, right: number, d = 3) => Array.from({ length: n }, (_, i) => ({ difficulty: d, score: i < right ? 1 : 0 }));

describe("scoring", () => {
  it("rounds to half bands within 1-6", () => { expect([4.74, 4.75, 4.25, 0.2, 7].map(roundHalf)).toEqual([4.5, 5, 4.5, 1, 6]); });
  it("matches the example profile: 5.0, 5.5, 4.5, 4.0 gives 5.0", () => { expect(overallBand({ READING: 5, LISTENING: 5.5, WRITING: 4.5, SPEAKING: 4 })).toBe(5); });
  it("has no overall score while a section is missing", () => { expect(overallBand({ READING: 5, LISTENING: 5, WRITING: null, SPEAKING: 5 })).toBeNull(); expect(weightedBand([{ band: 5, weight: 1 }, { band: null, weight: 1 }])).toBeNull(); });
  it("routes at the threshold, separately per section", () => {
    expect(chooseRoute(items(10, 6), "READING", cfg)).toBe("UPPER");
    expect(chooseRoute(items(10, 5), "READING", cfg)).toBe("LOWER");
    const c = { ...cfg, routing: { readingThreshold: 0.9, listeningThreshold: 0.2 } };
    expect(chooseRoute(items(10, 5), "READING", c)).toBe("LOWER");
    expect(chooseRoute(items(10, 5), "LISTENING", c)).toBe("UPPER");
  });
  it("gives harder items more weight", () => {
    const hard = [{ difficulty: 5, score: 1 }, { difficulty: 1, score: 0 }], easy = [{ difficulty: 5, score: 0 }, { difficulty: 1, score: 1 }];
    expect(weightedAccuracy(hard, cfg)).toBeGreaterThan(weightedAccuracy(easy, cfg));
  });
  it("caps the lower route and lets the upper route reach 6", () => {
    expect(adaptiveSectionBand(items(50, 50), "LOWER", cfg).band).toBe(4.5);
    expect(adaptiveSectionBand(items(50, 50), "UPPER", cfg).band).toBe(6);
    expect(adaptiveSectionBand(items(50, 0), "LOWER", cfg).band).toBe(1);
  });
  it("accepts the default configuration and rejects broken tables", () => {
    expect(ConfigSchema.safeParse(cfg).success).toBe(true);
    expect(ConfigSchema.safeParse({ ...cfg, scoring: { ...cfg.scoring, upperBands: [{ min: 0.5, band: 3 }, { min: 0.9, band: 6 }] } }).success).toBe(false);
  });
});
describe("answers", () => {
  it("builds ten gaps after the first sentence", () => {
    const { gaps, tokens } = buildCTest("Rivers shape cities. Early settlers needed clean water, fertile land and simple transport, and rivers offered these things together. Goods could travel cheaply along the water, while nearby fields produced enough food for growing towns and busy markets every year.");
    expect(gaps).toHaveLength(10);
    expect(tokens[0]).toEqual(expect.objectContaining({ v: expect.stringMatching(/^Rivers shape cities\./) }));
    for (const g of gaps) expect(g.shown + g.missing).toBe(g.word);
  });
  it("is strict about spelling", () => {
    const k = { type: "letters", missing: "ter", word: "water" } as const;
    expect([gradeObjective(k, "ter")?.score, gradeObjective(k, "tre")?.score, gradeObjective(k, null)?.score]).toEqual([1, 0, 0]);
  });
  it("accepts alternative word orders only when listed", () => {
    expect(sentenceMatches(["yesterday", "she", "left"], ["She left yesterday.", "Yesterday, she left."])).toBe(true);
    expect(sentenceMatches(["left", "she", "yesterday"], ["She left yesterday."])).toBe(false);
  });
  it("protects spreadsheets from formulas", () => { expect(csvCell("=1+1")).toBe("'=1+1"); expect(csvCell('a "b", c')).toBe('"a ""b"", c"'); expect(csvCell(-3)).toBe("-3"); });
});
describe("speech", () => {
  it("finds missing, changed, added and moved words", () => {
    expect(align("Please return the books before Friday", "please return the books before friday").accuracy).toBe(1);
    const a = align("Please return the library books before Friday", "please return library book before next friday");
    expect(a.missing).toEqual(["the"]); expect(a.substituted).toEqual([{ expected: "books", heard: "book" }]); expect(a.added).toEqual(["next"]);
    expect(align("we met there later", "we there met later").moved.length).toBeGreaterThan(0);
  });
  it("treats contractions and digits as equal", () => { expect(align("It is open until 9, and you cannot enter late", "it's open until nine and you can't enter late").accuracy).toBe(1); });
  it("scores silence as zero", () => { expect(align("Open the door", "").accuracy).toBe(0); });
  it("measures pauses from the waveform", () => {
    const sr = 16000, s = new Float32Array(sr * 6);
    for (let i = 0; i < s.length; i++) { const t = i / sr; if ((t > 1 && t < 2.5) || (t > 3.5 && t < 5)) s[i] = 0.3 * Math.sin(t * 1500); }
    const a = analyse(readWav(writeWav({ sampleRate: sr, samples: s })));
    expect(a.hasSpeech).toBe(true); expect(a.pauseCount).toBe(1); expect(a.longestPauseSec).toBeCloseTo(1, 1); expect(a.startDelaySec).toBeCloseTo(1, 1);
    expect(analyse({ sampleRate: sr, samples: new Float32Array(sr * 3) }).hasSpeech).toBe(false);
  });
});
