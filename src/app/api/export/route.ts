import { AppError, route } from "@/lib/errors";
import { exportAudio, exportCsv, exportJson, exportWriting } from "@/lib/export";

const file = (body: BodyInit, name: string, type: string) => new Response(body, { headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${name}"` } });

export const GET = route(async (req: Request) => {
  const p = new URL(req.url).searchParams;
  const attempt = p.get("attempt") ?? undefined;
  const tag = attempt ? `attempt-${attempt.slice(-6)}` : `all-${new Date().toISOString().slice(0, 10)}`;
  switch (p.get("type")) {
    case "csv": return file(await exportCsv(attempt), `toefl-answers-${tag}.csv`, "text/csv; charset=utf-8");
    case "json": return file(await exportJson(attempt), `toefl-data-${tag}.json`, "application/json");
    case "audio": return file(new Uint8Array(await exportAudio(attempt)), `toefl-recordings-${tag}.zip`, "application/zip");
    case "writing": {
      if (!attempt) throw new AppError("Choose an attempt to export its writing report.");
      const w = await exportWriting(attempt);
      return file(w.text, w.name, "text/markdown; charset=utf-8");
    }
    default: throw new AppError("Unknown export type.");
  }
});
