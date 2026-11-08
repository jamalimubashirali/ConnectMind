import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import {createServer as createPortProbe} from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { Pool } from "pg";
import "./environment.mjs";
import { conversationCases } from "./conversation-integration-cases.mjs";
import { qualityCases } from "./quality-integration-cases.mjs";
import { betaCases } from "./beta-integration-cases.mjs";
const origin="http://127.0.0.1:3001";
const betaOnly=process.argv.includes("--beta-only");
const env={...process.env,APP_ORIGIN:origin,NEXT_DIST_DIR:".next-test",CONNECTEDMIND_TEST_MODE:"true"};
for(const key of ["DATABASE_ADMIN_URL","DATABASE_URL","AUTH_DATABASE_URL"]){const u=new URL(env[key]);u.pathname="/connectedmind_test";env[key]=u.toString();}
// All automated integration calls use a synthetic key and a loopback mock.
// A developer's real provider key is never forwarded to this server.
env.OPENROUTER_API_KEY="synthetic-test-key";
env.OPENROUTER_MODEL="test/structured-model";
env.OPENROUTER_EMBEDDING_MODEL="nvidia/nemotron-3-embed-1b:free";
env.OPENROUTER_RERANK_MODEL="nvidia/nemotron-3.5-rerank-8b:free";
env.AI_RERANK_ENABLED="true";
env.CONNECTEDMIND_SYNTHETIC_DATA="false";
env.AI_DAILY_REQUEST_LIMIT="1000";
let mockMode="valid",mockStage="chat/completions",releaseMock=null;
const providerRequests=[];
const testVector=text=>{
  const vector=Array(2048).fill(0);
  const input=text.toLowerCase();
  const values=/ocean|robotic/.test(input)?[1,0,0]:/astronom|spacecraft/.test(input)?[0,1,0]:/garden|vegetab|tomato/.test(input)?[0,0,1]:[0.3,0.4,0.5];
  values.forEach((value,index)=>vector[index]=value);return vector;
};
const provider=createServer(async(req,res)=>{
  if(req.headers.authorization!=="Bearer synthetic-test-key"){res.writeHead(401);res.end();return;}
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  const payload=JSON.parse(Buffer.concat(chunks).toString("utf8"));
  const stage=req.url.replace("/api/v1/","");providerRequests.push({...payload,_stage:stage});
  const mode=stage===mockStage?mockMode:"valid";if(stage===mockStage)mockMode="valid";
  const respond=()=>{
    if(mode==="provider-error"){res.writeHead(401);res.end("Upstream details must never reach the client");return;}
    if(stage==="embeddings"){
      const input=Array.isArray(payload.input)?payload.input:[payload.input];
      res.writeHead(200,{"Content-Type":"application/json"});
      res.end(JSON.stringify({model:"private/openrouter/"+payload.model.replace(/:free$/,""),data:input.map((text,index)=>({index,embedding:mode==="bad-embedding"?[1,2]:testVector(text)}))}));return;
    }
    if(stage==="rerank"){
      const query=testVector(payload.query);
      const results=payload.documents.map((text,index)=>{const vector=testVector(text);return{index,relevance_score:query.reduce((sum,x,i)=>sum+x*vector[i],0)/(Math.hypot(...query)*Math.hypot(...vector))};}).sort((a,b)=>b.relevance_score-a.relevance_score||a.index-b.index).slice(0,payload.top_n);
      if(mode==="bad-rerank"&&results.length>1)results[1].index=results[0].index;
      res.writeHead(200,{"Content-Type":"application/json"});res.end(JSON.stringify({model:payload.model,results}));return;
    }
    const input=JSON.parse(payload.messages.at(-1).content);
    if(payload.response_format.json_schema.name==="conversation_summary") {
      const notes=[...(input.previousNotes??[]),...input.turns.map(t=>({turn:t.turn,role:"user",evidence:t.user.slice(0,240)}))].slice(0,8);
      if(mode==="bad-summary")notes[0].evidence="A quote not supplied in any message.";
      res.writeHead(200,{"Content-Type":"application/json"});res.end(JSON.stringify({choices:[{finish_reason:"stop",message:{content:JSON.stringify({notes})}}]}));return;
    }
    let value=payload.response_format.json_schema.name==="memory_suggestions"
      ? {suggestions:[{text:input.message,category:"Skills",evidence:mode==="bad-evidence"?"This text was never supplied":input.message.slice(0,500)}]}
      : input.context.length?{answer:"Approved context: "+input.context[0].text+" [S1].",citations:["S1"]}:{answer:"No approved personal context is available.",citations:[]};
    if(mode==="history-only")value={answer:"A general next step based on the earlier discussion.",citations:[]};
    else if(!input.context?.length&&payload.messages.length>2&&payload.response_format.json_schema.name!=="memory_suggestions")value={answer:"You previously said: "+payload.messages[1].content,citations:[]};
    if(!input.context?.length&&input.conversationSummary?.length)value={answer:"Earlier you said: "+input.conversationSummary[0].evidence,citations:[]};
    if(mode==="bad-citation"){value.answer="Invented source [S99].";value.citations=["S99"];}
    if(mode==="bad-presentation")value.answer+="sources: [";
    res.writeHead(200,{"Content-Type":"application/json"});res.end(JSON.stringify({choices:[{finish_reason:"stop",message:{content:JSON.stringify(value)}}]}));
  };
  if(mode==="hold")releaseMock=respond;else respond();
});
const admin=new Pool({connectionString:env.DATABASE_ADMIN_URL,max:2});
const app=new Pool({connectionString:env.DATABASE_URL,max:2});
const identity=new Pool({connectionString:env.AUTH_DATABASE_URL,max:1});
let server; let passed=0;
const expect=(ok,message)=>{if(!ok)throw new Error(message);};
const pass=label=>{passed++;console.log("PASS "+label);};
class Client {
  cookies=new Map();
  async request(path,payload,extra={},method){
    const headers={...(payload===undefined?{}:{"Content-Type":"application/json",Origin:origin}),...extra};
    if(this.cookies.size)headers.Cookie=[...this.cookies].map(([k,v])=>k+"="+v).join("; ");
    const response=await fetch(path.startsWith("http")?path:origin+path,{method:method??(payload===undefined?"GET":"POST"),headers,body:payload===undefined?undefined:JSON.stringify(payload),redirect:"manual"});
    for(const cookie of response.headers.getSetCookie()){const part=cookie.split(";")[0];const i=part.indexOf("=");const key=part.slice(0,i),value=part.slice(i+1);if(value)this.cookies.set(key,value);else this.cookies.delete(key);}
    const raw=await response.text();let data;try{data=JSON.parse(raw);}catch{data=null;}
    return {status:response.status,data,location:response.headers.get("location"),raw,contentType:response.headers.get("content-type"),disposition:response.headers.get("content-disposition")};
  }
  async workspace(){const r=await this.request("/api/workspace");expect(r.status===200,"Authenticated workspace failed");return r.data;}
  async action(action,status=200){const r=await this.request("/api/workspace/actions",action);expect(r.status===status,`Action ${action.type} expected ${status}, received ${r.status}`);return r.data?.workspace;}
  async query(){const r=await this.request("/api/assistant/query",{question:"Which context is available?",scope:"all",mode:"context"});expect(r.status===200,"Context retrieval failed");return r.data;}
}
async function emailLink(address,subjectPart){
  for(let i=0;i<25;i++){
    const list=await (await fetch("http://127.0.0.1:"+(process.env.MAILPIT_PORT??"18025")+"/api/v1/messages?limit=100")).json();
    const item=list.messages?.find(m=>m.To?.some(to=>to.Address?.toLowerCase()===address)&&m.Subject?.includes(subjectPart));
    if(item){const message=await (await fetch("http://127.0.0.1:"+(process.env.MAILPIT_PORT??"18025")+"/api/v1/message/"+item.ID)).json();const link=message.Text?.match(/https?:\/\/[^\s]+/);if(link)return link[0];}
    await delay(200);
  }
  throw new Error("Expected local email did not arrive: "+subjectPart);
}
async function account(label,verify=true){
  const client=new Client(),email=`${label}-${randomBytes(6).toString("hex")}@example.test`.toLowerCase(),password=randomBytes(20).toString("base64url");
  const signup=await client.request("/api/auth/sign-up/email",{name:label+" Test",email,password,callbackURL:"/"});
  expect(signup.status===200,"Account registration failed");
  if(verify){const link=await emailLink(email,"Verify");const result=await client.request(link);expect([200,302,303].includes(result.status),"Email verification failed");const w=await client.workspace();return{client,email,password,id:w.viewer.id};}
  return {client,email,password};
}
async function publish(owner,recipient,memory,version=1,revision){
  const w=await owner.client.workspace();return owner.client.action({type:"sharing.publish",recipientId:recipient.id,selections:[{memoryId:memory,version}],days:7,expectedRevision:revision??w.sharingRevisions[recipient.id]});
}
async function asActor(user,run){const db=await app.connect();try{await db.query("BEGIN");await db.query("SELECT set_config('app.actor_id',$1,true),set_config('app.actor_email',$2,true)",[user.id,user.email]);const result=await run(db);await db.query("COMMIT");return result;}catch(e){await db.query("ROLLBACK");throw e;}finally{db.release();}}
async function waitForMock(pending){
  let completed;pending?.then(result=>{completed=result;});
  for(let i=0;i<250;i++){if(releaseMock)return;if(completed)throw new Error("The held model request ended early (HTTP "+completed.status+")");await delay(20);}
  throw new Error("The model request was not held for the concurrency test");
}
const ai=(client,question="Which approved goals are available?",scope="all",requestId=randomUUID())=>client.request("/api/assistant/query",{question,scope,requestId});
const extract=(client,message,requestId=randomUUID())=>client.request("/api/assistant/suggestions",{message,requestId});
const prepare=client=>client.request("/api/assistant/index-memories",{requestId:randomUUID()});
try{
  expect((await admin.query("SELECT current_database() AS name")).rows[0].name==="connectedmind_test","Tests must use the isolated test database");
  const probe=createPortProbe();await new Promise((resolve,reject)=>{probe.once("error",reject);probe.listen(3001,"127.0.0.1",resolve);});await new Promise(resolve=>probe.close(resolve));
  // Only the mock suite resets this isolated installation's synthetic counters.
  // Real-provider runners still preflight their separate OpenRouter allowance.
  await admin.query("DELETE FROM app.ai_daily_budget WHERE day=(now() AT TIME ZONE 'UTC')::date");
  await admin.query('DELETE FROM identity."rateLimit"');
  await new Promise((resolve,reject)=>{provider.once("error",reject);provider.listen(0,"127.0.0.1",resolve);});
  env.CONNECTEDMIND_MOCK_OPENROUTER_URL="http://127.0.0.1:"+provider.address().port+"/api/v1/chat/completions";
  server=spawn(process.execPath,["node_modules/next/dist/bin/next","dev","--hostname","127.0.0.1","--port","3001"],{env,stdio:["ignore","pipe","pipe"],windowsHide:true});
  // Next logs verification URLs in development. Discard child output rather than leaking email tokens.
  server.stdout.resume();server.stderr.resume();
  let ready=false;
  for(let i=0;i<100;i++){if(server.exitCode!==null)throw new Error("The isolated test server stopped during startup");try{ready=(await fetch(origin+"/sign-in")).status===200;if(ready)break;}catch{}await delay(500);}
  expect(ready,"The isolated test server did not start");
  const anonymous=new Client();
  expect((await anonymous.request("/api/workspace")).status===401,"Signed-out data access was allowed");
  expect((await anonymous.request("/api/workspace/actions",{type:"memory.add",text:"Attempt",category:"Goals"},{Origin:"http://other.example"})).status===403,"Cross-origin mutation was allowed");
  pass("signed-out and cross-origin requests are rejected");
  const unverified=await account("Unverified",false);
  expect((await unverified.client.request("/api/auth/sign-in/email",{email:unverified.email,password:unverified.password})).status===403,"Unverified sign-in was allowed");
  expect((await unverified.client.request("/api/workspace")).status===401,"Unverified account read workspace data");
  pass("unverified accounts cannot open a workspace");
  const a=await account("Owner"),b=await account("Recipient"),c=await account("Unconnected");
  expect([...a.client.cookies.keys()].some(k=>k.startsWith("connectedmind_test.")),"The test server did not isolate its session cookie namespace");
  expect((await a.client.workspace()).state.memories.length===0,"A new account inherited demo data");
  pass("verified accounts start with independent empty workspaces");
  const runBeta=()=>betaCases({a,b,c,Client,account,emailLink,admin,asActor,expect,pass,prepare,publish,requests:providerRequests,
    setMock:(stage,mode)=>{mockStage=stage;mockMode=mode;},waitForMock,
    takeRelease:()=>{const release=releaseMock;releaseMock=null;if(!release)throw new Error("No held provider response exists");return release;}});
  if(betaOnly) {
    await a.client.action({type:"invitation.create",email:b.email,relationship:"Friend"});
    const token=new URL(await emailLink(b.email,"invitation")).searchParams.get("token");
    expect((await b.client.request("/api/invitations/accept",{token})).status===200,"Focused beta connection failed");
    await runBeta();
  } else {
  await a.client.action({type:"memory.add",text:"Attempt",category:"Goals",ownerId:b.id},400);
  expect((await a.client.request("/api/workspace/actions",{type:"memory.add",text:"x".repeat(17000),category:"Goals"})).status===413,"Oversized JSON was accepted");
  expect((await a.client.request("/api/workspace/actions",{type:"memory.add",text:"Attempt",category:"Goals"},{"Content-Type":"text/plain"})).status===415,"An unsupported body type was accepted");
  expect((await a.client.request("/api/workspace/actions",{type:"memory.add",text:"Attempt",category:"Goals"},{Origin:""})).status===403,"A mutation without an origin was accepted");
  pass("forged ownership, missing origins, and invalid request bodies are rejected");
  let w=await a.client.action({type:"memory.add",text:"My approved research goal is robotics.",category:"Goals"});
  const memory=w.state.memories[0].id;
  w=await a.client.action({type:"memory.add",text:"This private project must never be shared.",category:"Projects"});
  const privateId=w.state.memories.find(m=>m.id!==memory).id;
  expect((await b.client.workspace()).state.memories.length===0,"Private memory leaked to another account");
  await b.client.action({type:"memory.update",id:memory,text:"Forged edit",expectedVersion:1},404);
  await b.client.action({type:"memory.archive",id:memory},404);
  pass("private memory persists and other users cannot read or mutate it");
  await a.client.action({type:"invitation.create",email:b.email,relationship:"Friend"});
  const invite=new URL(await emailLink(b.email,"invitation")).searchParams.get("token");
  expect((await c.client.request("/api/invitations/accept",{token:invite})).status===404,"Wrong account accepted an invitation");
  expect((await b.client.request("/api/invitations/accept",{token:invite})).status===200,"Invited account could not accept");
  expect((await b.client.request("/api/invitations/accept",{token:invite})).status===404,"Invitation replay was allowed");
  expect((await b.client.query()).facts.length===0,"Accepting a connection shared context automatically");
  pass("invitations are email-bound, single-use, and share no context on acceptance");
  await a.client.action({type:"invitation.create",email:a.email,relationship:"Friend"},400);
  await a.client.action({type:"invitation.create",email:c.email,relationship:"Colleague"});
  const expiredInvite=new URL(await emailLink(c.email,"invitation")).searchParams.get("token");
  await admin.query("UPDATE app.invitations SET expires_at=now()-interval '1 second' WHERE inviter_id=$1 AND recipient_email=$2 AND status='pending'",[a.id,c.email]);
  expect((await c.client.request("/api/invitations/accept",{token:expiredInvite})).status===404,"An expired invitation was accepted");
  pass("self-invitations and expired invitations are rejected");
  w=await publish(a,b,memory);
  const shared=await b.client.workspace();
  expect(shared.state.memories.length===1&&shared.state.memories[0].versions.length===1,"Recipient received excess memory or version data");
  expect(!JSON.stringify(shared).includes("must never be shared")&&!JSON.stringify(shared).includes("private note you added"),"Private source metadata leaked");
  expect((await b.client.query()).facts.some(f=>f.id===memory&&f.version===1),"Approved context was not retrieved");
  expect((await c.client.query()).facts.length===0,"Third-party access was allowed");
  pass("only the exact approved memory snapshot is disclosed to its named recipient");
  const concurrent=(await a.client.workspace()).sharingRevisions[b.id];
  const publication={type:"sharing.publish",recipientId:b.id,selections:[{memoryId:memory,version:1}],days:7,expectedRevision:concurrent};
  const outcomes=await Promise.all([a.client.request("/api/workspace/actions",publication),a.client.request("/api/workspace/actions",publication)]);
  expect(outcomes.map(r=>r.status).sort().join(",")==="200,409","Concurrent sharing requests did not enforce one reviewed revision");
  pass("concurrent publication cannot overwrite the same sharing revision twice");
  await a.client.action({type:"memory.update",id:memory,text:"My new private goal is climate science.",expectedVersion:1});
  await a.client.action({type:"memory.update",id:memory,text:"Stale edit",expectedVersion:1},409);
  expect((await b.client.query()).facts[0].text.includes("robotics"),"A private edit changed the published snapshot");
  const own=await a.client.workspace();
  await a.client.action({type:"sharing.publish",recipientId:b.id,selections:[{memoryId:memory,version:1}],days:7,expectedRevision:own.sharingRevisions[b.id]},409);
  await a.client.action({type:"sharing.publish",recipientId:b.id,selections:[{memoryId:privateId,version:1}],days:365,expectedRevision:own.sharingRevisions[b.id]},400);
  pass("private edits preserve the published version; stale edits and unreviewed shares fail");
  await publish(a,b,memory,2);
  expect((await b.client.query()).facts[0].text.includes("climate science"),"Publishing a reviewed update did not advance context");
  const beforeRevoke=await a.client.workspace();
  await a.client.action({type:"sharing.revoke",recipientId:b.id});
  expect((await b.client.query()).facts.length===0,"Revoked context was retrieved by a fresh request");
  await a.client.action({type:"sharing.publish",recipientId:b.id,selections:[{memoryId:memory,version:2}],days:7,expectedRevision:beforeRevoke.sharingRevisions[b.id]},409);
  pass("revocation blocks fresh retrieval and a stale window cannot re-publish access");
  await publish(a,b,memory,2);
  await admin.query("UPDATE app.grants SET expires_at=published_at+interval '1 second' WHERE owner_id=$1 AND recipient_id=$2 AND active",[a.id,b.id]);
  await delay(1150);
  expect((await b.client.query()).facts.length===0,"Expired context was retrieved");
  pass("expired grants stop fresh context retrieval");
  await publish(a,b,memory,2);
  await a.client.action({type:"memory.archive",id:memory});
  expect((await b.client.query()).facts.length===0,"Archiving did not withdraw a memory");
  pass("archiving withdraws future access to the memory");
  // Check the database policy itself, independently of HTTP handlers.
  const rows=await asActor(b,db=>db.query("SELECT body FROM app.memory_versions WHERE owner_id=$1",[a.id]));
  expect(rows.rowCount===0,"Database RLS exposed another account's private versions");
  let denied=false;try{await app.query('SELECT * FROM identity."user" LIMIT 1');}catch(e){denied=e.code==="42501";}expect(denied,"Application role can read credentials");
  denied=false;try{await identity.query("SELECT * FROM app.memories LIMIT 1");}catch(e){denied=e.code==="42501";}expect(denied,"Authentication role can read private memories");
  denied=false;try{await asActor(a,db=>db.query("UPDATE app.memory_versions SET body='Changed' WHERE memory_id=$1",[privateId]));}catch(e){denied=e.code==="42501";}expect(denied,"Old memory versions were mutable");
  pass("PostgreSQL enforces private-row isolation, role separation, and immutable versions");
  await publish(a,b,privateId);
  const bMem=await b.client.action({type:"memory.add",text:"The recipient has their own memory.",category:"Personal"});
  await publish(b,a,bMem.state.memories.find(m=>m.ownerId===b.id).id);
  const conn=(await a.client.workspace()).state.connections[0].id;
  await a.client.action({type:"connection.disconnect",id:conn});
  expect((await b.client.query()).facts.every(f=>f.ownerId===b.id),"Disconnect left incoming access active");
  expect((await a.client.query()).facts.every(f=>f.ownerId===a.id),"Disconnect left reverse access active");
  const audit=(await a.client.workspace()).state.activities;
  expect(audit.some(e=>e.type==="access")&&!JSON.stringify(audit).includes("Which context is available?"),"Access audit was missing or recorded private questions");
  pass("disconnect stops sharing in both directions and access logs omit questions");
  const edits=await Promise.all(["First concurrent edit","Second concurrent edit"].map(text=>a.client.request("/api/workspace/actions",{type:"memory.update",id:privateId,text,expectedVersion:1})));
  expect(edits.map(r=>r.status).sort().join(",")==="200,409","Concurrent edits overwrote the same memory version");
  pass("concurrent edits cannot overwrite a reviewed memory version");
  // Reconnect the two synthetic accounts for actual provider-boundary checks.
  // These functional phases deliberately exceed 30 queries in total. Reset only
  // the generated fixtures' query counters between phases; keep app limits intact.
  await admin.query("DELETE FROM app.request_budgets WHERE actor_id=ANY($1::text[]) AND kind='query'",[[a.id,b.id,c.id]]);
  await a.client.action({type:"invitation.create",email:b.email,relationship:"Friend"});
  const aiInvite=new URL(await emailLink(b.email,"invitation")).searchParams.get("token");
  expect((await b.client.request("/api/invitations/accept",{token:aiInvite})).status===200,"AI test connection could not be restored");
  w=await a.client.action({type:"memory.add",text:"My approved goal is to study ocean robotics.",category:"Goals"});
  const aiMemory=w.state.memories.find(m=>m.versions.at(-1).text.includes("ocean robotics")).id;
  await publish(a,b,aiMemory);
  expect((await prepare(b.client)).data.state==="ready","Background memory preparation failed");
  const replyId=randomUUID();
  const reply=await ai(b.client,"What ocean robotics goal has been shared?","all",replyId);
  expect(reply.status===200&&reply.data.mode==="ai"&&reply.data.facts.some(f=>f.id===aiMemory),"Grounded AI answer failed");
  const prompt=JSON.stringify(providerRequests.at(-1));
  expect(prompt.includes("ocean robotics")&&!prompt.includes("This private project")&&!prompt.includes("climate science")&&!prompt.includes("First concurrent edit")&&!prompt.includes("Second concurrent edit"),"Provider received an unauthorized memory or historical private version");
  expect(!prompt.includes(aiMemory)&&!prompt.includes(a.id),"Provider received internal database identifiers");
  expect(!JSON.stringify(await b.client.workspace()).includes("synthetic-test-key"),"Workspace leaked the provider key");
  const calls=providerRequests.length;
  expect((await ai(b.client,"What ocean robotics goal has been shared?","all",replyId)).status===409&&providerRequests.length===calls,"A duplicate AI request incurred another provider call");
  pass("AI sends only approved snapshots, returns validated sources, hides keys, and rejects replay");
  expect(reply.data.retrieval?.mode==="hybrid"&&reply.data.retrieval.reranked,"The answer did not use semantic retrieval and reranking");
  const cached=await asActor(b,db=>db.query("SELECT viewer_id,memory_id,version,grant_id,dimensions FROM app.memory_embeddings"));
  expect(cached.rows.some(row=>row.memory_id===aiMemory&&row.version===1&&row.grant_id&&row.dimensions===2048),"Approved shared embeddings were not persisted");
  expect(cached.rows.every(row=>row.viewer_id===b.id),"The vector cache crossed viewer boundaries");
  const invisible=await asActor(c,db=>db.query("SELECT memory_id FROM app.memory_embeddings WHERE viewer_id=$1",[b.id]));
  expect(invisible.rowCount===0,"RLS exposed another viewer's embeddings");
  expect(providerRequests.every(payload=>payload.provider.data_collection==="deny"),"A normal application request relaxed provider collection policy");
  const embeddingInput=providerRequests.filter(payload=>payload._stage==="embeddings"&&payload.input_type==="passage").flatMap(payload=>payload.input).join(" ");
  expect(embeddingInput.includes("ocean robotics")&&!embeddingInput.includes("climate science")&&!embeddingInput.includes("This private project"),"Embedding generation received an unauthorized source");
  const passagesBefore=providerRequests.filter(payload=>payload._stage==="embeddings"&&payload.input_type==="passage").length;
  const repeatId=randomUUID();const repeated=await ai(b.client,"What ocean robotics goal has been shared?","all",repeatId);
  expect(repeated.status===200&&providerRequests.filter(payload=>payload._stage==="embeddings"&&payload.input_type==="passage").length===passagesBefore,"Unchanged memories were embedded again");
  const tracked=await admin.query("SELECT id,provider_calls FROM app.ai_requests WHERE id=ANY($1::uuid[])",[[replyId,repeatId]]);
  expect(tracked.rows.find(row=>row.id===replyId).provider_calls===3&&tracked.rows.find(row=>row.id===repeatId).provider_calls===3,"Retrieval dispatches were not charged to the provider-call budget");
  pass("hybrid retrieval persists isolated vectors, reuses cached passages, and counts every provider call");
  const scopedStart=providerRequests.length;const scoped=await ai(b.client,"What ocean robotics goal is available?",c.id);
  expect(scoped.status===200&&scoped.data.facts.every(f=>f.ownerId===b.id),"Semantic retrieval ignored the chosen person scope");
  expect(providerRequests.slice(scopedStart).every(payload=>!payload.documents?.some(text=>text.includes("ocean robotics"))&&(payload._stage!=="embeddings"||payload.input_type!=="passage"||!payload.input.some(text=>text.includes("ocean robotics")))),"Scoped retrieval received another person's memory");
  expect(providerRequests.slice(scopedStart).filter(payload=>payload.messages).every(payload=>!JSON.parse(payload.messages[1].content).context.some(f=>f.text.includes("ocean robotics"))),"Scoped chat received another person's memory");
  pass("semantic search and reranking preserve the selected person scope");
  mockStage="embeddings";mockMode="bad-embedding";
  const unavailableEmbedding=await ai(b.client);
  expect(unavailableEmbedding.status===200&&unavailableEmbedding.data.retrieval.mode==="keyword"&&unavailableEmbedding.data.retrieval.notices.some(text=>text.includes("Semantic search")),"A malformed embedding did not fall back transparently");
  mockStage="rerank";mockMode="bad-rerank";
  const unavailableRerank=await ai(b.client);
  expect(unavailableRerank.status===200&&unavailableRerank.data.retrieval.mode==="hybrid"&&!unavailableRerank.data.retrieval.reranked&&unavailableRerank.data.retrieval.notices.some(text=>text.includes("Reranking")),"A malformed rerank result did not preserve the valid baseline");
  mockStage="chat/completions";
  pass("invalid retrieval responses fall back to valid ranking with visible notices");
  w=await a.client.action({type:"memory.add",text:"I build gardening planners for vegetable plots.",category:"Projects"});
  const versioned=w.state.memories.find(m=>m.versions.at(-1).text.includes("vegetable plots")).id;
  await publish(a,b,versioned);
  expect((await prepare(b.client)).data.state==="ready","Shared snapshot preparation failed");
  expect((await prepare(a.client)).data.state==="ready","Owner snapshot preparation failed");
  expect((await ai(b.client,"What gardening software is shared?")).status===200,"Initial snapshot vector creation failed");
  expect((await ai(a.client,"What gardening software am I building?")).status===200,"Owner vector creation failed");
  await a.client.action({type:"memory.update",id:versioned,text:"My revised private garden project uses hydroponics.",expectedVersion:1});
  const ownerOld=await admin.query("SELECT version FROM app.memory_embeddings WHERE viewer_id=$1 AND memory_id=$2",[a.id,versioned]);
  const recipientOld=await asActor(b,db=>db.query("SELECT version FROM app.memory_embeddings WHERE memory_id=$1",[versioned]));
  expect(ownerOld.rowCount===0&&recipientOld.rows[0]?.version===1,"A private edit invalidated the wrong embedding snapshots");
  const versionStart=providerRequests.length;const oldSnapshot=await ai(b.client,"What gardening software is shared?");
  expect(oldSnapshot.status===200&&oldSnapshot.data.facts.some(f=>f.id===versioned&&f.version===1),"Recipient lost the still-approved old version");
  expect(!JSON.stringify(providerRequests.slice(versionStart)).includes("hydroponics"),"A private edit reached the recipient's embedding, rerank, or chat request");
  await publish(a,b,versioned,2);
  expect((await prepare(b.client)).data.state==="ready","Updated snapshot preparation failed");
  const updatedSnapshot=await ai(b.client,"What revised garden project is shared?");
  expect(updatedSnapshot.status===200&&updatedSnapshot.data.facts.some(f=>f.id===versioned&&f.version===2),"Reviewed publication did not replace the vector snapshot");
  await a.client.action({type:"memory.archive",id:versioned});
  expect((await admin.query("SELECT 1 FROM app.memory_embeddings WHERE memory_id=$1",[versioned])).rowCount===0,"Archive retained cached vectors");
  await publish(a,b,aiMemory);
  pass("private edits invalidate owner vectors only; reviewed updates replace recipient vectors; archive purges both");
  // A held passage request proves withdrawal blocks all subsequent stages and
  // prevents writing derived vectors from that withdrawn response.
  await admin.query("DELETE FROM app.memory_embeddings WHERE viewer_id=$1",[b.id]);
  mockStage="embeddings";mockMode="hold";
  const retrievalStart=providerRequests.length;const indexing=prepare(b.client);
  await waitForMock(indexing);await a.client.action({type:"sharing.revoke",recipientId:b.id});
  releaseMock();releaseMock=null;
  expect((await indexing).status===409,"Withdrawal during embedding generation was not rejected");
  expect(providerRequests.slice(retrievalStart).every(payload=>payload._stage==="embeddings"),"Withdrawn content reached a later model stage");
  expect((await asActor(b,db=>db.query("SELECT 1 FROM app.memory_embeddings WHERE memory_id=$1",[aiMemory]))).rowCount===0,"A withdrawn embedding became readable");
  await publish(a,b,aiMemory);mockStage="chat/completions";
  expect((await prepare(b.client)).data.state==="ready","Newly approved snapshot preparation failed");
  expect((await ai(b.client,"What ocean robotics goal is shared?")).status===200,"Shared retrieval could not recover after a new publication");
  const late=(await admin.query("SELECT * FROM app.memory_embeddings WHERE viewer_id=$1 AND memory_id=$2",[b.id,aiMemory])).rows[0];
  mockStage="rerank";mockMode="hold";const rerankStart=providerRequests.length;const reranking=ai(b.client,"What ocean robotics goal is shared?");
  await waitForMock(reranking);await a.client.action({type:"sharing.revoke",recipientId:b.id});releaseMock();releaseMock=null;
  expect((await reranking).status===409&&!providerRequests.slice(rerankStart).some(payload=>payload._stage==="chat/completions"),"Withdrawal during reranking reached chat generation");
  // Reproduce a vector INSERT completing after withdrawal with an old statement
  // snapshot. Only admin test setup bypasses RLS; the app can never read this row.
  await admin.query(`INSERT INTO app.memory_embeddings(viewer_id,memory_id,owner_id,version,grant_id,model,revision,dimensions,content_hash,embedding)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::public.vector)`,[late.viewer_id,late.memory_id,late.owner_id,late.version,late.grant_id,late.model,late.revision,late.dimensions,late.content_hash,late.embedding]);
  expect((await asActor(b,db=>db.query("SELECT 1 FROM app.memory_embeddings WHERE grant_id=$1",[late.grant_id]))).rowCount===0,"A late vector insert bypassed withdrawal");
  mockStage="chat/completions";await publish(a,b,aiMemory);
  expect((await prepare(b.client)).data.state==="ready","Late-cache recovery preparation failed");
  expect((await ai(b.client,"What ocean robotics goal is shared?")).status===200,"A hidden stale cache row blocked the newly approved publication");
  pass("withdrawal during embedding or reranking discards the workflow and blocks later disclosures");
  pass("late cache inserts stay hidden and cannot block a newly approved sharing grant");
  expect((await ai(b.client,"What ocean robotics goal is shared?")).status===200,"Expiry fixture could not be indexed");
  const expiringGrant=(await admin.query("SELECT id FROM app.grants WHERE memory_id=$1 AND recipient_id=$2 AND active",[aiMemory,b.id])).rows[0].id;
  await admin.query("UPDATE app.grants SET expires_at=now()+interval '400 milliseconds' WHERE id=$1",[expiringGrant]);
  await delay(450);
  expect((await asActor(b,db=>db.query("SELECT 1 FROM app.memory_embeddings WHERE grant_id=$1",[expiringGrant]))).rowCount===0,"An elapsed grant remained vector-readable");
  await publish(a,b,aiMemory);
  pass("expired grants make cached vectors unreadable without relying on a cleanup job");
  await admin.query("DELETE FROM app.request_budgets WHERE actor_id=ANY($1::text[]) AND kind='query'",[[a.id,b.id,c.id]]);
  const ownMessage="I enjoy learning astronomy through small TypeScript projects.";
  const suggestionReply=await extract(b.client,ownMessage);
  expect(suggestionReply.status===200&&suggestionReply.data.count===1,"Memory extraction failed");
  const suggestion=suggestionReply.data.workspace.state.memories.find(m=>m.status==="suggested"&&m.ownerId===b.id);
  expect(suggestion&&suggestion.evidence===ownMessage,"Suggestion did not preserve private verbatim evidence");
  const extractionInput=JSON.parse(providerRequests.at(-1).messages[1].content);
  expect(Object.keys(extractionInput).join(",")==="message"&&extractionInput.message===ownMessage,"Extraction received context or assistant output");
  expect(!(await b.client.query()).facts.some(f=>f.id===suggestion.id),"An unconfirmed suggestion entered active context");
  const pendingStart=providerRequests.length;expect((await ai(b.client,"Which confirmed memories are available?")).status===200,"Confirmed-memory lookup failed");
  expect(!JSON.stringify(providerRequests.slice(pendingStart)).includes(ownMessage),"An unconfirmed suggestion reached a model");
  expect((await asActor(b,db=>db.query("SELECT 1 FROM app.memory_embeddings WHERE memory_id=$1",[suggestion.id]))).rowCount===0,"An unconfirmed suggestion was indexed");
  expect(!(await a.client.workspace()).state.memories.some(m=>m.id===suggestion.id),"A private suggestion leaked to a connection");
  await b.client.action({type:"sharing.publish",recipientId:a.id,selections:[{memoryId:suggestion.id,version:1}],days:7,expectedRevision:suggestionReply.data.workspace.sharingRevisions[a.id]},409);
  const beforeDuplicate=providerRequests.length;
  expect((await extract(b.client,ownMessage)).status===409&&providerRequests.length===beforeDuplicate,"A repeated extraction caused another provider call");
  const reviewedText="I enjoy astronomy and TypeScript.";
  const reviewed=await b.client.action({type:"memory.update",id:suggestion.id,text:reviewedText,category:"Projects",expectedVersion:1,confirm:true});
  expect(reviewed.state.memories.find(m=>m.id===suggestion.id).category==="Projects","A suggestion's category could not be corrected during review");
  expect((await b.client.query()).facts.some(f=>f.id===suggestion.id),"A confirmed suggestion was not usable");
  expect(!(await a.client.query()).facts.some(f=>f.id===suggestion.id),"Confirmation automatically shared a suggestion");
  const confirmedStart=providerRequests.length;
  expect((await prepare(b.client)).data.state==="ready","Reviewed suggestion preparation failed");
  expect((await ai(b.client,"What astronomy project could I try?")).status===200,"Confirmed suggestion retrieval failed");
  const confirmedInputs=JSON.stringify(providerRequests.slice(confirmedStart));
  expect(confirmedInputs.includes(reviewedText)&&!confirmedInputs.includes(ownMessage),"Memory indexing used private evidence instead of the reviewed text");
  expect((await asActor(b,db=>db.query("SELECT version FROM app.memory_embeddings WHERE memory_id=$1",[suggestion.id]))).rows[0]?.version===2,"Reviewed suggestion version was not indexed");
  pass("only confirmed reviewed text is indexed; pending suggestions and private evidence stay out of model inputs");
  await publish(b,a,suggestion.id,2);
  const receivedSuggestion=(await a.client.workspace()).state.memories.find(m=>m.id===suggestion.id);
  expect(receivedSuggestion&&!Object.hasOwn(receivedSuggestion,"evidence"),"Sharing a confirmed suggestion exposed its private extraction evidence");
  let categoryDenied=false;try{await asActor(b,db=>db.query("UPDATE app.memories SET category='Personal' WHERE id=$1",[suggestion.id]));}catch(e){categoryDenied=e.code==="42501";}
  expect(categoryDenied,"A confirmed category was mutable through direct runtime SQL");
  pass("extraction uses only the user's message; suggestions need confirmation and stay private");
  mockMode="bad-citation";
  expect((await ai(c.client)).status===502,"An answer with an invented citation was accepted");
  const beforeInvalid=(await c.client.workspace()).state.memories.length;
  mockMode="bad-evidence";
  expect((await extract(c.client,"I enjoy growing tomatoes in my garden.")).status===502,"Invented evidence was accepted");
  expect((await c.client.workspace()).state.memories.length===beforeInvalid,"Invalid extraction changed memory");
  mockMode="provider-error";
  const upstream=await ai(c.client);
  expect(upstream.status===503&&!upstream.raw.includes("Upstream details")&&(await c.client.workspace()).viewer.id===c.id,"An upstream key error leaked details or signed the user out");
  pass("invalid model output is discarded and provider failures preserve the user's session");
  // A held model response allows a real concurrent withdrawal through the HTTP API.
  mockMode="hold";
  const pending=ai(b.client,"Explain my shared ocean robotics goal.");
  await waitForMock(pending);
  const concurrentCalls=providerRequests.length;
  expect((await ai(b.client)).status===429&&providerRequests.length===concurrentCalls,"Concurrent AI requests were not bounded");
  await a.client.action({type:"sharing.revoke",recipientId:b.id});
  releaseMock();releaseMock=null;
  const withdrawn=await pending;
  expect(withdrawn.status===409&&!withdrawn.raw.includes("ocean robotics"),"An in-flight answer disclosed withdrawn context");
  pass("withdrawal during generation discards the entire answer and concurrency avoids duplicate calls");
  await publish(a,b,aiMemory);
  mockMode="hold";
  const expiring=ai(b.client,"Explain the ocean robotics goal.");
  await waitForMock(expiring);
  await admin.query("UPDATE app.grants SET expires_at=published_at+interval '1 millisecond' WHERE owner_id=$1 AND recipient_id=$2 AND active",[a.id,b.id]);
  releaseMock();releaseMock=null;
  expect((await expiring).status===409,"An expired source was released in an in-flight answer");
  pass("expiry during generation also discards the answer");
  mockMode="hold";
  const loggedOut=ai(c.client);
  await waitForMock(loggedOut);
  expect((await c.client.request("/api/auth/sign-out",{})).status===200,"AI test sign-out failed");
  releaseMock();releaseMock=null;
  expect((await loggedOut).status===401,"A model response was released after session revocation");
  pass("session revocation during generation blocks response delivery");
  const stored=await admin.query("SELECT column_name FROM information_schema.columns WHERE table_schema='app' AND table_name='ai_requests'");
  expect(!stored.rows.some(r=>/question|prompt|answer|message|response/.test(r.column_name)),"AI request tracking stores conversation text");
  const storedAudit=(await a.client.workspace()).state.activities;
  expect(storedAudit.some(e=>e.detail.includes("OpenRouter"))&&!JSON.stringify(storedAudit).includes("What ocean robotics goal has been shared?"),"AI access audit was absent or recorded the question");
  const today=(await admin.query("SELECT count FROM app.ai_daily_budget WHERE day=(now() AT TIME ZONE 'UTC')::date")).rows[0].count;
  const limited=await asActor(a,db=>db.query("SELECT app.claim_ai_request($1,'answer',NULL,$2) AS result",[randomUUID(),today]));
  expect(limited.rows[0].result==="limit","The shared daily AI allowance was not enforced");
  pass("AI activity omits questions, tracking stores metadata only, and the daily allowance is enforced");
  const quotaId=randomUUID();
  expect((await asActor(a,db=>db.query("SELECT app.claim_ai_request($1,'answer',NULL,$2) AS result",[quotaId,today+1]))).rows[0].result==="accepted","Provider quota fixture could not reserve its first call");
  expect((await asActor(a,db=>db.query("SELECT app.take_ai_provider_call($1,$2) AS allowed",[quotaId,today+1]))).rows[0].allowed,"The reserved first provider call was rejected");
  expect(!(await asActor(a,db=>db.query("SELECT app.take_ai_provider_call($1,$2) AS allowed",[quotaId,today+1]))).rows[0].allowed,"An additional provider call exceeded the shared daily limit");
  await asActor(a,db=>db.query("SELECT app.finish_ai_request($1,false)",[quotaId]));
  const boundedId=randomUUID();await asActor(a,db=>db.query("SELECT app.claim_ai_request($1,'answer',NULL,1000)",[boundedId]));
  const dispatches=[];for(let i=0;i<5;i++)dispatches.push((await asActor(a,db=>db.query("SELECT app.take_ai_provider_call($1,1000) AS allowed",[boundedId]))).rows[0].allowed);
  expect(dispatches.join(",")==="true,true,true,true,false","A single answer could dispatch more than four provider calls");
  await asActor(a,db=>db.query("SELECT app.finish_ai_request($1,false)",[boundedId]));
  pass("additional retrieval calls obey the remaining daily budget and the four-call workflow bound");
  await conversationCases({a,b,c,Client,admin,asActor,expect,pass,requests:providerRequests,
    setMock:(stage,mode)=>{mockStage=stage;mockMode=mode;},waitForMock,
    takeRelease:()=>{const release=releaseMock;releaseMock=null;if(!release)throw new Error("No held provider response exists");return release;}});
  await qualityCases({a,b,c,Client,admin,asActor,expect,pass,prepare,publish,requests:providerRequests,
    setMock:(stage,mode)=>{mockStage=stage;mockMode=mode;},waitForMock,
    takeRelease:()=>{const release=releaseMock;releaseMock=null;if(!release)throw new Error("No held provider response exists");return release;}});
  await runBeta();
  const extraSession=new Client();
  expect((await extraSession.request("/api/auth/sign-in/email",{email:a.email,password:a.password})).status===200,"A second session could not sign in");
  expect((await a.client.request("/api/auth/request-password-reset",{email:a.email,redirectTo:"/reset-password"})).status===200,"Password reset request failed");
  const resetURL=await emailLink(a.email,"Reset");
  const redirect=await anonymous.request(resetURL);
  const resetToken=new URL(redirect.location,origin).searchParams.get("token");
  expect(Boolean(resetToken),"Reset callback did not provide a token");
  const newPassword=randomBytes(20).toString("base64url");
  expect((await anonymous.request("/api/auth/reset-password",{newPassword,token:resetToken})).status===200,"Password reset failed");
  expect((await extraSession.request("/api/workspace")).status===401,"Password reset did not revoke previous sessions");
  const fresh=new Client();
  expect((await fresh.request("/api/auth/sign-in/email",{email:a.email,password:newPassword})).status===200,"The new password did not work");
  expect((await fresh.workspace()).state.memories.some(m=>m.id===privateId),"Memory did not persist through a fresh session");
  expect((await fresh.request("/api/auth/sign-out",{})).status===200,"Sign-out failed");
  expect((await fresh.request("/api/workspace")).status===401,"Signed-out session remained usable");
  pass("password reset revokes sessions; re-login retains data; sign-out removes access");
  }
  console.log(`${passed} integration scenarios passed against connectedmind_test. No app database data was reset.`);
}catch(error){console.error("Integration test failed: "+(error instanceof Error?error.message:"Unknown failure"));process.exitCode=1;}
finally{
  if(releaseMock)releaseMock();
  if(server){server.kill();await new Promise(resolve=>{if(server.exitCode!==null)resolve();else{server.once("exit",resolve);setTimeout(resolve,3000);}});}
  await Promise.all([admin.end(),app.end(),identity.end()]);
  provider.closeAllConnections();await new Promise(resolve=>provider.close(resolve));
}
