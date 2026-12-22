import { z } from "zod";

/** Authoring format of content/tests/test-NN.json. Counts mirror the published January 2026 blueprint. */
export const SKILLS = [
  "main_idea", "detail", "inference", "vocabulary", "purpose", "relationship",
  "insertion", "organisation", "context", "attitude", "function", "prediction",
] as const;

const text = z.string().trim().min(1);
export const McqSchema = z.object({
  q: text,
  skill: z.enum(SKILLS),
  answer: text,
  wrong: z.array(text).length(3),
  why: text,
  d: z.number().int().min(1).max(5),
}).strict();

const CTest = z.object({ title: text, subject: text, text, d: z.number().int().min(1).max(5) }).strict();
const Daily = (n: number) => z.object({ kind: text, title: text, text, questions: z.array(McqSchema).length(n) }).strict();
const Passage = z.object({ title: text, subject: text, text, questions: z.array(McqSchema).length(5) }).strict();

const Respond = z.object({
  say: text, answer: text, wrong: z.array(text).length(3), why: text, d: z.number().int().min(1).max(5),
}).strict();
const Gender = z.enum(["F", "M"]);
const Conversation = z.object({
  title: text, setting: text,
  speakers: z.array(z.object({ name: text, role: text, voice: Gender }).strict()).min(2).max(3),
  lines: z.array(z.tuple([text, text])).min(6),
  questions: z.array(McqSchema).length(2),
}).strict();
const Announcement = z.object({ title: text, setting: text, voice: Gender, text, questions: z.array(McqSchema).length(2) }).strict();
const Talk = z.object({ title: text, subject: text, voice: Gender, text, questions: z.array(McqSchema).length(4) }).strict();

const Build = z.object({
  context: text,
  chunks: z.array(text).min(4).max(9),
  extra: text.optional(),
  answer: text,
  alternatives: z.array(text).default([]),
  why: text,
  d: z.number().int().min(1).max(5),
}).strict();

export const TestContentSchema = z.object({
  number: z.number().int().min(1).max(25),
  title: text,
  topics: z.array(text).min(4),
  reading: z.object({
    router: z.object({
      completeWords: z.array(CTest).length(2),
      dailyLife: z.tuple([Daily(2), Daily(3)]),
      academic: z.array(Passage).length(2),
    }).strict(),
    lower: z.object({ completeWords: z.array(CTest).length(1), dailyLife: z.tuple([Daily(2), Daily(3)]) }).strict(),
    upper: z.object({ completeWords: z.array(CTest).length(1), academic: z.array(Passage).length(1) }).strict(),
  }).strict(),
  listening: z.object({
    router: z.object({
      respond: z.array(Respond).length(12), conversations: z.array(Conversation).length(3),
      announcements: z.array(Announcement).length(2), talks: z.array(Talk).length(2),
    }).strict(),
    lower: z.object({
      respond: z.array(Respond).length(9), conversations: z.array(Conversation).length(2),
      announcements: z.array(Announcement).length(2),
    }).strict(),
    upper: z.object({
      respond: z.array(Respond).length(3), conversations: z.array(Conversation).length(2),
      announcements: z.array(Announcement).length(1), talks: z.array(Talk).length(2),
    }).strict(),
  }).strict(),
  writing: z.object({
    build: z.array(Build).length(10),
    email: z.object({ situation: text, to: text, requirements: z.array(text).min(3).max(4), sample: text }).strict(),
    discussion: z.object({
      course: text, professor: z.object({ name: text, text }).strict(),
      students: z.array(z.object({ name: text, text }).strict()).length(2), sample: text,
    }).strict(),
  }).strict(),
  speaking: z.object({
    repeat: z.object({ scenario: text, voice: Gender, sentences: z.array(text).length(7) }).strict(),
    interview: z.object({ topic: text, intro: text, voice: Gender, questions: z.array(text).length(4) }).strict(),
  }).strict(),
}).strict();

export type TestContent = z.infer<typeof TestContentSchema>;
export type Mcq = z.infer<typeof McqSchema>;
