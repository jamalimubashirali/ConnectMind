import "server-only";
import type {Workspace} from "../workspace-types.ts";
import type {ContextFact} from "../preview-model.ts";
import {accessibleFacts} from "../preview-model.ts";
import {continuityPlan,parseSummary} from "../ai/continuity.ts";
import type {ContinuityTurn,StoredSummary} from "../ai/continuity.ts";
import {conversationHistory,dependencyKey,uniqueDependencies} from "../ai/history.ts";
import {summarizeConversation,ProviderError} from "../ai/openrouter.ts";
import type {AnswerClock} from "../ai/metrics.ts";
import type {SessionUser} from "./auth.ts";
import {userTransaction} from "./db.ts";
import {sourceDependency} from "./memory-sources.ts";
import {HttpError} from "./http.ts";
export type ContinuityControls={dispatch:(facts:ContextFact[])=>Promise<void>;validate:()=>Promise<void>;fetcher:typeof fetch;clock:AnswerClock};
export async function preparedContinuity(user:SessionUser,row:{id:string;current_attempt_id:string;conversation_id:string;sequence:number;scope:string},w:Workspace,controls:ContinuityControls) {
  const data=await userTransaction(user,async db=>({
    turns:(await db.query("SELECT id,sequence,current_attempt_id,question,answer_text,scope,state,dependencies FROM app.conversation_turns WHERE conversation_id=$1 AND sequence<$2 ORDER BY sequence",[row.conversation_id,row.sequence])).rows,
    summaries:w.preferences.useSummaries?(await db.query("SELECT * FROM app.conversation_summaries WHERE conversation_id=$1 AND scope=$2 ORDER BY through_sequence DESC,created_at DESC LIMIT 20",[row.conversation_id,row.scope])).rows:[],
  }),true);
  const available=(w.preferences.useMemory?accessibleFacts(w.state,user.id,Date.now(),w.people):[]).filter(f=>row.scope==="all"||f.ownerId===user.id||f.ownerId===row.scope);
  const sources=new Map(available.map(f=>[dependencyKey(sourceDependency(w,f)),f]));
  const allowed=new Set(sources.keys());
  const turns:ContinuityTurn[]=data.turns.map(t=>({id:t.id,sequence:t.sequence,attemptId:t.current_attempt_id,question:t.question,answer:t.answer_text,scope:t.scope,state:t.state,dependencies:t.dependencies}));
  if(!w.preferences.useSummaries) {
    const recent=conversationHistory(turns,row.scope,allowed);
    return {...recent,facts:recent.dependencies.map(d=>sources.get(dependencyKey(d))!),summary:undefined,summaryInfo:{summaryUsed:false}};
  }
  const stored:StoredSummary[]=data.summaries.map(s=>({fromSequence:s.from_sequence,throughSequence:s.through_sequence,text:s.summary_text,dependencies:s.dependencies,sourceHash:s.source_hash,scope:s.scope}));
  const plan=continuityPlan(turns,row.scope,allowed,stored);
  let summary=plan.cached,notice:string|undefined;
  if(plan.batch.length) {
    try {
      const facts=plan.dependencies.map(d=>sources.get(dependencyKey(d))!);
      const result=await controls.clock.measure("summary",()=>summarizeConversation(parseSummary(plan.cached?.text??"")??[],plan.input,process.env,controls.fetcher,()=>controls.dispatch(facts)));
      await controls.validate();
      await userTransaction(user,async db=>{
        // Serialize against atomic account erasure; never recreate a deleted
        // source through a late summary INSERT using an older statement snapshot.
        await db.query("SELECT pg_advisory_xact_lock(726431002)");
        const prefs=(await db.query("SELECT context_revision FROM app.user_preferences WHERE owner_id=$1 FOR SHARE",[user.id])).rows[0];
        if(prefs?.context_revision!==w.preferences.contextRevision)throw new HttpError(409,"Context settings changed. The summary was discarded.");
        const active=(await db.query("SELECT 1 FROM app.conversation_turns WHERE id=$1 AND current_attempt_id=$2 AND state='processing'",[row.id,row.current_attempt_id])).rowCount;
        if(!active)throw new HttpError(409,"This conversation changed. The summary was discarded.");
        await db.query(`INSERT INTO app.conversation_summaries(conversation_id,owner_id,scope,from_sequence,through_sequence,summary_text,dependencies,source_hash,model)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING`,[row.conversation_id,user.id,row.scope,plan.fromSequence,plan.throughSequence,result.text,JSON.stringify(plan.dependencies),plan.sourceHash,result.model]);
        await db.query("DELETE FROM app.conversation_summaries WHERE conversation_id=$1 AND scope=$2 AND from_sequence=$3 AND through_sequence<$4",[row.conversation_id,row.scope,plan.fromSequence,plan.throughSequence]);
      });
      summary={fromSequence:plan.fromSequence!,throughSequence:plan.throughSequence!,text:result.text,dependencies:plan.dependencies,sourceHash:plan.sourceHash,scope:row.scope};
    }catch(error) {
      if((error as {code?:string}).code==="42501")throw new HttpError(409,"Memory access changed. The summary was discarded.");
      if((error as {code?:string}).code==="23503")throw new HttpError(409,"This conversation or account was deleted. The summary was discarded.");
      if(!(error instanceof ProviderError)||error.status===429)throw error;
      notice="Earlier context could not be summarized. Using the available summary and recent messages.";
    }
  }
  const dependencies=uniqueDependencies([...plan.recent.dependencies,...(summary?.dependencies??[])]);
  const summarizedTurns=summary?plan.older.filter(t=>t.sequence<=summary.throughSequence).length:0;
  const omitted=plan.older.length>summarizedTurns||turns.length>plan.older.length+plan.recent.messages.length/2;
  return {messages:plan.recent.messages,dependencies,facts:dependencies.map(d=>sources.get(dependencyKey(d))!),summary:summary?.text,omitted,
    summaryInfo:{summaryUsed:!!summary,summarizedTurns,...(summary?{summaryThrough:summary.throughSequence}:{}),...(notice?{notice}:{})}};
}
