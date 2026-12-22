/** C-test gapping: from the second sentence on, the second half of every second eligible word is removed. */
export interface Gap { index: number; word: string; shown: string; missing: string }
export type CToken = { t: "text"; v: string } | ({ t: "gap" } & Gap);

const MAX_GAPS = 10;

export function buildCTest(text: string): { tokens: CToken[]; gaps: Gap[] } {
  const firstEnd = text.search(/[.!?]\s/);
  const start = firstEnd < 0 ? 0 : firstEnd + 1;
  const tokens: CToken[] = [{ t: "text", v: text.slice(0, start) }];
  const gaps: Gap[] = [];
  const parts = text.slice(start).split(/(\s+)/);
  let due = 0;
  let sentenceStart = true;
  const push = (v: string) => {
    const last = tokens[tokens.length - 1];
    if (last.t === "text") last.v += v; else tokens.push({ t: "text", v });
  };
  for (const part of parts) {
    if (!part || /^\s+$/.test(part)) { push(part); continue; }
    const m = part.match(/^([("“]*)([A-Za-z]+)([.,;:!?)"”]*)$/);
    const word = m?.[2] ?? "";
    // Proper nouns, numbers, hyphenated words and one/two-letter words are never gapped.
    const eligible = word.length >= 3 && (word === word.toLowerCase() || sentenceStart);
    due++;
    if (eligible && !sentenceStart && due >= 2 && gaps.length < MAX_GAPS) {
      const keep = Math.floor(word.length / 2);
      const gap = { index: gaps.length, word, shown: word.slice(0, keep), missing: word.slice(keep) };
      gaps.push(gap);
      push(m![1]);
      tokens.push({ t: "gap", ...gap });
      push(m![3]);
      due = 0;
    } else push(part);
    sentenceStart = /[.!?]["”)]*$/.test(part);
  }
  return { tokens, gaps };
}
