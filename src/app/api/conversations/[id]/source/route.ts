import { endpoint, guard, json } from "@/lib/server/http";
import { conversationId, savedUserMessage } from "@/lib/server/conversations";
export const runtime = "nodejs";
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) { return endpoint(async () => {
  const user = await guard(request), id = conversationId((await context.params).id);
  const messageId = conversationId(new URL(request.url).searchParams.get("messageId") ?? "");
  return json(await savedUserMessage(user, id, messageId));
}); }
