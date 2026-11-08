import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {evaluationFailure} from "./evaluation-outcome.mjs";
export async function liveContinuity({request,admin,userId,report}) {
  const controls=await request("/api/workspace");
  assert.equal((await request("/api/account/preferences",{expectedRevision:controls.value.preferences.revision,useMemory:false},"PATCH")).status,200);
  const conversationId=randomUUID();assert.equal((await request("/api/conversations",{conversationId})).status,200);
  let last;
  await admin.query("BEGIN");
  try {
    for(let sequence=1;sequence<=18;sequence++) {
      const turnId=randomUUID(),attemptId=randomUUID();last=turnId;
      const question=sequence===1?"My fictional prototype is called Cedar Meridian.":"Let us discuss fictional planning step "+sequence+".";
      await admin.query(`INSERT INTO app.conversation_turns(id,conversation_id,owner_id,sequence,question,scope,state,current_attempt_id,answer_text,mode,finished_at)
        VALUES($1,$2,$3,$4,$5,'all','completed',$6,'We can consider one small feature at a time.','ai',now())`,[turnId,conversationId,userId,sequence,question,attemptId]);
      await admin.query("INSERT INTO app.conversation_attempts(id,turn_id,conversation_id,owner_id) VALUES($1,$2,$3,$4)",[attemptId,turnId,conversationId,userId]);
    }
    await admin.query("UPDATE app.conversations SET next_sequence=19 WHERE id=$1",[conversationId]);await admin.query("COMMIT");
  }catch(error){await admin.query("ROLLBACK");throw error;}
  report.seededFixtureTurns=18;report.memoryUse=false;
  console.log("Running fictional long-chat recall; at most two model calls, with no memory embedding or rerank request.");
  const start=Date.now(),body={turnId:randomUUID(),attemptId:randomUUID(),question:"Which prototype name did I choose near the start of this fictional conversation?",scope:"all",afterTurnId:last,rerank:false};
  const response=await request("/api/conversations/"+conversationId+"/turns",body);
  report.httpStatus=response.status;report.elapsedMs=Date.now()-start;
  report.totalProviderCalls=(await admin.query("SELECT coalesce(sum(provider_calls),0)::int AS calls FROM app.ai_requests WHERE owner_id=$1",[userId])).rows[0].calls;
  assert(report.totalProviderCalls<=2,"Continuity check exceeded its two-call bound.");
  if(response.status!==200){Object.assign(report,evaluationFailure(response.status,response.value));process.exitCode=1;return;}
  const reply=response.value.turns.at(-1).reply;
  report.answer=reply.text;report.history=reply.history;report.timings=reply.timings;
  report.summaryNotes=(await admin.query("SELECT summary_text FROM app.conversation_summaries WHERE owner_id=$1 ORDER BY created_at DESC LIMIT 1",[userId])).rows.map(row=>JSON.parse(row.summary_text))[0]??[];
  report.checks={summaryUsed:reply.history.summaryUsed===true,earlyNameRecalled:/Cedar\s+Meridian/i.test(reply.text),sixRecentPairs:reply.history.turnsUsed===6,noCanonicalMemoryFacts:reply.facts.length===0,exactCallCount:report.totalProviderCalls===2};
  report.status=Object.values(report.checks).every(Boolean)?"passed":"quality_failed";
  if(report.status!=="passed")process.exitCode=1;
  console.log(report.status.toUpperCase()+" fictional long-chat recall in "+report.elapsedMs+" ms.");
}
