import { DEFAULT_CONFIG, getConfig, saveConfig } from "@/lib/config";
import { route } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const GET = route(async () => ({ config: await getConfig(), defaults: DEFAULT_CONFIG }));
export const PUT = route(async (req: Request) => ({ config: await saveConfig(await req.json()) }));
