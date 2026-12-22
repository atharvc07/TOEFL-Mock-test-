export const band = (n: number | null | undefined) => (n == null ? "–" : n.toFixed(1));
export const pct = (n: number | null | undefined) => (n == null ? "–" : `${Math.round(n * 100)}%`);
export const shortDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "–");
export const clock = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
export const routeName = (r: string | null | undefined) => (r === "UPPER" ? "Upper" : r === "LOWER" ? "Lower" : "–");
