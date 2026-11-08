import "server-only";
import {z} from "zod";
import type {SessionUser} from "./auth.ts";
import {eraseIdentity,getAuth,verifiedSession} from "./auth.ts";
import {userTransaction} from "./db.ts";
import {HttpError} from "./http.ts";
import {accountControls} from "./preferences.ts";
import type {QueryResult} from "pg";
export const deleteAccountSchema=z.strictObject({password:z.string().min(1).max(128),confirmation:z.literal("DELETE MY ACCOUNT")});
export async function accountBudget(user:SessionUser,kind:"account-delete"|"account-export") {
  const allowed=await userTransaction(user,async db=>(await db.query("SELECT app.take_account_budget($1) AS allowed",[kind])).rows[0].allowed);
  if(!allowed)throw new HttpError(429,"This account action has reached its hourly limit. Please try later.");
}
export async function deleteAccount(request:Request,user:SessionUser,password:string) {
  await accountBudget(user,"account-delete");
  const session=await verifiedSession(request.headers);
  if(session?.user.id!==user.id)throw new HttpError(401,"Sign in again before deleting your account.");
  try {await getAuth().api.verifyPassword({headers:request.headers,body:{password}});}
  catch {throw new HttpError(400,"The password could not be verified. Your account was not deleted.");}
  try {
    if(!await eraseIdentity(user.id,session.session.id))throw new HttpError(401,"Your session ended. Your account was not deleted.");
  }catch(error) {
    if((error as {code?:string}).code==="P0001")throw new HttpError(409,"Wait for your current reply or memory preparation to finish, then delete your account.");
    throw error;
  }
}
const EXPORT_QUERIES=[
  {type:"memory",table:"app.memories",keys:["id"],columns:"id,owner_id,category,status,source_label,current_version,suggestion_evidence,source_turn_id,created_at,updated_at",where:"owner_id=app.actor_id()"},
  {type:"memory_version",table:"app.memory_versions",keys:["memory_id","version"],columns:"memory_id,version,body,source_turn_id,source_evidence,reviewed_source,created_at",where:"owner_id=app.actor_id()"},
  {type:"conversation",table:"app.conversations",keys:["id"],columns:"id,title,created_at,updated_at",where:"owner_id=app.actor_id()"},
  {type:"turn",table:"app.conversation_turns",keys:["id"],columns:"id,conversation_id,assistant_id,sequence,question,scope,state,answer_text,reply_facts,source_ids,mode,model,retrieval,history_info,timings,error_message,extraction_state,rerank_enabled,memory_enabled,created_at,finished_at",where:"owner_id=app.actor_id()"},
  {type:"conversation_summary",table:"app.conversation_summaries",keys:["id"],columns:"id,conversation_id,scope,from_sequence,through_sequence,summary_text,model,created_at",where:"owner_id=app.actor_id()"},
  {type:"connection",table:"app.connections",keys:["id"],columns:"id,user_a,user_b,label_a_to_b,label_b_to_a,status,created_at,updated_at",where:"app.actor_id() IN(user_a,user_b)"},
  {type:"published_share",table:"app.grants",keys:["id"],columns:"id,recipient_id,memory_id,version,shared_text,category,active,expires_at,published_at,revoked_at",date:"published_at",where:"owner_id=app.actor_id()"},
  {type:"invitation",table:"app.invitations",keys:["id"],columns:"id,recipient_email,relationship,status,delivery_status,expires_at,created_at",where:"inviter_id=app.actor_id()"},
  {type:"activity",table:"app.audit_events",keys:["id"],columns:"id,actor_id,recipient_id,event_type,title,detail,created_at",where:"owner_id=app.actor_id()"},
  {type:"ai_usage",table:"app.ai_requests",keys:["id"],columns:"id,kind,state,provider_calls,created_at,finished_at",where:"owner_id=app.actor_id()"},
] as const;
export async function exportAccount(request:Request,user:SessionUser) {
  await accountBudget(user,"account-export");
  const startedAt=new Date().toISOString(),encoder=new TextEncoder();
  const controls=await userTransaction(user,db=>accountControls(db),true);
  async function* records():AsyncGenerator<Record<string,unknown>,void,unknown> {
    yield {type:"export_manifest",format:"ConnectedMind NDJSON",version:1,startedAt,createdBefore:startedAt,consistency:"Records created before this cutoff are paged as read. Concurrent edits or deletions may affect later records. A final export_complete record confirms completion."};
    yield {type:"account",data:{id:user.id,name:user.name,email:user.email}};
    yield {type:"controls",data:controls};
    const counts:Record<string,number>={};
    for(const stage of EXPORT_QUERIES) {
      let cursor:unknown[]|null=null;counts[stage.type]=0;
      while(true) {
        if(request.signal.aborted||Date.now()-Date.parse(startedAt)>300000)throw new Error("Export interrupted.");
        if((await verifiedSession(request.headers))?.user.id!==user.id)throw new HttpError(401,"Your export session ended.");
        const keys=[...stage.keys],date="date" in stage?stage.date:"created_at";
        const after:string=cursor?` AND (${keys.join(",")})>(${keys.map((_,i)=>"$"+(i+2)+(i===1?"::integer":"::uuid")).join(",")})`:"";
        const result:QueryResult<Record<string,unknown>>=await userTransaction(user,db=>db.query<Record<string,unknown>>(`SELECT ${stage.columns} FROM ${stage.table} WHERE ${stage.where} AND ${date}<=$1::timestamptz${after} ORDER BY ${keys.join(",")} LIMIT 50`,[startedAt,...(cursor??[])]),true);
        if((await verifiedSession(request.headers))?.user.id!==user.id)throw new HttpError(401,"Your export session ended.");
        for(const row of result.rows){counts[stage.type]++;yield {type:stage.type,data:row};}
        if(result.rows.length<50)break;
        const last:Record<string,unknown>=result.rows.at(-1)!;cursor=keys.map(key=>last[key]);
      }
    }
    if((await verifiedSession(request.headers))?.user.id!==user.id)throw new HttpError(401,"Your export session ended.");
    yield {type:"export_complete",counts,finishedAt:new Date().toISOString()};
  }
  const iterator=records();
  return new Response(new ReadableStream<Uint8Array>({
    async pull(controller){try{const next=await iterator.next();if(next.done)controller.close();else controller.enqueue(encoder.encode(JSON.stringify(next.value)+"\n"));}catch{controller.error(new Error("The export was interrupted. Sign in and download again."));}},
    async cancel(){await iterator.return(undefined);},
  }),{headers:{"Content-Type":"application/x-ndjson; charset=utf-8","Content-Disposition":`attachment; filename="connectedmind-export-${startedAt.slice(0,10)}.ndjson"`,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
