/** Pure scoring functions. All constants come from the editable configuration. */
import type { AppConfig } from "./config";
import type { Route, Section } from "./types";

export interface ScoredItem { difficulty: number; score: number }

export const roundHalf = (n: number) => Math.min(6, Math.max(1, Math.floor(n * 2 + 0.5 + 1e-9) / 2));

export function accuracy(items: ScoredItem[]): number {
  return items.length ? items.reduce((s, i) => s + i.score, 0) / items.length : 0;
}
/** Share of difficulty-weighted points earned: harder items count more. */
export function weightedAccuracy(items: ScoredItem[], cfg: AppConfig): number {
  const w = (d: number) => cfg.scoring.difficultyWeights[String(d) as "3"] ?? 1;
  const total = items.reduce((s, i) => s + w(i.difficulty), 0);
  return total ? items.reduce((s, i) => s + w(i.difficulty) * i.score, 0) / total : 0;
}
export function chooseRoute(moduleOne: ScoredItem[], section: "READING" | "LISTENING", cfg: AppConfig): Route {
  const threshold = section === "READING" ? cfg.routing.readingThreshold : cfg.routing.listeningThreshold;
  return weightedAccuracy(moduleOne, cfg) + 1e-9 >= threshold ? "UPPER" : "LOWER";
}
export function bandFrom(table: { min: number; band: number }[], value: number): number {
  return (table.find((r) => value + 1e-9 >= r.min) ?? table[table.length - 1]).band;
}
export function adaptiveSectionBand(all: ScoredItem[], route: Route, cfg: AppConfig) {
  const adjusted = weightedAccuracy(all, cfg);
  return { adjusted, band: bandFrom(route === "UPPER" ? cfg.scoring.upperBands : cfg.scoring.lowerBands, adjusted) };
}
export function weightedBand(parts: { band: number | null; weight: number }[]): number | null {
  if (!parts.length || parts.some((p) => p.band === null)) return null;
  const total = parts.reduce((s, p) => s + p.weight, 0);
  return total ? roundHalf(parts.reduce((s, p) => s + p.band! * p.weight, 0) / total) : null;
}
/** Mean of the four section bands, rounded to the nearest half (.25 rounds up). */
export function overallBand(bands: Partial<Record<Section, number | null>>): number | null {
  const v = (["READING", "LISTENING", "WRITING", "SPEAKING"] as const).map((s) => bands[s]);
  return v.some((b) => b == null) ? null : roundHalf(v.reduce<number>((s, b) => s + b!, 0) / 4);
}
