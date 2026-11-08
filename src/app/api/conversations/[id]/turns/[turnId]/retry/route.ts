import { body, endpoint, guard, HttpError, json } from "@/lib/server/http";
import { conversationId, retryTurnSchema, sendConversationTurn } from "@/lib/server/conversations";
export const runtime = "nodejs";
export async function POST(request: Request, context: { params: Promise<{ id: string; turnId: string }> }) { return endpoint(async () => {
  const user = await guard(request, "query"), params = await context.params;
  const id = conversationId(params.id), turnId = conversationId(params.turnId), parsed = retryTurnSchema.safeParse(await body(request));
  if (!parsed.success) throw new HttpError(400, "Retry with a unique attempt identifier.");
  const page = await sendConversationTurn(request, user, id, { turnId, attemptId: parsed.data.attemptId }, true);
  return json(page, page.conversation.processing ? 202 : 200);
}); }
