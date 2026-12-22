import { z } from "zod";
import { db } from "./db";

const minutes = z.number().min(1).max(60);
export const TimingSchema = z.object({
  READING_1: minutes, READING_2_LOWER: minutes, READING_2_UPPER: minutes,
  LISTENING_1: minutes, LISTENING_2_LOWER: minutes, LISTENING_2_UPPER: minutes,
  WRITING_1: minutes, WRITING_2: minutes, WRITING_3: minutes, SPEAKING_1: minutes,
});
export type Timing = z.infer<typeof TimingSchema>;
export type TimingKey = keyof Timing;

const band = z.number().min(1).max(6).multipleOf(0.5);
const weight = z.number().min(0).max(10);
/** Highest matching row wins. The last row must start at 0. */
const BandTable = z.array(z.object({ min: z.number().min(0).max(1), band })).min(2)
  .refine((t) => t.every((r, i) => i === 0 || r.min < t[i - 1].min) && t[t.length - 1].min === 0, "Rows must descend and end at 0");
const Bands = z.object({ reading: band, listening: band, writing: band, speaking: band, overall: band });

export const ConfigSchema = z.object({
  timing: TimingSchema,
  /** Optional per-form overrides, keyed by test number. */
  formTiming: z.record(z.string().regex(/^\d+$/), TimingSchema.partial()),
  repeatSeconds: z.array(z.number().min(4).max(30)).length(7),
  interviewSeconds: z.number().min(15).max(90),
  routing: z.object({ readingThreshold: z.number().min(0).max(1), listeningThreshold: z.number().min(0).max(1) }),
  scoring: z.object({
    difficultyWeights: z.record(z.enum(["1", "2", "3", "4", "5"]), z.number().min(0.1).max(5)),
    upperBands: BandTable, lowerBands: BandTable, buildBands: BandTable, repeatBands: BandTable,
    writingWeights: z.object({ BUILD_SENTENCE: weight, EMAIL: weight, DISCUSSION: weight }),
    speakingWeights: z.object({ REPEAT: weight, INTERVIEW: weight }),
  }),
  targets: Bands,
  profile: Bands,
});
export type AppConfig = z.infer<typeof ConfigSchema>;

export const DEFAULT_CONFIG: AppConfig = {
  timing: {
    READING_1: 21, READING_2_LOWER: 9, READING_2_UPPER: 9,
    LISTENING_1: 18, LISTENING_2_LOWER: 7, LISTENING_2_UPPER: 11,
    WRITING_1: 6, WRITING_2: 7, WRITING_3: 10, SPEAKING_1: 8,
  },
  formTiming: {},
  repeatSeconds: [8, 8, 9, 10, 11, 12, 12],
  interviewSeconds: 45,
  routing: { readingThreshold: 0.6, listeningThreshold: 0.6 },
  scoring: {
    difficultyWeights: { "1": 0.8, "2": 0.9, "3": 1, "4": 1.15, "5": 1.3 },
    upperBands: [
      { min: 0.94, band: 6 }, { min: 0.86, band: 5.5 }, { min: 0.77, band: 5 }, { min: 0.67, band: 4.5 },
      { min: 0.56, band: 4 }, { min: 0.45, band: 3.5 }, { min: 0, band: 3 },
    ],
    lowerBands: [
      { min: 0.88, band: 4.5 }, { min: 0.76, band: 4 }, { min: 0.64, band: 3.5 }, { min: 0.52, band: 3 },
      { min: 0.4, band: 2.5 }, { min: 0.28, band: 2 }, { min: 0.15, band: 1.5 }, { min: 0, band: 1 },
    ],
    buildBands: [
      { min: 1, band: 6 }, { min: 0.9, band: 5.5 }, { min: 0.8, band: 5 }, { min: 0.7, band: 4.5 }, { min: 0.6, band: 4 },
      { min: 0.5, band: 3.5 }, { min: 0.4, band: 3 }, { min: 0.3, band: 2.5 }, { min: 0.2, band: 2 }, { min: 0.1, band: 1.5 }, { min: 0, band: 1 },
    ],
    repeatBands: [
      { min: 0.97, band: 6 }, { min: 0.93, band: 5.5 }, { min: 0.87, band: 5 }, { min: 0.8, band: 4.5 }, { min: 0.7, band: 4 },
      { min: 0.6, band: 3.5 }, { min: 0.48, band: 3 }, { min: 0.36, band: 2.5 }, { min: 0.24, band: 2 }, { min: 0.1, band: 1.5 }, { min: 0, band: 1 },
    ],
    writingWeights: { BUILD_SENTENCE: 0.25, EMAIL: 0.35, DISCUSSION: 0.4 },
    speakingWeights: { REPEAT: 0.4, INTERVIEW: 0.6 },
  },
  targets: { reading: 6, listening: 6, writing: 6, speaking: 6, overall: 6 },
  profile: { reading: 5, listening: 5.5, writing: 4.5, speaking: 4, overall: 5 },
};

export async function getConfig(): Promise<AppConfig> {
  const row = await db.setting.findUnique({ where: { key: "config" } });
  if (!row) return DEFAULT_CONFIG;
  const parsed = ConfigSchema.safeParse({ ...DEFAULT_CONFIG, ...JSON.parse(row.value) });
  return parsed.success ? parsed.data : DEFAULT_CONFIG;
}
export async function saveConfig(input: unknown): Promise<AppConfig> {
  const value = ConfigSchema.parse(input);
  const json = JSON.stringify(value);
  await db.setting.upsert({ where: { key: "config" }, update: { value: json }, create: { key: "config", value: json } });
  return value;
}
export function durationSec(config: AppConfig, testNumber: number, key: TimingKey): number {
  return Math.round((config.formTiming[String(testNumber)]?.[key] ?? config.timing[key]) * 60);
}
