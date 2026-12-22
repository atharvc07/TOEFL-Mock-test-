import { SettingsForm } from "@/components/settings-form";
import { aiStatus, PROVIDER_LABEL } from "@/lib/ai/provider";
import { listBackups } from "@/lib/backup";
import { DEFAULT_CONFIG, getConfig } from "@/lib/config";
import { db } from "@/lib/db";
import { sttStatus } from "@/lib/speech/stt";

export const dynamic = "force-dynamic";
export default async function SettingsPage() {
  const ai = aiStatus(), stt = sttStatus();
  return (
    <div className="max-w-3xl space-y-10">
      <h1>Settings</h1>
      <section>
        <h2>AI evaluation</h2>
        <p className="mt-1 text-muted">Keys are read from the <code>.env</code> file on this computer and never reach the browser. Restart the app after a change.</p>
        <table className="tbl mt-3"><tbody>
          <tr><th scope="row">Writing and interview</th><td>{ai.ready ? `${PROVIDER_LABEL[ai.provider]}, ${ai.model}` : "Not configured. Add a free GEMINI_API_KEY to .env."}</td></tr>
          <tr><th scope="row">Transcription</th><td>{stt.ready ? stt.label : `Not ready. ${stt.hint}`}</td></tr>
          <tr><th scope="row">Pronunciation from audio</th><td>{ai.pronunciationBy ? `On, with ${PROVIDER_LABEL[ai.pronunciationBy]}. Your recordings are sent to it.` : "Off. To turn it on, set GEMINI_PRONUNCIATION=on in .env; your voice recordings are then sent to Google. Without it, Speaking scores are transcript-based and marked as incomplete."}</td></tr>
        </tbody></table>
      </section>
      <SettingsForm initial={await getConfig()} defaults={DEFAULT_CONFIG} backups={listBackups()} tests={await db.mockTest.count()} />
    </div>
  );
}
