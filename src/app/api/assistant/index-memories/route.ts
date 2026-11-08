import { z } from "zod";
import { body, endpoint, guard, HttpError, json } from "@/lib/server/http";
import { indexProgress, prepareMemories } from "@/lib/server/memory-index";
export const runtime = "nodejs";
export async function GET(request: Request) { return endpoint(async () => json(await indexProgress(await guard(request)))); }
export async function POST(request: Request) { return endpoint(async () => {
  const user = await guard(request, "query"), value = z.strictObject({ requestId: z.uuid() }).safeParse(await body(request));
  if (!value.success) throw new HttpError(400, "Search preparation needs a unique request identifier.");
  return json(await prepareMemories(request, user, value.data.requestId));
}); }
