import type { AnswerKey } from "../content/import";
import { sentenceMatches } from "../content/sentence";

/** Returns null for tasks that need evaluation (writing texts and speech). */
export function gradeObjective(key: AnswerKey, answer: unknown): { score: number; correct: string } | null {
  switch (key.type) {
    case "choice": return { score: answer === key.correct ? 1 : 0, correct: key.text };
    case "letters": return { score: typeof answer === "string" && answer.trim().toLowerCase() === key.missing.toLowerCase() ? 1 : 0, correct: key.missing };
    case "order": {
      const words = Array.isArray(answer) ? answer.map((id) => key.chunks[String(id)] ?? "") : [];
      return { score: words.length && sentenceMatches(words, key.accepted) ? 1 : 0, correct: key.accepted[0] };
    }
    default: return null;
  }
}
/** A readable form of a stored answer, for reports and exports. */
export function answerText(key: AnswerKey, answer: unknown, options?: { id: string; text: string }[]): string {
  if (answer == null) return "";
  if (key.type === "choice") return options?.find((o) => o.id === answer)?.text ?? String(answer);
  if (key.type === "order") return Array.isArray(answer) ? answer.map((id) => key.chunks[String(id)] ?? "").join(" ") : "";
  if (typeof answer === "object") return "text" in answer ? String(answer.text) : "recorded" in answer ? "(recording)" : JSON.stringify(answer);
  return String(answer);
}
