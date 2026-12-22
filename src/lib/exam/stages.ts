import type { TimingKey } from "../config";
import type { Route, Section, StageKey, TaskType } from "../types";

export interface StageDef { key: StageKey; section: Section; label: string; moduleLabel: string; tasks: TaskType[] | null; linear: boolean }
export const STAGES: StageDef[] = [
  { key: "READING_1", section: "READING", label: "Reading", moduleLabel: "Module 1", tasks: null, linear: false },
  { key: "READING_2", section: "READING", label: "Reading", moduleLabel: "Module 2", tasks: null, linear: false },
  { key: "LISTENING_1", section: "LISTENING", label: "Listening", moduleLabel: "Module 1", tasks: null, linear: true },
  { key: "LISTENING_2", section: "LISTENING", label: "Listening", moduleLabel: "Module 2", tasks: null, linear: true },
  { key: "WRITING_1", section: "WRITING", label: "Writing", moduleLabel: "Build a Sentence", tasks: ["BUILD_SENTENCE"], linear: false },
  { key: "WRITING_2", section: "WRITING", label: "Writing", moduleLabel: "Write an Email", tasks: ["EMAIL"], linear: false },
  { key: "WRITING_3", section: "WRITING", label: "Writing", moduleLabel: "Write for an Academic Discussion", tasks: ["DISCUSSION"], linear: false },
  { key: "SPEAKING_1", section: "SPEAKING", label: "Speaking", moduleLabel: "Listen and Repeat, Take an Interview", tasks: null, linear: true },
];
export const stageDef = (key: string) => STAGES.find((s) => s.key === key)!;
export const isAdaptive = (key: string) => key === "READING_2" || key === "LISTENING_2";
export const timingKey = (key: StageKey, r: Route | null): TimingKey => (isAdaptive(key) ? `${key}_${r ?? "LOWER"}` : key) as TimingKey;
