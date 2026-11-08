import { body, endpoint, guard, HttpError, json } from "@/lib/server/http";
import { suggestionsSchema } from "@/lib/server/workspace";
import { extractionMessage, suggestMemories } from "@/lib/server/assistant";
export const runtime = "nodejs";
export async function POST(request: Request) { return endpoint(async () => {
  const user = await guard(request, "query");
  const parsed = suggestionsSchema.safeParse(await body(request));
  if (!parsed.success) throw new HttpError(400, "Choose one of your messages to find possible memories.");
  const source = "messageId" in parsed.data ? parsed.data.messageId : undefined;
  const message = "message" in parsed.data ? parsed.data.message : await extractionMessage(user, parsed.data.messageId);
  return json(await suggestMemories(request, user, message, parsed.data.requestId, source));
}); }
