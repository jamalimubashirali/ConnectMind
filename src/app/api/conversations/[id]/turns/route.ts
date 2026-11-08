import { body, endpoint, guard, HttpError, json } from "@/lib/server/http";
import { conversationId, sendConversationTurn, sendTurnSchema } from "@/lib/server/conversations";
export const runtime = "nodejs";
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) { return endpoint(async () => {
  const user = await guard(request, "query"), id = conversationId((await context.params).id), parsed = sendTurnSchema.safeParse(await body(request));
  if (!parsed.success) throw new HttpError(400, "Enter a message and refresh the conversation before sending.");
  const page = await sendConversationTurn(request, user, id, parsed.data);
  return json(page, page.conversation.processing ? 202 : 200);
}); }
