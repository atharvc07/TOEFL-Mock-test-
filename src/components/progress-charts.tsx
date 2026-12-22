"use client";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { shortDate } from "@/lib/format";

export interface Point { label: string; date: string; value: number | null }
/** One measure per chart: section bands often coincide, so shared axes would hide lines behind each other. */
export function ScoreChart({ title, points, target, tall }: { title: string; points: Point[]; target: number; tall?: boolean }) {
  const data = points.filter((p) => p.value !== null);
  return (
    <figure>
      <figcaption className="mb-2 font-medium">{title}{data.length > 0 && <span className="text-muted"> · latest {data.at(-1)!.value!.toFixed(1)}</span>}</figcaption>
      {data.length === 0 ? <p className="text-muted">No scores yet.</p> : (
        <div style={{ height: tall ? 260 : 170 }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 20, right: 16, bottom: 0, left: -22 }}>
              <CartesianGrid vertical={false} stroke="#e7e7e7" />
              <XAxis dataKey="label" tick={{ fill: "#666", fontSize: 13 }} tickLine={false} axisLine={{ stroke: "#cfd5d1" }} minTickGap={24} padding={{ left: 12, right: 12 }} />
              <YAxis domain={[1, 6]} ticks={[1, 2, 3, 4, 5, 6]} tick={{ fill: "#666", fontSize: 13 }} tickLine={false} axisLine={false} />
              <ReferenceLine y={target} stroke="#59645e" strokeDasharray="4 4" label={target < 6 ? { value: "Target", position: "insideTopLeft", fill: "#59645e", fontSize: 13 } : { value: "Target", position: "insideBottomLeft", fill: "#59645e", fontSize: 13 }} />
              <Tooltip cursor={{ stroke: "#b9c3bd" }} content={({ active, payload }) => {
                const p = active && payload?.[0]?.payload as Point | undefined;
                return p ? <div className="panel px-3 py-2 text-sm"><strong className="font-semibold">{p.value!.toFixed(1)}</strong> · {p.label}<br /><span className="text-muted">{shortDate(p.date)}</span></div> : null;
              }} />
              <Line dataKey="value" type="linear" stroke="#1d5a40" strokeWidth={2} dot={{ r: 4, fill: "#1d5a40", stroke: "#fff", strokeWidth: 2 }} activeDot={{ r: 6 }} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </figure>
  );
}
