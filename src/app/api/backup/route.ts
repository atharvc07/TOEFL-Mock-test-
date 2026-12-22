import { createBackup, listBackups } from "@/lib/backup";
import { route } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const GET = route(async () => ({ backups: listBackups() }));
export const POST = route(async () => ({ created: await createBackup(), backups: listBackups() }));
