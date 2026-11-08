import { body, endpoint, guard, HttpError, json } from "@/lib/server/http";
import { createConversation, createConversationSchema, listConversations } from "@/lib/server/conversations";
export const runtime = "nodejs";
export async function GET(request: Request) { return endpoint(async () => { const params = new URL(request.url).searchParams; return json(await listConversations(await guard(request), params.get("cursor"), params.get("q") ?? "")); }); }
export async function POST(request: Request) { return endpoint(async () => {
  const user = await guard(request, "mutation"), parsed = createConversationSchema.safeParse(await body(request));
  if (!parsed.success) throw new HttpError(400, "A new conversation needs a unique identifier.");
  return json({ conversation: await createConversation(user, parsed.data.conversationId) });
}); }
