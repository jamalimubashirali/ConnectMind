import { body, endpoint, guard, HttpError, json } from "@/lib/server/http";
import { queryContext, querySchema } from "@/lib/server/workspace";
import { answerQuestion } from "@/lib/server/assistant";
import { aiSettings } from "@/lib/ai/openrouter";
export const runtime = "nodejs";
export async function POST(request: Request) { return endpoint(async()=>{
  const user=await guard(request,"query");
  const parsed=querySchema.safeParse(await body(request));
  if(!parsed.success) throw new HttpError(400,"Enter a question and choose a context scope.");
  const {question,scope,mode,requestId,rerank}=parsed.data;
  if(mode==="context"||!aiSettings().enabled)return json(await queryContext(user,question,scope));
  if(!requestId)throw new HttpError(400,"This AI request needs a unique request ID. Refresh and try again.");
  return json(await answerQuestion(request,user,question,scope,requestId,{rerank}));
}); }
