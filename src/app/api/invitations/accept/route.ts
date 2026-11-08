import { body, endpoint, guard, HttpError, json } from "@/lib/server/http";
import { acceptInvitation, invitationSchema } from "@/lib/server/workspace";
export const runtime = "nodejs";
export async function POST(request: Request) { return endpoint(async()=>{
  const user=await guard(request,"mutation");
  const parsed=invitationSchema.safeParse(await body(request));
  if(!parsed.success) throw new HttpError(400,"This invitation is invalid.");
  await acceptInvitation(user,parsed.data.token);
  return json({accepted:true});
}); }
