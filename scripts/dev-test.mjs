// Optional visual QA sandbox. Never connects to the application database.
import { spawn } from "node:child_process";
import { randomBytes,randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { writeFile, mkdir } from "node:fs/promises";
import { Pool } from "pg";
import { createServer } from "node:http";
import {createServer as createPortProbe} from "node:net";
import "./environment.mjs";
const env={...process.env,APP_ORIGIN:"http://127.0.0.1:3001",NEXT_DIST_DIR:".next-test",CONNECTEDMIND_TEST_MODE:"true"};
for(const key of ["DATABASE_ADMIN_URL","DATABASE_URL","AUTH_DATABASE_URL"]){const u=new URL(env[key]);u.pathname="/connectedmind_test";env[key]=u.toString();}
const probe=createPortProbe();await new Promise((resolve,reject)=>{probe.once("error",reject);probe.listen(3001,"127.0.0.1",resolve);});await new Promise(resolve=>probe.close(resolve));
let provider;
if(process.argv.includes("--mock-ai")){
  env.OPENROUTER_API_KEY="synthetic-test-key";env.OPENROUTER_MODEL="test/ui-preview";env.AI_DAILY_REQUEST_LIMIT="1000";
  provider=createServer(async(req,res)=>{
    if(req.headers.authorization!=="Bearer synthetic-test-key"){res.writeHead(401);res.end();return;}
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const payload=JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if(req.url==="/api/v1/embeddings"){
      const input=Array.isArray(payload.input)?payload.input:[payload.input];
      res.writeHead(200,{"Content-Type":"application/json"});res.end(JSON.stringify({model:payload.model,data:input.map((_,index)=>({index,embedding:[1,...Array(2047).fill(0)]}))}));return;
    }
    if(req.url==="/api/v1/rerank"){
      res.writeHead(200,{"Content-Type":"application/json"});res.end(JSON.stringify({model:payload.model,results:payload.documents.map((_,index)=>({index,relevance_score:1/(index+1)})).slice(0,payload.top_n)}));return;
    }
    const input=JSON.parse(payload.messages.at(-1).content);
    if(payload.response_format.json_schema.name==="conversation_summary"){
      const notes=[...(input.previousNotes??[]),...input.turns.map(t=>({turn:t.turn,role:"user",evidence:t.user.slice(0,240)}))].slice(0,8);
      res.writeHead(200,{"Content-Type":"application/json"});res.end(JSON.stringify({choices:[{finish_reason:"stop",message:{content:JSON.stringify({notes})}}]}));return;
    }
    const value=payload.response_format.json_schema.name==="memory_suggestions"
      ? {suggestions:[{text:input.message,category:"Projects",evidence:input.message.slice(0,500)}]}
      : {answer:input.context.length?"Your saved goal: "+input.context[0].text+" [S1].\n\n### A small next step\n\n1. **Sketch** one garden-planning screen.\n2. Build a small prototype, then review what you learned.\n\n```js\nconst nextStep = \"Sketch a garden plan\";\n```\n\n| Focus | First action |\n| --- | --- |\n| Garden planner | Choose one small feature |":input.conversationSummary?.length?"Earlier in this conversation you said: "+input.conversationSummary[0].evidence:"We can think through your message together. Choose one small next step, then review any details you want to save as memory.",citations:input.context.length?["S1"]:[]};
    res.writeHead(200,{"Content-Type":"application/json"});res.end(JSON.stringify({choices:[{finish_reason:"stop",message:{content:JSON.stringify(value)}}]}));
  });
  await new Promise((resolve,reject)=>{provider.once("error",reject);provider.listen(0,"127.0.0.1",resolve);});
  env.CONNECTEDMIND_MOCK_OPENROUTER_URL="http://127.0.0.1:"+provider.address().port+"/api/v1/chat/completions";
}
const server=spawn(process.execPath,["node_modules/next/dist/bin/next","dev","--hostname","127.0.0.1","--port","3001"],{env,stdio:["ignore","pipe","pipe"],windowsHide:true});
server.stdout.resume();server.stderr.resume();
const admin=new Pool({connectionString:env.DATABASE_ADMIN_URL,max:1});
try{
  let ready=false;for(let i=0;i<90;i++){if(server.exitCode!==null)throw new Error("Test preview server could not start");try{ready=(await fetch(env.APP_ORIGIN+"/sign-in")).status===200;if(ready)break;}catch{}await delay(500);}if(!ready)throw new Error("Test preview server did not become ready");
  await admin.query('DELETE FROM identity."rateLimit"');
  const email="visual-"+randomBytes(6).toString("hex")+"@example.test",password=randomBytes(24).toString("base64url");
  const response=await fetch(env.APP_ORIGIN+"/api/auth/sign-up/email",{method:"POST",headers:{Origin:env.APP_ORIGIN,"Content-Type":"application/json"},body:JSON.stringify({name:"Alex Preview",email,password})});
  if(!response.ok)throw new Error("Visual test account could not be created");
  const user=await admin.query('UPDATE identity."user" SET "emailVerified"=true WHERE email=$1 RETURNING id',[email]);
  if(user.rowCount!==1)throw new Error("Visual test account was not found");
  const id=user.rows[0].id;
  await admin.query("BEGIN");
  if(!process.argv.includes("--onboarding")){
  const memory=await admin.query("INSERT INTO app.memories(owner_id,category) VALUES($1,'Goals') RETURNING id",[id]);
  await admin.query("INSERT INTO app.memory_versions(memory_id,version,owner_id,body) VALUES($1,1,$2,'I want to complete my fictional garden planner in 2027.')",[memory.rows[0].id,id]);
  }
  if(process.argv.includes("--long-chat")){
    const conversation=randomUUID();await admin.query("INSERT INTO app.conversations(id,owner_id,title,next_sequence) VALUES($1,$2,'A longer fictional conversation',19)",[conversation,id]);
    for(let sequence=1;sequence<=18;sequence++){
      const turn=randomUUID(),attempt=randomUUID();
      await admin.query(`INSERT INTO app.conversation_turns(id,conversation_id,owner_id,sequence,question,scope,state,current_attempt_id,answer_text,mode,model,finished_at)
        VALUES($1,$2,$3,$4,$5,'all','completed',$6,'Let us consider one small feature at a time.','ai','test/ui-preview',now())`,[turn,conversation,id,sequence,sequence===1?"My fictional prototype is called Blue Moss.":"A fictional planning step "+sequence+".",attempt]);
      await admin.query("INSERT INTO app.conversation_attempts(id,turn_id,conversation_id,owner_id) VALUES($1,$2,$3,$4)",[attempt,turn,conversation,id]);
    }
  }
  await admin.query("COMMIT");
  await mkdir('.cache',{recursive:true});
  // Ephemeral fixture only, ignored by Git. Never use this file for user credentials.
  await writeFile('.cache/visual-fixture.json',JSON.stringify({email,password}),{mode:0o600});
  console.log("Isolated visual preview ready at http://127.0.0.1:3001. Fixture credentials were not printed.");
}catch(error){console.error(error instanceof Error?error.message:"Visual preview failed");server.kill();process.exitCode=1;}
finally{await admin.end();}
function stop(){server.kill();if(provider){provider.closeAllConnections();provider.close();}}
process.on("SIGINT",stop);
process.on("SIGTERM",stop);
server.once("exit",()=>{if(provider){provider.closeAllConnections();provider.close();}process.exit();});
