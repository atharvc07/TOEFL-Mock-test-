// Creates .env from .env.example on first install so `prisma migrate dev` works immediately.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
mkdirSync("data", { recursive: true });
if (!existsSync(".env") && existsSync(".env.example")) {
  copyFileSync(".env.example", ".env");
  console.log("Created .env from .env.example");
}
