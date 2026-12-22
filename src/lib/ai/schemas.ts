import { z } from "zod";

/** Every value returned by a model is checked against these schemas before it is stored. */
const HALVES = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6] as const;
const Score = z.literal([...HALVES]);
const list = z.array(z.string());

export const GRAMMAR_CATEGORIES = [
  "embedded_questions", "subject_verb_agreement", "sentence_structure", "verb_tense", "articles", "prepositions",
  "plural_nouns", "word_form", "word_choice", "spelling", "punctuation", "other",
] as const;

export const WRITING_CRITERIA = ["taskCompletion", "grammar", "vocabulary", "organisation", "clarity", "coherence", "development"] as const;
export const WritingEvalSchema = z.object({
  criteria: z.object({
    taskCompletion: Score, grammar: Score, vocabulary: Score, organisation: Score, clarity: Score, coherence: Score, development: Score,
  }),
  requirementsMet: z.array(z.object({ requirement: z.string(), met: z.boolean(), comment: z.string() })),
  strengths: list, weaknesses: list, feedback: z.string(), suggestions: list,
  grammarIssues: z.array(z.object({ original: z.string(), correction: z.string(), explanation: z.string(), category: z.enum(GRAMMAR_CATEGORIES) })),
  correctedText: z.string(), improvedSample: z.string(),
});
export type WritingEval = z.infer<typeof WritingEvalSchema>;

export const INTERVIEW_CRITERIA = ["relevance", "completeness", "organisation", "naturalness", "grammar", "vocabulary", "fluency"] as const;
export const InterviewEvalSchema = z.object({
  answers: z.array(z.object({
    number: z.number().int(),
    criteria: z.object({
      relevance: Score, completeness: Score, organisation: Score, naturalness: Score, grammar: Score, vocabulary: Score, fluency: Score,
    }),
    feedback: z.string(), betterVersion: z.string(),
  })),
  strengths: list, weaknesses: list, feedback: z.string(), suggestions: list,
  grammarIssues: z.array(z.object({ original: z.string(), correction: z.string(), explanation: z.string(), category: z.enum(GRAMMAR_CATEGORIES) })),
});
export type InterviewEval = z.infer<typeof InterviewEvalSchema>;

export const PronunciationSchema = z.object({
  pronunciation: Score, intelligibility: Score, fluency: Score,
  issues: z.array(z.object({ word: z.string(), problem: z.string(), advice: z.string() })),
  comment: z.string(),
});
export type PronunciationEval = z.infer<typeof PronunciationSchema>;
