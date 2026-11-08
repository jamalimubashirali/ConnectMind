import {body,endpoint,guard,HttpError,json} from "@/lib/server/http";
import {preferencesSchema,updatePreferences} from "@/lib/server/preferences";
import {workspace} from "@/lib/server/workspace";
export const runtime="nodejs";
export async function PATCH(request:Request){return endpoint(async()=>{
  const user=await guard(request,"mutation"),input=preferencesSchema.safeParse(await body(request));
  if(!input.success)throw new HttpError(400,"Choose a setting and its current revision.");
  await updatePreferences(user,input.data);return json({workspace:await workspace(user)});
});}
