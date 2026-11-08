import {randomUUID} from "node:crypto";

// Ordinary fictional functional/load scenarios; every inference uses the local mock.
export async function betaCases({a,b,c,Client,account,emailLink,admin,asActor,expect,pass,prepare,publish,requests,setMock,waitForMock,takeRelease}) {
  const origin="http://127.0.0.1:3001",releases=new Set();
  const reset=()=>admin.query("DELETE FROM app.request_budgets WHERE actor_id=ANY($1::text[]) AND kind IN('query','mutation')",[[a.id,b.id,c.id]]);
  const settings=async(user,changes,expectedRevision)=>{
    const w=await user.client.workspace();return user.client.request("/api/account/preferences",{expectedRevision:expectedRevision??w.preferences.revision,...changes},{},"PATCH");
  };
  const create=async(user,title)=>{const id=randomUUID();expect((await user.client.request("/api/conversations",{conversationId:id})).status===200,"Beta chat creation failed");if(title)expect((await user.client.request("/api/conversations/"+id,{title},{},"PATCH")).status===200,"Beta chat rename failed");return id;};
  const send=async(user,id,question,rerank=false)=>{
    const page=await user.client.request("/api/conversations/"+id),body={turnId:randomUUID(),attemptId:randomUUID(),question,scope:"all",afterTurnId:page.data.conversation.lastTurnId,rerank};
    return {body,promise:user.client.request("/api/conversations/"+id+"/turns",body)};
  };
  const hold=()=>{const release=takeRelease();releases.add(release);return()=>{releases.delete(release);release();};};
  async function seedTail(user,id,count,deps=[],firstQuestion) {
    return asActor(user,async db=>{
      const start=(await db.query("SELECT next_sequence FROM app.conversations WHERE id=$1 FOR UPDATE",[id])).rows[0].next_sequence;
      let last;
      for(let i=0;i<count;i++) {
        const sequence=start+i,turnId=randomUUID(),attemptId=randomUUID();last=turnId;
        await db.query(`INSERT INTO app.conversation_turns(id,conversation_id,owner_id,sequence,question,scope,state,current_attempt_id,answer_text,mode,dependencies,finished_at)
          VALUES($1,$2,$3,$4,$5,'all','completed',$6,'A general fictional planning note.','ai',$7,now())`,[turnId,id,user.id,sequence,i===0&&firstQuestion?firstQuestion:"A fictional planning step "+sequence,attemptId,JSON.stringify(deps)]);
        await db.query("INSERT INTO app.conversation_attempts(id,turn_id,conversation_id,owner_id) VALUES($1,$2,$3,$4)",[attemptId,turnId,id,user.id]);
      }
      await db.query("UPDATE app.conversations SET next_sequence=$2 WHERE id=$1",[id,start+count]);return last;
    });
  }
  const remove=user=>user.client.request("/api/account/delete",{password:user.password,confirmation:"DELETE MY ACCOUNT"});
  try {
    await reset();
    const old=(await b.client.workspace()).preferences;
    expect((await settings(b,{useMemory:false})).status===200,"Memory setting could not be disabled");
    expect((await settings(b,{useMemory:true},old.revision)).status===409,"A stale preference edit was accepted");
    expect((await b.client.request("/api/account/preferences",{expectedRevision:0,firstChatAt:new Date().toISOString()},{},"PATCH")).status===400,"Client supplied onboarding milestones were accepted");
    const paused=await prepare(b.client);expect(paused.status===200&&!paused.data.enabled,"Disabled memory still allowed background preparation");
    const coldStart=requests.length,off=await b.client.request("/api/assistant/query",{question:"What personal memories are available?",scope:"all",requestId:randomUUID()});
    expect(off.status===200&&off.data.facts.length===0&&requests.slice(coldStart).length===1&&JSON.parse(requests.at(-1).messages.at(-1).content).context.length===0,"Disabled memory entered inference or retrieval stages");
    pass("settings persist with stale-write protection and memory off disables all retrieval and preparation");

    const long=await create(b,"Fictional long conversation");
    await seedTail(b,long,42,[],"My fictional prototype is called Juniper Lantern.");
    const start=requests.length,first=await send(b,long,"Which prototype name did I choose earlier?"),result=await first.promise;
    const reply=result.data?.turns.at(-1)?.reply;
    expect(result.status===200&&reply.history.summaryUsed&&reply.history.summarizedTurns===16&&reply.text.includes("Juniper Lantern"),"Early long-chat context was not preserved by a summary");
    expect(reply.history.turnsUsed===6&&reply.timings.stages.summary>=0&&reply.timings.providerCalls===2,"Summary and recent history exceeded their bounds or lost timing counts");
    const summaryRequest=requests.slice(start).find(p=>p.response_format?.json_schema.name==="conversation_summary");
    const summaryInput=JSON.parse(summaryRequest.messages.at(-1).content);
    expect(summaryInput.turns.length===16&&summaryInput.turns[0].turn===1&&summaryInput.turns.at(-1).turn===16,"Summary selected the wrong bounded older range");
    expect(!JSON.stringify(summaryInput).includes(first.body.turnId)&&!JSON.stringify(summaryInput).includes(long),"Internal chat identifiers reached the summary model");
    const answerInput=JSON.parse(requests.at(-1).messages.at(-1).content);
    expect(answerInput.conversationSummary[0].evidence.includes("Juniper Lantern")&&requests.at(-1).messages.length===14,"Summary did not stay distinct from recent messages");
    expect((await asActor(c,db=>db.query("SELECT 1 FROM app.conversation_summaries WHERE conversation_id=$1",[long]))).rowCount===0,"Summary RLS crossed accounts");
    pass("a 42-turn chat recalls an early quote through a private bounded summary plus six recent pairs");

    const next=await send(b,long,"Continue the fictional planning discussion."),nextReply=await next.promise;
    expect(nextReply.status===200&&nextReply.data.turns.at(-1).reply.history.summaryThrough===32,"Incremental summary did not extend the verified prefix");
    expect((await admin.query("SELECT count(*)::int AS count FROM app.conversation_summaries WHERE conversation_id=$1",[long])).rows[0].count===1,"Superseded summaries accumulated for one source prefix");
    const replayCalls=requests.length;
    expect((await b.client.request("/api/conversations/"+long+"/turns",next.body)).data.replayed&&requests.length===replayCalls,"A summarized reply replay repeated model calls");
    expect((await settings(b,{useSummaries:false})).status===200,"Summary use could not be disabled");
    expect((await admin.query("SELECT 1 FROM app.conversation_summaries WHERE conversation_id=$1",[long])).rowCount===0,"Disabling summaries did not remove owned stored summaries");
    const noSummaryStart=requests.length,without=await send(b,long,"Continue with recent discussion only.");
    expect((await without.promise).status===200&&!requests.slice(noSummaryStart).some(p=>p.response_format?.json_schema.name==="conversation_summary")&&!JSON.parse(requests.at(-1).messages.at(-1).content).conversationSummary,"Summary-off still used or generated a summary");
    await settings(b,{useSummaries:true});
    pass("incremental summaries extend their source prefix, replay without calls, and are removed when disabled");

    const malformed=await create(b,"Summary fallback fixture");await seedTail(b,malformed,12);
    setMock("chat/completions","bad-summary");const bad=await send(b,malformed,"Continue this fictional discussion.");const fallback=await bad.promise;
    expect(fallback.status===200&&!fallback.data.turns.at(-1).reply.history.summaryUsed&&fallback.data.turns.at(-1).reply.history.notice.includes("could not"),"Invalid summary evidence did not retain recent-history fallback");
    expect((await admin.query("SELECT 1 FROM app.conversation_summaries WHERE conversation_id=$1",[malformed])).rowCount===0,"Invented summary evidence was saved");
    pass("unverifiable summary quotes are discarded with a visible recent-history fallback");

    setMock("chat/completions","hold");const summaryOff=await send(b,malformed,"Extend the fictional summary.");await waitForMock(summaryOff.promise);const summaryOffRelease=hold();
    await settings(b,{useSummaries:false});summaryOffRelease();expect((await summaryOff.promise).status===409,"Disabling summaries did not fence an in-flight summary request");
    expect((await admin.query("SELECT 1 FROM app.conversation_summaries WHERE owner_id=$1",[b.id])).rowCount===0,"An in-flight summary was written after summaries were disabled");
    await settings(b,{useSummaries:true});
    pass("disabling summary use fences pending generation and prevents late summary persistence");

    await settings(b,{useMemory:true});
    const raceChat=await create(b,"Context settings race");setMock("chat/completions","hold");
    const changing=await send(b,raceChat,"Discuss my fictional context.");await waitForMock(changing.promise);const releaseChanging=hold();
    await settings(b,{useMemory:false});releaseChanging();
    expect((await changing.promise).status===409,"Changing context settings did not discard an in-flight reply");
    await settings(b,{useMemory:true});
    const recovered=await b.client.request("/api/conversations/"+raceChat+"/turns/"+changing.body.turnId+"/retry",{attemptId:randomUUID()});
    expect(recovered.status===200,"Explicit retry did not pick up current context settings");
    pass("context settings changes fence in-flight answers and explicit retries use current settings");

    const w=await a.client.action({type:"memory.add",text:"My fictional AmberCove orchard harvest is planned for 2027.",category:"Goals"});
    const shared=w.state.memories.find(m=>m.versions.at(-1).text.includes("AmberCove")).id;await publish(a,b,shared);
    const dependent=await create(b,"Uncited summary dependency");const base=await send(b,dependent,"What context is available for a fictional planning session?");expect((await base.promise).status===200,"Shared summary baseline failed");
    const deps=(await admin.query("SELECT dependencies FROM app.conversation_turns WHERE id=$1",[base.body.turnId])).rows[0].dependencies;
    expect(deps.some(d=>d.ownerId===a.id),"Uncited shared context dependency was lost");
    await seedTail(b,dependent,19,deps);
    const summarized=await send(b,dependent,"Continue the fictional planning discussion.");expect((await summarized.promise).data.turns.at(-1).reply.history.summaryUsed,"Shared dependency summary was not generated");
    setMock("chat/completions","hold");const withdrawn=await send(b,dependent,"Expand this fictional discussion.");await waitForMock(withdrawn.promise);const releaseWithdrawn=hold();
    await a.client.action({type:"sharing.revoke",recipientId:b.id});releaseWithdrawn();
    expect((await withdrawn.promise).status===409,"Withdrawal during summarization released a reply");
    expect((await asActor(b,db=>db.query("SELECT 1 FROM app.conversation_summaries WHERE conversation_id=$1",[dependent]))).rowCount===0,"RLS exposed a withdrawn dependent summary");
    const safeStart=requests.length,safe=await send(b,dependent,"Start an independent fictional gardening topic.");expect((await safe.promise).status===200,"Independent history could not recover after withdrawal");
    expect(!JSON.stringify(requests.slice(safeStart)).includes("AmberCove")&&!JSON.parse(requests.at(-1).messages.at(-1).content).conversationSummary,"Withdrawn material returned through summary or history");
    pass("withdrawal of an uncited ancestor during summary generation blocks release and future summary reuse");

    let cw=await c.client.action({type:"memory.add",text:"My fictional CedarQuartz prototype uses copper roofs.",category:"Projects"});
    const own=cw.state.memories.find(m=>m.versions.at(-1).text.includes("CedarQuartz")).id,ownChat=await create(c,"Private version summary");
    const ownFirst=await send(c,ownChat,"Describe my CedarQuartz prototype.");expect((await ownFirst.promise).status===200,"Private summary baseline failed");
    const ownDeps=(await admin.query("SELECT dependencies FROM app.conversation_turns WHERE id=$1",[ownFirst.body.turnId])).rows[0].dependencies;
    await seedTail(c,ownChat,18,ownDeps);const ownSummary=await send(c,ownChat,"Continue the fictional prototype discussion.");expect((await ownSummary.promise).status===200,"Private summary generation failed");
    const outcomes=await Promise.all(["glass roofs","stone roofs"].map(text=>c.client.request("/api/workspace/actions",{type:"memory.update",id:own,expectedVersion:1,text:"My fictional CedarQuartz prototype uses "+text+"."})));
    expect(outcomes.map(r=>r.status).sort().join(",")==="200,409","Conflicting updates overwrote the same source version");
    const ownStart=requests.length,ownFresh=await send(c,ownChat,"Describe my CedarQuartz prototype now.");expect((await ownFresh.promise).status===200,"Updated private source could not recover");
    expect(!JSON.stringify(requests.slice(ownStart)).includes("copper roofs"),"An obsolete private version re-entered a prompt through a summary");
    pass("private source edits invalidate old summaries and simultaneous conflicting updates preserve one immutable winner");

    await admin.query("DELETE FROM app.memory_embeddings WHERE viewer_id=$1",[c.id]);
    setMock("embeddings","hold");const indexOff=prepare(c.client);await waitForMock(indexOff);const indexOffRelease=hold();
    await settings(c,{useMemory:false});indexOffRelease();expect((await indexOff).status===409,"Memory-off did not discard pending passage preparation");
    expect((await admin.query("SELECT 1 FROM app.memory_embeddings WHERE viewer_id=$1",[c.id])).rowCount===0,"Index result was written after memory use was disabled");
    await settings(c,{useMemory:true});
    pass("memory-off changes also fence in-flight background indexing and prevent vector writes");

    await reset();
    const rare=randomUUID();
    await asActor(b,async db=>{
      for(let i=0;i<300;i++) {
        const id=i===299?rare:randomUUID();
        await db.query("INSERT INTO app.memories(id,owner_id,category) VALUES($1,$2,'Projects')",[id,b.id]);
        await db.query("INSERT INTO app.memory_versions(memory_id,version,owner_id,body) VALUES($1,1,$2,$3)",[id,b.id,i===299?"CobaltSonnet is my fictional compost planner.":"I maintain fictional garden marker number "+i+"."]);
      }
    });
    await admin.query("DELETE FROM app.memory_embeddings WHERE viewer_id=$1",[b.id]);
    expect((await prepare(b.client)).data.pending>=284,"Large collection indexing was not incremental");
    expect((await prepare(b.client)).data.indexed===32,"Large collection batch progression was incorrect");
    const largeStart=requests.length,large=await b.client.request("/api/assistant/query",{question:"CobaltSonnet",scope:"all",requestId:randomUUID(),rerank:false});
    expect(large.status===200&&large.data.retrieval.total>=300&&large.data.retrieval.indexed===32,"Large collection retrieval lost coverage information");
    const largeCalls=requests.slice(largeStart),largeInput=JSON.parse(largeCalls.at(-1).messages.at(-1).content);
    expect(largeInput.context.length<=12&&largeInput.context.some(f=>f.text.includes("CobaltSonnet"))&&!largeCalls.some(p=>p.input_type==="passage"),"Partial indexing lost a keyword match or exceeded answer disclosure bounds");
    pass("300 added memories retain bounded batch progress and keyword recall while most vectors are missing");

    setMock("chat/completions","hold");const firstHeld=b.client.request("/api/assistant/query",{question:"Explain a fictional garden project.",scope:"all",requestId:randomUUID(),rerank:false});await waitForMock(firstHeld);const firstRelease=hold();
    setMock("chat/completions","hold");const secondHeld=c.client.request("/api/assistant/query",{question:"Explain a fictional prototype.",scope:"all",requestId:randomUUID(),rerank:false});await waitForMock(secondHeld);const secondRelease=hold();
    const heldCount=requests.length,third=await a.client.request("/api/assistant/query",{question:"A third fictional request.",scope:"all",requestId:randomUUID()});
    expect(third.status===429&&requests.length===heldCount,"The third simultaneous account exceeded global model concurrency");
    firstRelease();secondRelease();expect((await firstHeld).status===200&&(await secondHeld).status===200,"Concurrent independent users could not finish");
    pass("two accounts can generate simultaneously while a third is rejected before model dispatch");

    const privateText="This unshared VioletLedger note must stay out of another account export.";
    await a.client.action({type:"memory.add",text:privateText,category:"Personal"});
    await b.client.action({type:"memory.update",id:rare,text:"CobaltSonnet is my revised fictional compost planner.",expectedVersion:1});
    await b.client.action({type:"memory.archive",id:rare});
    const anonymous=new Client();expect((await anonymous.request("/api/account/export")).status===401,"Anonymous data export was allowed");
    const exported=await b.client.request("/api/account/export");
    expect(exported.status===200&&exported.contentType.includes("ndjson")&&exported.disposition.includes("attachment"),"Export was not a private downloadable stream");
    const records=exported.raw.trim().split("\n").map(line=>JSON.parse(line)),end=records.at(-1);
    expect(records[0].type==="export_manifest"&&end.type==="export_complete"&&end.counts.memory>=300,"Export did not finish every bounded page");
    expect(records.some(r=>r.type==="memory"&&r.data.id===rare&&r.data.status==="archived")&&records.filter(r=>r.type==="memory_version"&&r.data.memory_id===rare).length===2,"Export omitted archived memory or immutable versions");
    expect(records.filter(r=>r.type==="memory").every(r=>r.data.owner_id===b.id)&&!exported.raw.includes(privateText)&&!exported.raw.includes(b.password)&&!/"(?:password|token_hash|sessionToken|input_hash)"\s*:/.test(exported.raw),"Export crossed ownership or included secret fields");
    pass("streamed export pages large histories and archived versions with completion markers, ownership, and no credential fields");

    const exportSession=new Client();expect((await exportSession.request("/api/auth/sign-in/email",{email:b.email,password:b.password})).status===200,"Export logout session failed");
    const blocker=await admin.connect();let reader;
    try {
      await blocker.query("BEGIN");await blocker.query("LOCK app.memories IN ACCESS EXCLUSIVE MODE");
      const stream=await fetch(origin+"/api/account/export",{headers:{Cookie:[...exportSession.cookies].map(([k,v])=>k+"="+v).join("; ")}});
      expect(stream.status===200&&stream.body,"Export logout stream did not open");reader=stream.body.getReader();
      const firstChunk=await reader.read();expect(!firstChunk.done,"Export did not produce its manifest");
      expect((await exportSession.request("/api/auth/sign-out",{})).status===200,"Export session logout failed");
      await blocker.query("COMMIT");let aborted=false;
      try{while(!(await reader.read()).done){}}catch{aborted=true;}
      expect(aborted,"A revoked export session completed after its blocked data page resumed");
    }finally{await blocker.query("ROLLBACK");blocker.release();if(reader)await reader.cancel().catch(()=>{});}
    pass("logout during a streamed export aborts the download before a delayed page can be delivered");

    const d=await account("BetaGuide"),e=await account("BetaRecipient");
    let dw=await d.client.workspace();expect(!dw.onboarding.firstChatAt&&!dw.onboarding.memoryReviewedAt&&!dw.onboarding.recallAt,"A new account had invented onboarding progress");
    const guideChat=await create(d),guide=await send(d,guideChat,"I am learning TypeScript and building a fictional FernPlanner.");expect((await guide.promise).status===200,"Onboarding first chat failed");
    expect((await d.client.workspace()).onboarding.firstChatAt,"First completed chat did not advance onboarding");
    const suggestions=await d.client.request("/api/assistant/suggestions",{messageId:guide.body.turnId,requestId:randomUUID()});
    const suggested=suggestions.data.workspace.state.memories.find(m=>m.sourceMessageId===guide.body.turnId);
    expect(suggested&&!(await d.client.workspace()).onboarding.memoryReviewedAt,"Unconfirmed suggestion completed the review step");
    await d.client.action({type:"memory.update",id:suggested.id,expectedVersion:1,text:"I am learning TypeScript and building a fictional FernPlanner.",confirm:true});
    const same=await send(d,guideChat,"What project am I building?");expect((await same.promise).status===200&&!(await d.client.workspace()).onboarding.recallAt,"Same-chat use completed cross-chat recall");
    expect((await d.client.request("/api/conversations/"+guideChat,undefined,{Origin:origin},"DELETE")).status===200,"Onboarding source chat deletion failed");
    await settings(d,{useMemory:false});const offChat=await create(d),offTurn=await send(d,offChat,"What project am I building?");expect((await offTurn.promise).status===200&&!(await d.client.workspace()).onboarding.recallAt,"Memory-off answer completed cross-chat recall");
    await settings(d,{useMemory:true});const newChat=await create(d),recall=await send(d,newChat,"What project am I building?");expect((await recall.promise).status===200&&(await d.client.workspace()).onboarding.recallAt,"Cited cross-chat recall did not complete onboarding");
    expect((await settings(d,{onboardingDismissed:true})).status===200&&(await d.client.workspace()).preferences.onboardingDismissed,"Guide dismissal did not persist");
    expect((await settings(d,{onboardingDismissed:false})).status===200&&!(await d.client.workspace()).preferences.onboardingDismissed,"Guide could not be reopened");
    pass("onboarding advances only through a completed chat, reviewed source-linked memory, and cited recall in another chat");

    await d.client.action({type:"invitation.create",email:e.email,relationship:"Friend"});
    const token=new URL(await emailLink(e.email,"invitation")).searchParams.get("token");expect((await e.client.request("/api/invitations/accept",{token})).status===200,"Deletion recipient connection failed");
    await publish(d,e,suggested.id,2);
    const ownE=await e.client.action({type:"memory.add",text:"My unrelated fictional GreenFox note stays with me.",category:"Personal"});
    const eMemory=ownE.state.memories.find(m=>m.ownerId===e.id).id;
    expect((await prepare(e.client)).data.state==="ready","Deletion cache fixture failed");
    const eChat=await create(e),eFirst=await send(e,eChat,"Explain the fictional FernPlanner context.");expect((await eFirst.promise).status===200,"Deletion shared reply fixture failed");
    const eDeps=(await admin.query("SELECT dependencies FROM app.conversation_turns WHERE id=$1",[eFirst.body.turnId])).rows[0].dependencies;expect(eDeps.some(dep=>dep.ownerId===d.id),"Deletion reply lost shared dependency");
    await seedTail(e,eChat,18,eDeps);const eSummary=await send(e,eChat,"Continue the fictional plan.");expect((await eSummary.promise).status===200,"Deletion summary fixture failed");
    expect((await admin.query("SELECT 1 FROM app.conversation_summaries WHERE owner_id=$1",[e.id])).rowCount>0,"Deletion summary was not stored");
    expect((await d.client.request("/api/account/delete",{password:"incorrect-fictional-password",confirmation:"DELETE MY ACCOUNT"})).status===400,"Wrong password deleted an account");
    expect((await d.client.request("/api/account/delete",{password:d.password,confirmation:"wrong"})).status===400,"Missing literal confirmation was accepted");
    expect((await d.client.request("/api/account/delete",{password:d.password,confirmation:"DELETE MY ACCOUNT",ownerId:e.id})).status===400,"Deletion accepted an alternate target");
    expect((await d.client.request("/api/account/delete",{password:d.password,confirmation:"DELETE MY ACCOUNT"},{Origin:"http://outside.example"})).status===403,"Cross-origin account deletion was allowed");
    const secondSession=new Client();expect((await secondSession.request("/api/auth/sign-in/email",{email:d.email,password:d.password})).status===200,"Deletion extra session failed");
    const dBusyChat=await create(d);setMock("chat/completions","hold");const dBusy=await send(d,dBusyChat,"Explain my fictional project.");await waitForMock(dBusy.promise);const dRelease=hold();
    expect((await remove(d)).status===409&&(await d.client.workspace()).viewer.id===d.id,"Deletion did not preserve an active request reservation");dRelease();expect((await dBusy.promise).status===200,"Current reply could not finish before deletion");
    pass("account deletion requires the password, literal confirmation, same origin, and completion of owned active AI work");

    const questionsBefore=(await admin.query("SELECT count(*)::int AS count FROM app.conversation_turns WHERE owner_id=$1",[e.id])).rows[0].count;
    setMock("chat/completions","hold");const late=await send(e,eChat,"Expand the shared fictional plan.");await waitForMock(late.promise);const lateRelease=hold();
    expect((await remove(d)).status===200,"Password-confirmed account erasure failed");lateRelease();expect((await late.promise).status===409,"A late summary recreated or disclosed a deleted source account");
    expect((await d.client.request("/api/workspace")).status===401&&(await secondSession.request("/api/workspace")).status===401,"Deletion did not invalidate every session");
    const residue=(await admin.query(`SELECT (SELECT count(*) FROM identity."user" WHERE id=$1)+(SELECT count(*) FROM identity.account WHERE "userId"=$1)+(SELECT count(*) FROM identity.session WHERE "userId"=$1)+
      (SELECT count(*) FROM app.profiles WHERE id=$1)+(SELECT count(*) FROM app.memories WHERE owner_id=$1)+(SELECT count(*) FROM app.memory_versions WHERE owner_id=$1)+
      (SELECT count(*) FROM app.conversations WHERE owner_id=$1)+(SELECT count(*) FROM app.conversation_turns WHERE owner_id=$1)+(SELECT count(*) FROM app.grants WHERE owner_id=$1 OR recipient_id=$1)+
      (SELECT count(*) FROM app.memory_embeddings WHERE owner_id=$1 OR viewer_id=$1)+(SELECT count(*) FROM app.user_preferences WHERE owner_id=$1) AS count`,[d.id])).rows[0].count;
    expect(Number(residue)===0,"Account erasure retained controlled identity/application records");
    expect((await admin.query("SELECT 1 FROM app.conversation_summaries WHERE owner_id=$1",[e.id])).rowCount===0,"Deletion retained or recreated dependent recipient summaries");
    let lateInsertDenied=false;
    try{await asActor(e,db=>db.query(`INSERT INTO app.conversation_summaries(conversation_id,owner_id,scope,from_sequence,through_sequence,summary_text,dependencies,source_hash,model)
      VALUES($1,$2,'all',1,1,$3,$4,$5,'test/model')`,[eChat,e.id,JSON.stringify([{turn:1,role:"user",evidence:"Fictional"}]),JSON.stringify(eDeps),"a".repeat(64)]));}catch(error){lateInsertDenied=error.code==="42501";}
    expect(lateInsertDenied,"Direct runtime summary insertion accepted a deleted source dependency");
    const eRows=(await admin.query("SELECT answer_text,reply_facts,state FROM app.conversation_turns WHERE owner_id=$1",[e.id])).rows;
    expect(eRows.length===questionsBefore+1&&eRows.every(row=>row.state==="failed"&&row.answer_text===null&&row.reply_facts.length===0),"Deletion removed recipient questions or retained derived answers");
    expect((await e.client.workspace()).state.memories.some(m=>m.id===eMemory),"Deleting a connected account removed unrelated owned data");
    const afterDeleteStart=requests.length,independent=await send(e,eChat,"Describe my unrelated fictional GreenFox note.");expect((await independent.promise).status===200&&!JSON.stringify(requests.slice(afterDeleteStart)).includes("FernPlanner"),"Deleted data returned through recipient history or retrieval");
    expect((await remove(e)).status===200,"Temporary recipient fixture could not be removed");
    pass("atomic account erasure purges owned records and dependent shared copies, retains others' questions/data, and fences late summaries");
  }finally{for(const release of releases)release();}
}
