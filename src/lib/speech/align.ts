/** Word alignment of a Listen and Repeat transcript against the original sentence. */
export interface Alignment {
  steps: { type: "match" | "missing" | "added" | "substituted"; expected?: string; heard?: string }[];
  missing: string[]; added: string[]; substituted: { expected: string; heard: string }[]; moved: string[];
  matched: number; expectedCount: number;
  /** matched words minus half a word per addition, divided by expected words */
  accuracy: number;
}
const CONTRACTIONS: [RegExp, string][] = [
  [/\bcan't\b/g, "cannot"], [/\bwon't\b/g, "will not"], [/\bcan not\b/g, "cannot"], [/n't\b/g, " not"], [/'re\b/g, " are"],
  [/'ll\b/g, " will"], [/'ve\b/g, " have"], [/\bi'm\b/g, "i am"], [/\blet's\b/g, "let us"],
  [/\b(it|that|there|here|what|where|who|he|she)'s\b/g, "$1 is"],
];
const NUM = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const VARIANTS: Record<string, string> = { colour: "color", centre: "center", programme: "program", organise: "organize", theatre: "theater", ok: "okay", grey: "gray", metre: "meter", metres: "meters", labour: "labor", neighbour: "neighbor", favourite: "favorite" };

export function toWords(s: string): string[] {
  let t = s.toLowerCase().replace(/[’‘]/g, "'").replace(/\b(\d{1,2}):00\b/g, "$1").replace(/(\d{1,2}):(\d\d)/g, "$1 $2");
  for (const [a, b] of CONTRACTIONS) t = t.replace(a, b);
  t = t.replace(/%/g, " percent").replace(/\b\d{1,2}\b/g, (d) => {
    const n = Number(d);
    return n < 20 ? NUM[n] : TENS[Math.floor(n / 10)] + (n % 10 ? " " + NUM[n % 10] : "");
  });
  return t.replace(/-/g, " ").replace(/[^a-z0-9' ]/g, " ").replace(/(^|\s)'|'(\s|$)/g, " ").split(/\s+/).filter(Boolean).map((w) => VARIANTS[w] ?? w);
}
export function align(target: string, heardText: string): Alignment {
  const a = toWords(target), b = toWords(heardText);
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1), d[i - 1][j] + 1, d[i][j - 1] + 1);
  const steps: Alignment["steps"] = [];
  let i = a.length, j = b.length;
  while (i || j) {
    if (i && j && a[i - 1] === b[j - 1] && d[i][j] === d[i - 1][j - 1]) steps.unshift({ type: "match", expected: a[--i], heard: b[--j] });
    else if (i && j && d[i][j] === d[i - 1][j - 1] + 1) steps.unshift({ type: "substituted", expected: a[--i], heard: b[--j] });
    else if (i && d[i][j] === d[i - 1][j] + 1) steps.unshift({ type: "missing", expected: a[--i] });
    else steps.unshift({ type: "added", heard: b[--j] });
  }
  const lost = steps.filter((s) => s.type === "missing" || s.type === "substituted").map((s) => s.expected!);
  const extra = steps.filter((s) => s.type === "added" || s.type === "substituted").map((s) => s.heard!);
  const moved = lost.filter((w) => { const k = extra.indexOf(w); if (k < 0) return false; extra.splice(k, 1); return true; });
  const matched = steps.filter((s) => s.type === "match").length;
  const added = steps.filter((s) => s.type === "added").map((s) => s.heard!);
  return {
    steps, matched, expectedCount: a.length, added, moved,
    missing: steps.filter((s) => s.type === "missing").map((s) => s.expected!),
    substituted: steps.filter((s) => s.type === "substituted").map((s) => ({ expected: s.expected!, heard: s.heard! })),
    accuracy: a.length ? Math.max(0, Math.min(1, (matched - added.length * 0.5) / a.length)) : 0,
  };
}
