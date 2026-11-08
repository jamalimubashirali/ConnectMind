import {body,endpoint,guard,HttpError,json} from "@/lib/server/http";
import {deleteAccount,deleteAccountSchema} from "@/lib/server/account";
export const runtime="nodejs";
export async function POST(request:Request){return endpoint(async()=>{
  const user=await guard(request,"mutation"),input=deleteAccountSchema.safeParse(await body(request,2048));
  if(!input.success)throw new HttpError(400,"Enter your password and type DELETE MY ACCOUNT to confirm.");
  await deleteAccount(request,user,input.data.password);return json({deleted:true});
});}
