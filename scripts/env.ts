// Loads .env for standalone scripts (Next.js does this itself).
import { existsSync } from "node:fs";
if (existsSync(".env")) process.loadEnvFile(".env");
