import { body, endpoint, guard, HttpError, json } from "@/lib/server/http";
import { conversationId, conversationPage, deleteConversation, renameConversation, renameConversationSchema } from "@/lib/server/conversations";
export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Context) { return endpoint(async () => {
  const user = await guard(request), id = conversationId((await context.params).id);
  return json(await conversationPage(user, id, new URL(request.url).searchParams.get("beforeSequence")));
}); }
export async function PATCH(request: Request, context: Context) { return endpoint(async () => {
  const user = await guard(request, "mutation"), id = conversationId((await context.params).id), parsed = renameConversationSchema.safeParse(await body(request));
  if (!parsed.success) throw new HttpError(400, "Use a conversation title between 1 and 120 characters.");
  await renameConversation(user, id, parsed.data.title); return json({ saved: true });
}); }
export async function DELETE(request: Request, context: Context) { return endpoint(async () => {
  const user = await guard(request, "mutation"), id = conversationId((await context.params).id);
  await deleteConversation(user, id); return json({ deleted: true });
}); }
