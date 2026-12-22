import "./env";
import { createBackup } from "../src/lib/backup";
import { db } from "../src/lib/db";

createBackup().then((b) => console.log(`Saved data/backups/${b.name} (${Math.round(b.bytes / 1024)} KB)`)).finally(() => db.$disconnect());
