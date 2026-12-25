export type Section = "READING" | "LISTENING" | "WRITING" | "SPEAKING";
export const SECTIONS: Section[] = ["READING", "LISTENING", "WRITING", "SPEAKING"];
export type Mode = "STRICT" | "PRACTICE";
export type Route = "LOWER" | "UPPER";
export type StageKey =
  | "READING_1" | "READING_2" | "LISTENING_1" | "LISTENING_2"
  | "WRITING_1" | "WRITING_2" | "WRITING_3" | "SPEAKING_1";
export type TaskType =
  | "COMPLETE_WORDS" | "DAILY_LIFE" | "ACADEMIC_PASSAGE"
  | "RESPOND" | "CONVERSATION" | "ANNOUNCEMENT" | "TALK"
  | "BUILD_SENTENCE" | "EMAIL" | "DISCUSSION" | "REPEAT" | "INTERVIEW";

export const SECTION_LABEL: Record<Section, string> = {
  READING: "Reading", LISTENING: "Listening", WRITING: "Writing", SPEAKING: "Speaking",
};
export const TASK_LABEL: Record<TaskType, string> = {
  COMPLETE_WORDS: "Complete the Words",
  DAILY_LIFE: "Read in Daily Life",
  ACADEMIC_PASSAGE: "Read an Academic Passage",
  RESPOND: "Listen and Choose a Response",
  CONVERSATION: "Listen to a Conversation",
  ANNOUNCEMENT: "Listen to an Announcement",
  TALK: "Listen to an Academic Talk",
  BUILD_SENTENCE: "Build a Sentence",
  EMAIL: "Write an Email",
  DISCUSSION: "Write for an Academic Discussion",
  REPEAT: "Listen and Repeat",
  INTERVIEW: "Take an Interview",
};
export const SKILL_LABEL: Record<string, string> = {
  main_idea: "Main idea", detail: "Supporting details", inference: "Inference", vocabulary: "Vocabulary in context",
  purpose: "Purpose", relationship: "Logical relationships", insertion: "Sentence insertion", organisation: "Organisation",
  context: "Context", attitude: "Speaker attitude", function: "Function of a statement", prediction: "Prediction",
  word_completion: "Word completion and spelling", response: "Choosing a spoken response",
  embedded_question: "Embedded questions", sentence_structure: "Sentence structure",
};

export interface PublicOption { id: string; text: string }
export interface PublicQuestion {
  id: string; stimulusId: string; taskType: TaskType;
  prompt?: string; options?: PublicOption[]; gap?: number;
  chunks?: PublicOption[]; end?: string; hasExtra?: boolean;
}
export type GapToken = { t: "text"; v: string } | { t: "gap"; questionId: string; shown: string; length: number };
export interface PublicStimulus {
  id: string; taskType: TaskType; hasAudio: boolean;
  title?: string; kind?: string; text?: string; tokens?: GapToken[]; setting?: string; context?: string;
  situation?: string; to?: string; requirements?: string[];
  course?: string; professor?: { name: string; text: string }; students?: { name: string; text: string }[];
  scenario?: string; topic?: string; question?: string; responseSec?: number;
}
export type AnswerValue = string | string[] | { subject?: string; text: string } | { recorded: true } | null;

/** The server's clock for one stage. The time left does not change before `pausedUntil`. */
export interface StageClock { deadlineAt: string | null; pausedUntil: string | null; serverNow: string }
export interface ExamState {
  attempt: {
    id: string; testId: string; testNumber: number; title: string; number: number; mode: Mode; status: string;
    sections: Section[];
  };
  steps: { key: StageKey; section: Section; label: string; done: boolean }[];
  current: null | {
    key: StageKey; section: Section; label: string; moduleLabel: string; status: "READY" | "ACTIVE";
    startsSection: boolean; durationSec: number; itemCount: number;
    deadlineAt: string | null; pausedUntil: string | null; startedAt: string | null; serverNow: string; cursor: number;
    stimuli: PublicStimulus[]; questions: PublicQuestion[]; answers: Record<string, AnswerValue>;
    playbacks: Record<string, { positionMs: number; completed: boolean }>;
  };
}
