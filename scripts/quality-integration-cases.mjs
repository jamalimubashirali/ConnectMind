import { randomUUID } from "node:crypto";

// All content here is fictional and every inference goes to the loopback mock.
export async function qualityCases({ a, b, c, Client, admin, asActor, expect, pass, prepare, publish, requests, setMock, waitForMock, takeRelease }) {
  const reset = () => admin.query("DELETE FROM app.request_budgets WHERE actor_id=ANY($1::text[]) AND kind IN('query','mutation')", [[a.id,b.id,c.id]]);
  const answer = (client, rerank = true) => client.request("/api/assistant/query", { question: "What fictional gardening projects are available?", scope: "all", requestId: randomUUID(), rerank });
  const create = async client => { const id = randomUUID(); expect((await client.request("/api/conversations", { conversationId:id })).status===200,"Quality chat creation failed"); return id; };
  const send = (client,id,question,afterTurnId=null,rerank=true) => {
    const body={turnId:randomUUID(),attemptId:randomUUID(),question,scope:"all",afterTurnId,rerank};
    return {body,promise:client.request("/api/conversations/"+id+"/turns",body)};
  };
  await reset();
  const anonymous=new Client();
  expect((await prepare(anonymous)).status===401,"Anonymous indexing was allowed");
  expect((await c.client.request("/api/assistant/index-memories",{requestId:randomUUID()},{Origin:"http://outside.example"})).status===403,"Cross-origin indexing was allowed");
  await admin.query("DELETE FROM app.memory_embeddings WHERE viewer_id=$1",[c.id]);
  const coldStart=requests.length,cold=await answer(c.client,false);
  expect(cold.status===200 && cold.data.retrieval.mode==="keyword" && cold.data.retrieval.notices.some(text=>text.includes("background")),"Cold search did not retain visible keyword fallback");
  expect(!requests.slice(coldStart).some(item=>item._stage==="embeddings"),"An answer generated missing passage vectors inline");
  pass("cold answers keep keyword coverage and never index passages; index endpoints require session and origin");

  for(let i=0;i<17;i++) await c.client.action({type:"memory.add",text:`I maintain fictional garden plot number ${i+1}.`,category:"Projects"});
  const pending=(await c.client.request("/api/assistant/index-memories")).data;
  const batchStart=requests.length,firstBatch=await prepare(c.client);
  const batchRequests=requests.slice(batchStart);
  expect(firstBatch.status===200 && firstBatch.data.indexed===16 && firstBatch.data.pending===pending.total-16,"Preparation did not process one bounded batch");
  expect(batchRequests.length===1 && batchRequests[0].input_type==="passage" && batchRequests[0].input.length===16,"Preparation exceeded its one-call / sixteen-passage bound");
  expect((await prepare(c.client)).data.state==="ready","A second batch did not resume remaining work");
  const readyCalls=requests.length; expect((await prepare(c.client)).data.state==="ready" && requests.length===readyCalls,"A ready index called the provider again");
  expect((await asActor(b,db=>db.query("SELECT 1 FROM app.memory_embeddings WHERE viewer_id=$1",[c.id]))).rowCount===0,"Prepared vectors crossed account RLS");
  pass("indexing resumes bounded batches, reuses ready vectors, and keeps viewer isolation");

  await admin.query("DELETE FROM app.memory_embeddings WHERE viewer_id=$1",[c.id]);
  setMock("embeddings","bad-embedding");
  const broken=await prepare(c.client);
  expect(broken.status===200 && broken.data.state==="backoff" && broken.data.pending===pending.total,"Malformed passage vectors did not pause preparation");
  const backoffCalls=requests.length,again=await prepare(c.client);
  expect(again.data.state==="backoff" && requests.length===backoffCalls,"Preparation retried during backoff");
  const metadata=(await asActor(c,db=>db.query("SELECT failures,last_error FROM app.memory_index_backoff"))).rows[0];
  expect(metadata.failures===1 && metadata.last_error===502,"Backoff did not store sanitized status metadata");
  expect((await asActor(b,db=>db.query("SELECT 1 FROM app.memory_index_backoff WHERE owner_id=$1",[c.id]))).rowCount===0,"Backoff metadata crossed account RLS");
  await admin.query("UPDATE app.memory_index_backoff SET next_attempt_at=now()-interval '1 second' WHERE owner_id=$1",[c.id]);
  expect((await prepare(c.client)).status===200,"Preparation did not recover after backoff");
  expect((await prepare(c.client)).data.state==="ready","Recovered preparation did not finish");
  expect((await asActor(c,db=>db.query("SELECT failures,last_error,next_attempt_at FROM app.memory_index_backoff"))).rows.every(row=>row.failures===0 && row.last_error===null && row.next_attempt_at===null),"Successful preparation did not clear backoff");
  pass("invalid embeddings enter private backoff without tight retries and successful preparation resets it");

  await admin.query("DELETE FROM app.memory_embeddings WHERE viewer_id=$1",[c.id]);
  setMock("embeddings","hold"); const loggedOut=prepare(c.client);
  await waitForMock(loggedOut);
  expect((await c.client.request("/api/auth/sign-out",{})).status===200,"Index logout fixture failed");
  takeRelease()(); expect((await loggedOut).status===401,"Index results survived revoked session");
  expect((await admin.query("SELECT 1 FROM app.memory_embeddings WHERE viewer_id=$1",[c.id])).rowCount===0,"Revoked indexing saved vectors");
  expect((await c.client.request("/api/auth/sign-in/email",{email:c.email,password:c.password})).status===200,"Index fixture could not sign back in");
  const id=randomUUID(); await asActor(c,db=>db.query("SELECT app.claim_ai_request($1,'index',NULL,1000)",[id]));
  expect((await asActor(c,db=>db.query("SELECT app.take_ai_provider_call($1,1000) AS ok",[id]))).rows[0].ok,"Index call reservation failed");
  expect(!(await asActor(c,db=>db.query("SELECT app.take_ai_provider_call($1,1000) AS ok",[id]))).rows[0].ok,"Index workflow allowed more than one call");
  await asActor(c,db=>db.query("SELECT app.finish_ai_request($1,false)",[id]));
  pass("session revocation discards pending index results and database admission caps each index workflow");

  await reset();
  expect((await prepare(b.client)).data.state==="ready","Timing fixture preparation failed");
  const withoutStart=requests.length,without=await answer(b.client,false),withoutCalls=requests.slice(withoutStart);
  expect(without.status===200 && !without.data.retrieval.reranked && !withoutCalls.some(item=>item._stage==="rerank"),"Per-turn rerank off still dispatched reranking");
  const withStart=requests.length,withRanking=await answer(b.client,true),withCalls=requests.slice(withStart);
  expect(withRanking.status===200 && withRanking.data.retrieval.reranked && withCalls.some(item=>item._stage==="rerank"),"Per-turn reranking did not run");
  for(const [reply,actual] of [[without,withoutCalls],[withRanking,withCalls]]) {
    const metrics=reply.data.timings;
    expect(metrics && metrics.providerCalls===actual.length && Number.isFinite(metrics.totalMs) && Object.values(metrics.stages).every(n=>Number.isInteger(n)&&n>=0),"Timing counts or numerical stage metadata were invalid");
  }
  pass("per-turn reranking changes actual dispatches and response timing counts match provider requests");

  const failedChat=await create(b.client);setMock("chat/completions","bad-presentation");
  const malformed=send(b.client,failedChat,"Explain my fictional gardening project.",null,false);
  expect((await malformed.promise).status===502,"A reply with incomplete metadata was released");
  const rejected=(await b.client.request("/api/conversations/"+failedChat)).data.turns.at(-1);
  expect(rejected.state==="failed"&&rejected.reply===null,"Malformed answer text was saved or lost retry state");
  pass("observed formatting failures are discarded before saving and remain explicitly retryable");

  const chat=await create(b.client); setMock("chat/completions","hold");
  const held=send(b.client,chat,"Explain a fictional gardening plan.",null,false);
  await waitForMock(held.promise);
  const inFlight=await b.client.request("/api/conversations/"+chat),turn=inFlight.data.turns.at(-1);
  expect(turn.progressStage==="answering" && turn.reply===null && turn.state==="processing","Progress exposed partial output or lost its current stage");
  takeRelease()(); const completed=await held.promise,metrics=completed.data.turns.at(-1).reply.timings;
  const replayCalls=requests.length,replay=await b.client.request("/api/conversations/"+chat+"/turns",held.body);
  expect(replay.status===200 && replay.data.replayed && requests.length===replayCalls && JSON.stringify(replay.data.turns.at(-1).reply.timings)===JSON.stringify(metrics),"Saved timing replay changed metrics or called a model");
  expect((await b.client.request("/api/conversations/"+chat+"/turns",{...held.body,rerank:true})).status===409,"A stable message identity accepted changed rerank input");
  pass("saved progress buffers replies and timing metadata survives no-call replay with immutable rerank input");

  let w=await a.client.action({type:"memory.add",text:"My fictional orchard harvest is planned for 2027.",category:"Goals"});
  const target=w.state.memories.find(m=>m.versions.at(-1).text.includes("orchard harvest")).id;
  await publish(a,b,target);
  expect((await prepare(b.client)).data.state==="ready","Reviewed update shared cache fixture failed");
  const sourceChat=await create(a.client),source=send(a.client,sourceChat,"My fictional orchard harvest is now planned for 2028.");
  expect((await source.promise).status===200,"Reviewed update source message failed");
  const extracted=await a.client.request("/api/assistant/suggestions",{messageId:source.body.turnId,requestId:randomUUID()});
  const suggestion=extracted.data?.workspace?.state.memories.find(m=>m.sourceMessageId===source.body.turnId);
  expect(extracted.status===200 && suggestion,"Reviewed update suggestion failed");
  const merge={type:"memory.mergeSuggestion",suggestionId:suggestion.id,targetId:target,expectedSuggestionVersion:1,expectedTargetVersion:1,text:"My fictional orchard harvest is planned for 2028."};
  await b.client.action(merge,409);
  await a.client.action({...merge,expectedTargetVersion:2},409);
  const reviewed=await a.client.action(merge),updated=reviewed.state.memories.find(m=>m.id===target);
  expect(updated.versions.at(-1).number===2 && updated.category==="Goals" && updated.evidence===source.body.question && updated.sourceMessageId===source.body.turnId,"Reviewed update lost text, fixed category, or source provenance");
  expect(!reviewed.state.memories.some(m=>m.id===suggestion.id),"Merged suggestion stayed pending");
  await a.client.action(merge,409);
  const recipient=(await b.client.workspace()).state.memories.find(m=>m.id===target);
  expect(recipient.versions[0].number===1 && recipient.versions[0].text.includes("2027") && !recipient.evidence && !recipient.sourceMessageId,"Review changed an approved shared copy or leaked private provenance");
  expect((await asActor(b,db=>db.query("SELECT version FROM app.memory_embeddings WHERE memory_id=$1",[target]))).rows[0]?.version===1,"Review invalidated recipient's approved cache");
  expect((await admin.query("SELECT count(*)::int AS count FROM app.memory_versions WHERE memory_id=$1",[target])).rows[0].count===2,"Rejected review created extra immutable versions");
  await a.client.action({type:"memory.update",id:target,expectedVersion:2,text:"My fictional orchard harvest is planned for late 2028."});
  expect((await a.client.workspace()).state.memories.find(m=>m.id===target).sourceMessageId===source.body.turnId,"A manual revision lost reviewed provenance");
  pass("explicit review updates one owned frozen version, rejects stale/foreign targets, and preserves approved shared copies");

  expect((await a.client.request("/api/conversations/"+sourceChat,undefined,{Origin:"http://127.0.0.1:3001"},"DELETE")).status===200,"Reviewed source chat deletion failed");
  const retained=(await a.client.workspace()).state.memories.find(m=>m.id===target);
  expect(retained.versions.at(-1).number===3 && retained.evidence===source.body.question && !retained.sourceMessageId,"Deleting source chat removed a reviewed memory or left a source link");
  expect((await admin.query("SELECT 1 FROM app.memory_versions WHERE memory_id=$1 AND source_turn_id IS NOT NULL",[target])).rowCount===0,"Historical reviewed source links were left dangling");
  pass("deleting the source chat retains reviewed evidence and versions while clearing every source link");

  await reset();
  const searchable=randomUUID(),foreign=randomUUID();
  await asActor(c,async db=>{
    const turnId=randomUUID(),attemptId=randomUUID();
    await db.query("INSERT INTO app.conversations(id,owner_id,title,next_sequence) VALUES($1,$2,'Moonlight workshop',2)",[searchable,c.id]);
    await db.query(`INSERT INTO app.conversation_turns(id,conversation_id,owner_id,sequence,question,scope,state,current_attempt_id,answer_text,mode,finished_at)
      VALUES($1,$2,$3,1,'The fictional seed budget is 75%_complete.','all','completed',$4,'Try the violet watering schedule.','ai',now())`,[turnId,searchable,c.id,attemptId]);
    await db.query("INSERT INTO app.conversation_attempts(id,turn_id,conversation_id,owner_id) VALUES($1,$2,$3,$4)",[attemptId,turnId,searchable,c.id]);
  });
  await asActor(b,db=>db.query("INSERT INTO app.conversations(id,owner_id,title) VALUES($1,$2,'Private violet watering schedule')",[foreign,b.id]));
  for(const query of ["MOONLIGHT","75%_complete","violet watering"]) {
    const found=await c.client.request("/api/conversations?q="+encodeURIComponent(query));
    expect(found.status===200 && found.data.conversations.some(item=>item.id===searchable) && !found.data.conversations.some(item=>item.id===foreign),"Search did not match private title/message or crossed accounts");
  }
  expect((await c.client.request("/api/conversations?q=%25_missing")).data.conversations.length===0,"Search treated SQL wildcards as matches");
  expect((await c.client.request("/api/conversations?q="+"x".repeat(121))).status===400,"Oversized search was accepted");
  const results=await c.client.request("/api/conversations?q=pagination");
  expect(results.data.nextCursor && results.data.conversations.length===30,"Search cursor fixture failed");
  expect((await c.client.request("/api/conversations?q=violet&cursor="+encodeURIComponent(results.data.nextCursor))).status===400,"A cursor was reused for a different search");
  const second=await c.client.request("/api/conversations?q=pagination&cursor="+encodeURIComponent(results.data.nextCursor));
  expect(second.status===200 && second.data.conversations.length===1 && !results.data.conversations.some(item=>item.id===second.data.conversations[0].id),"Search pagination lost or duplicated results");
  pass("chat search matches private titles and both message roles, treats wildcard characters literally, and binds cursors to the query");
}
