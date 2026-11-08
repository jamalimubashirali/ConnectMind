// One live answer through the actual app, using only this fixed fictional fixture.
import "./environment.mjs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { Pool } from "pg";
import { presentationChecks, qualityFixtures } from "./quality-fixtures.mjs";
import { evaluationFailure } from "./evaluation-outcome.mjs";
import {liveContinuity} from "./continuity-live-case.mjs";

assert(process.argv.includes("--synthetic") || process.argv.includes("--list"), "Use --synthetic to permit provider collection of the fixed fictional fixture.");
const models = { chat: process.env.OPENROUTER_MODEL?.trim(), embedding: process.env.OPENROUTER_EMBEDDING_MODEL?.trim(), rerank: process.env.OPENROUTER_RERANK_MODEL?.trim() };
assert(models.chat === "nvidia/nemotron-3.5-super-vl:free" && models.embedding === "nvidia/nemotron-3-embed-1b:free" && models.rerank === "nvidia/nemotron-3.5-rerank-8b:free", "Select the tested free NVIDIA profile first.");
const fixture = { name: "Alex Fixture", memories: ["I am learning TypeScript and building a gardening planner for small vegetable plots.", "I collect imaginary moon rocks and paint miniature spacecraft."], question: "What software am I building to help plan a garden?" };
const quality = process.argv.includes("--quality"), conversations = process.argv.includes("--conversations"),continuity=process.argv.includes("--continuity");
const selectedIds = process.argv.filter(arg=>arg.startsWith("--case=")).map(arg=>arg.slice(7));
const cases = qualityFixtures.filter(item=>process.argv.includes("--all") || (selectedIds.length?selectedIds.includes(item.id):["paraphrase","missing-detail"].includes(item.id)));
assert(!selectedIds.some(id=>!qualityFixtures.some(item=>item.id===id)),"Unknown quality case; inspect --list first.");
assert(Number(quality)+Number(conversations)+Number(continuity)<=1,"Choose one live evaluation mode.");
const maximumCalls = continuity?2:quality ? 1+cases.reduce((sum,item)=>sum+(item.intro?10:5)+(item.update?1:0),0) : conversations ? 7 : 4;
const callCap = Number(process.argv.find(arg=>arg.startsWith("--max-calls="))?.slice(12)??11);
assert(!quality || process.argv.includes("--list") || (Number.isInteger(callCap)&&callCap>=maximumCalls&&callCap<=30),"Quality call cap must cover the selected cases and be at most 30. Use --list to preview; --all needs --max-calls=27.");
if (conversations) fixture.question = "For this fictional conversation, call my prototype Cedar Lantern. What software am I building to help plan a garden?";
if(continuity){fixture.memories=[];fixture.question="Which prototype name did I choose near the start of this fictional conversation?";}
if (process.argv.includes("--list")) { console.log(JSON.stringify({ models, fixture, conversations, quality,continuity, ...(quality?{cases:cases.map(({id,question,expected})=>({id,question,expected})),availableCases:qualityFixtures.map(item=>item.id)}:{}), syntheticOnly: true, inferenceRequests: 0, maximumInferenceRequests: maximumCalls },null,2)); process.exit(0); }
assert(process.env.OPENROUTER_API_KEY?.trim(), "Missing the saved OpenRouter key.");
assert(!process.env.CONNECTEDMIND_MOCK_OPENROUTER_URL, "Disable the mock override before a live check.");
const origin = "http://127.0.0.1:3001";
const env = { ...process.env, APP_ORIGIN: origin, NEXT_DIST_DIR: ".next-test", CONNECTEDMIND_TEST_MODE: "true", CONNECTEDMIND_SYNTHETIC_DATA: "true", AI_RERANK_ENABLED: "true", AI_DAILY_REQUEST_LIMIT: "1000" };
delete env.NODE_ENV;
for (const key of ["DATABASE_ADMIN_URL", "DATABASE_URL", "AUTH_DATABASE_URL"]) { const url = new URL(env[key]); url.pathname = "/connectedmind_test"; env[key] = url.toString(); }
const admin = new Pool({ connectionString: env.DATABASE_ADMIN_URL, max: 1 });
const report = { suiteVersion:4, startedAt: new Date().toISOString(), models, fixture, conversations, quality,continuity, syntheticOnly: true, providerCollection: "allow", maximumInferenceRequests: maximumCalls, status: "running" };
const directory = new URL(continuity?"../artifacts/ai-continuity-tests/":quality ? "../artifacts/ai-quality-tests/" : "../artifacts/ai-integration-tests/", import.meta.url);
const path = new URL(report.startedAt.replaceAll(":", "-") + ".json", directory);
let server, userId;
const cookies = new Map();
async function request(route, payload,method) {
  const response = await fetch(origin + route, { method:method??(payload === undefined ? "GET" : "POST"), redirect: "manual", signal: AbortSignal.timeout(55000),
    headers: { ...(payload === undefined ? {} : { Origin: origin, "Content-Type": "application/json" }), ...(cookies.size ? { Cookie: [...cookies].map(([key, value]) => key + "=" + value).join("; ") } : {}) }, body: payload === undefined ? undefined : JSON.stringify(payload) });
  for (const cookie of response.headers.getSetCookie()) { const part = cookie.split(";")[0], index = part.indexOf("="); if (index > 0) cookies.set(part.slice(0, index), part.slice(index + 1)); }
  const text = await response.text(); let value; try { value = JSON.parse(text); } catch { value = null; }
  return { status: response.status, value, text };
}
try {
  assert.equal((await admin.query("SELECT current_database() AS name")).rows[0].name, "connectedmind_test");
  const keyResponse = await fetch("https://openrouter.ai/api/v1/key", { headers: { Authorization: "Bearer " + env.OPENROUTER_API_KEY.trim() }, redirect: "error", signal: AbortSignal.timeout(15000) });
  assert(keyResponse.ok, "OpenRouter did not accept the saved key.");
  const keyData = await keyResponse.json(), quota = keyData.data?.free_model_daily_requests;
  report.remainingFreeRequests = typeof quota?.remaining === "number" ? quota.remaining : null;
  assert(report.remainingFreeRequests === null || report.remainingFreeRequests >= maximumCalls, "The remaining free allowance is too small for this bounded check.");
  // Refuse to interfere with an existing local preview.
  const probe = createServer();
  await new Promise((resolve, reject) => { probe.once("error", reject); probe.listen(3001, "127.0.0.1", resolve); });
  await new Promise(resolve => probe.close(resolve));
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1", "--port", "3001"], { env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  // Auth development logs can contain email tokens. Never forward child output.
  server.stdout.resume(); server.stderr.resume();
  let ready = false;
  for (let i = 0; i < 90; i++) { if (server.exitCode !== null) throw new Error("The isolated preview stopped during startup."); try { ready = (await fetch(origin + "/sign-in")).status === 200; if (ready) break; } catch {} await delay(500); }
  assert(ready, "The isolated preview did not start.");
  const email = "retrieval-" + randomBytes(6).toString("hex") + "@example.test", password = randomBytes(24).toString("base64url");
  assert.equal((await request("/api/auth/sign-up/email", { name: fixture.name, email, password })).status, 200, "Fictional fixture signup failed.");
  // Test-only fixture setup, confined to the isolated database.
  const account = await admin.query('UPDATE identity."user" SET "emailVerified"=true WHERE email=$1 RETURNING id', [email]);
  assert.equal(account.rowCount, 1); userId = account.rows[0].id;
  assert.equal((await request("/api/auth/sign-in/email", { email, password })).status, 200, "Fixture sign-in failed.");
  for (const text of fixture.memories) assert.equal((await request("/api/workspace/actions", { type: "memory.add", text, category: "Projects" })).status, 200);
  const workspace = await request("/api/workspace");
  assert.equal(workspace.value?.ai?.syntheticData, true, "The local synthetic-development guard was not active.");
  const home = await request("/");
  assert(home.status === 200 && home.text.includes("Synthetic development.") && !home.text.includes(env.OPENROUTER_API_KEY), "The synthetic banner or server-key boundary failed.");
  if(continuity) {await liveContinuity({request,admin,userId,report});} else {
  const preparationStart=Date.now(),preparation=await request("/api/assistant/index-memories",{requestId:randomUUID()});
  report.preparation={elapsedMs:Date.now()-preparationStart,httpStatus:preparation.status,indexed:preparation.value?.indexed,state:preparation.value?.state};
  assert.equal(preparation.status,200,"Background preparation did not complete.");
  assert.equal(preparation.value?.state,"ready","The fixed memories were not prepared.");
  report.preparationCalls=1;
  if(quality) {
    report.cases=[]; let stop=false; const permittedTexts=new Set(fixture.memories);
    for(const scenario of cases) {
      if(scenario.update && !stop) {
        const added=await request("/api/workspace/actions",{type:"memory.add",text:scenario.update.before,category:"Projects"});
        assert.equal(added.status,200);
        const memory=added.value?.workspace?.state.memories.find(m=>m.versions.at(-1).text===scenario.update.before);
        assert(memory,"Updated-year fixture was not created.");
        assert.equal((await request("/api/workspace/actions",{type:"memory.update",id:memory.id,expectedVersion:1,text:scenario.update.after})).status,200);
        permittedTexts.add(scenario.update.after);
        assert.equal((await request("/api/assistant/index-memories",{requestId:randomUUID()})).value?.state,"ready");
      }
      for(const rerank of [false,true]) {
        const result={id:scenario.id,rerank,question:scenario.question,expected:scenario.expected,status:"running"}; report.cases.push(result);
        if(stop) {result.status="unavailable";result.reason="An earlier provider or app failure stopped further calls.";continue;}
        const usage=(await admin.query("SELECT coalesce(sum(provider_calls),0)::int AS calls FROM app.ai_requests WHERE owner_id=$1",[userId])).rows[0].calls;
        assert(usage+(scenario.intro?(rerank?6:4):(rerank?3:2))<=maximumCalls,"The bounded quality call allowance would be exceeded.");
        const conversationId=randomUUID(); assert.equal((await request("/api/conversations",{conversationId})).status,200);
        let afterTurnId=null;
        if(scenario.intro) {
          afterTurnId=randomUUID();
          const intro=await request("/api/conversations/"+conversationId+"/turns",{turnId:afterTurnId,attemptId:randomUUID(),question:scenario.intro,scope:"all",afterTurnId:null,rerank});
          if(intro.status!==200) {Object.assign(result,evaluationFailure(intro.status,intro.value),{httpStatus:intro.status,failedAt:"intro"});stop=result.status!=="quality_failed";console.log(result.status.toUpperCase()+" "+scenario.id+" intro rerank="+rerank);continue;}
        }
        const attemptId=randomUUID(),start=Date.now();
        const response=await request("/api/conversations/"+conversationId+"/turns",{turnId:randomUUID(),attemptId,question:scenario.question,scope:"all",afterTurnId,rerank});
        result.elapsedMs=Date.now()-start;result.httpStatus=response.status;
        if(response.status!==200) {Object.assign(result,evaluationFailure(response.status,response.value));stop=result.status!=="quality_failed";console.log(result.status.toUpperCase()+" "+scenario.id+" rerank="+rerank+" HTTP "+response.status);continue;}
        const reply=response.value?.turns?.at(-1)?.reply;
        result.answer=reply?.text; result.timings=reply?.timings; result.retrieval=reply?.retrieval;result.citationCount=reply?.facts?.length??0;
        result.history=reply?.history;
        result.citations=reply.facts.map(({text,version,category})=>({text,version,category}));
        result.checks={...scenario.check(reply),...presentationChecks(reply),boundedCitations:reply.facts?.every(f=>permittedTexts.has(f.text))===true,rerankMatched:reply.retrieval?.reranked===rerank};
        result.status=Object.values(result.checks).every(Boolean)?"passed":"quality_failed";
        console.log(result.status.toUpperCase()+" "+scenario.id+" rerank="+rerank+" in "+result.elapsedMs+" ms");
      }
    }
    report.totalProviderCalls=(await admin.query("SELECT coalesce(sum(provider_calls),0)::int AS calls FROM app.ai_requests WHERE owner_id=$1",[userId])).rows[0].calls;
    assert(report.totalProviderCalls<=maximumCalls,"The quality run exceeded its planned bound.");
    report.summary={passed:report.cases.filter(item=>item.status==="passed").length,qualityFailed:report.cases.filter(item=>item.status==="quality_failed").length,unavailable:report.cases.filter(item=>item.status==="unavailable").length,appFailed:report.cases.filter(item=>item.status==="app_failed").length};
    report.comparisons=cases.map(({id})=>{
      const off=report.cases.find(item=>item.id===id&&!item.rerank),on=report.cases.find(item=>item.id===id&&item.rerank);
      return {id,offStatus:off.status,onStatus:on.status,...(off.elapsedMs!==undefined&&on.elapsedMs!==undefined?{offMs:off.elapsedMs,onMs:on.elapsedMs,addedMs:on.elapsedMs-off.elapsedMs}:{})};
    });
    report.status=report.summary.unavailable||report.summary.appFailed?"incomplete":report.summary.qualityFailed?"quality_failed":"passed";
    if(report.status!=="passed")process.exitCode=1;
  } else {
  const requestId = randomUUID(), start = Date.now();
  console.log("Running fictional app " + (conversations ? "conversation and follow-up" : "answer") + "; at most " + maximumCalls + " provider calls.");
  const conversationId = randomUUID(), firstTurnId = randomUUID();
  if (conversations) assert.equal((await request("/api/conversations", { conversationId })).status, 200);
  const initial = await request(conversations ? "/api/conversations/" + conversationId + "/turns" : "/api/assistant/query", conversations ? { turnId: firstTurnId, attemptId: requestId, question: fixture.question, scope: "all", afterTurnId: null } : { question: fixture.question, scope: "all", requestId });
  const reply = conversations ? { ...initial, value: initial.value?.turns?.at(-1)?.reply } : initial;
  report.elapsedMs = Date.now() - start; report.httpStatus = reply.status;
  assert.equal(reply.status, 200, "The live app answer did not complete.");
  report.retrieval = reply.value?.retrieval;
  assert.equal(report.retrieval?.mode, "hybrid"); assert.equal(report.retrieval?.reranked, true);
  assert.equal(report.retrieval?.indexed, 2); assert.equal(report.retrieval?.notices?.length, 0);
  assert(reply.value?.facts?.some(f => /gardening planner/.test(f.text)), "The answer did not cite the relevant fictional memory.");
  report.answer = reply.value.text; report.citationCount = reply.value.facts.length;
  const cache = await admin.query("SELECT count(*)::int AS count FROM app.memory_embeddings WHERE viewer_id=$1", [userId]);
  report.cachedVectors = cache.rows[0].count; assert.equal(report.cachedVectors, 2);
  const calls = await admin.query("SELECT provider_calls,state FROM app.ai_requests WHERE id=$1 AND owner_id=$2", [requestId, userId]);
  report.providerCalls = calls.rows[0]?.provider_calls;
  assert.equal(report.providerCalls, 3); assert.equal(calls.rows[0]?.state, "completed");
  report.timings=reply.value?.timings;
  if (conversations) {
    const secondId = randomUUID(), attemptId = randomUUID(), follow = { turnId: secondId, attemptId, question: "What name did I give the prototype?", scope: "all", afterTurnId: firstTurnId };
    const followStart = Date.now(), followup = await request("/api/conversations/" + conversationId + "/turns", follow);
    assert.equal(followup.status, 200, "The live follow-up did not complete.");
    const turn = followup.value?.turns?.at(-1); report.followup = { text: turn?.reply?.text, elapsedMs: Date.now() - followStart, history: turn?.reply?.history };
    assert.equal(turn?.reply?.history?.turnsUsed, 1, "The prior turn was not assembled into context.");
    assert(/Cedar\s+Lantern/i.test(turn?.reply?.text ?? ""), "The model did not recall the conversation-only prototype name.");
    const restored = await request("/api/conversations/" + conversationId);
    assert.equal(restored.value?.turns?.length, 2, "The saved conversation did not reopen.");
    assert.equal((await request("/api/conversations/" + conversationId + "/turns", follow)).value?.replayed, true, "The repeated send did not replay the saved result.");
    const usage = await admin.query("SELECT sum(provider_calls)::int AS calls FROM app.ai_requests WHERE owner_id=$1", [userId]);
    report.totalProviderCalls = usage.rows[0].calls; assert.equal(report.totalProviderCalls, 7);
    report.savedTurns = restored.value.turns.length;
  }
  if(!conversations) {
    report.totalProviderCalls=(await admin.query("SELECT sum(provider_calls)::int AS calls FROM app.ai_requests WHERE owner_id=$1",[userId])).rows[0].calls;
    assert.equal(report.totalProviderCalls,maximumCalls,"The smoke check's total call accounting changed.");
  }
  report.status = "passed";
  console.log("PASS live app: hybrid retrieval, cached vectors, reranking, cited answer, synthetic banner, and call accounting" + (conversations ? "; saved conversation, follow-up recall, and no-call replay." : "."));
  }
  }
} catch (error) {
  report.status = "failed";
  // Do not persist raw network/database errors or response bodies.
  report.error = error?.code === "ERR_ASSERTION" ? error.message : "The isolated live check could not complete.";
  console.log("FAIL " + report.error); process.exitCode = 1;
} finally {
  try {
    if (userId) { await admin.query('DELETE FROM identity."user" WHERE id=$1', [userId]); report.fixtureDeleted = true; }
  } catch { report.fixtureDeleted = false; report.status = "failed"; process.exitCode = 1; }
  finally { if (server) { server.kill(); await new Promise(resolve => { if (server.exitCode !== null) resolve(); else { server.once("exit", resolve); setTimeout(resolve, 3000); } }); } }
  await admin.end();
  report.finishedAt = new Date().toISOString(); await mkdir(directory, { recursive: true });
  await writeFile(path, JSON.stringify(report, null, 2).replaceAll(env.OPENROUTER_API_KEY.trim(), "[REDACTED]") + "\n", { flag: "wx" });
  console.log("Saved sanitized report: " + fileURLToPath(path));
}
