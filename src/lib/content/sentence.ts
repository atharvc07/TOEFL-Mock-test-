/** Word-order comparison for Build a Sentence: ignores case, spacing and terminal punctuation only. */
export function normalizeSentence(s: string): string {
  return s.toLowerCase().replace(/[’‘]/g, "'").replace(/[.?!,;:]/g, " ").replace(/\s+/g, " ").trim();
}
export function joinChunks(chunks: string[]): string {
  return chunks.join(" ").replace(/\s+/g, " ").trim();
}
export function sentenceMatches(chunks: string[], accepted: string[]): boolean {
  const s = normalizeSentence(joinChunks(chunks));
  return s.length > 0 && accepted.some((a) => normalizeSentence(a) === s);
}
