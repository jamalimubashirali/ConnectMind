import { endpoint, guard, json } from "@/lib/server/http";
import { workspace } from "@/lib/server/workspace";
export const runtime = "nodejs";
export async function GET(request: Request) { return endpoint(async()=>json(await workspace(await guard(request)))); }
