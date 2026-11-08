import { body, endpoint, guard, HttpError, json } from "@/lib/server/http";
import { action, actionSchema, workspace } from "@/lib/server/workspace";
export const runtime = "nodejs";
export async function POST(request: Request) {
  return endpoint(async()=>{
    const user=await guard(request,"mutation");
    const parsed=actionSchema.safeParse(await body(request));
    if(!parsed.success) throw new HttpError(400,"Check the fields in this request.");
    if(parsed.data.type==="invitation.create") await guard(request,"invite");
    const warning=await action(user,parsed.data);
    return json({ workspace:await workspace(user),warning });
  });
}
