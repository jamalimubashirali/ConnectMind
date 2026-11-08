import test from "node:test";
import assert from "node:assert/strict";
import {continuityPlan,parseSummary,summarySourceHash,SUMMARY_BATCH_PAIRS,SUMMARY_INPUT_CHARACTERS} from "../src/lib/ai/continuity.ts";
import type {ContinuityTurn,StoredSummary} from "../src/lib/ai/continuity.ts";
import {dependencyKey} from "../src/lib/ai/history.ts";
import {generateAnswer,summarizeConversation,ProviderError} from "../src/lib/ai/openrouter.ts";
import type {SourceDependency} from "../src/lib/conversation-types.ts";
const env={OPENROUTER_API_KEY:"unit-only",OPENROUTER_MODEL:"test/model"};
const source:SourceDependency={memoryId:"00000000-0000-4000-8000-000000000001",ownerId:"owner",version:1,contentHash:"a".repeat(64),grantId:"00000000-0000-4000-8000-000000000002",expiresAt:"2026-12-01T00:00:00.000Z"};
const turns=(count:number):ContinuityTurn[]=>Array.from({length:count},(_,i)=>({id:"turn-"+(i+1),sequence:i+1,attemptId:"attempt-"+(i+1),question:i===0?"My fictional prototype is called Cedar Lantern.":"A fictional planning question "+(i+1),answer:"A discussion reply [S1].",scope:"all",state:"completed",dependencies:[]}));
const stored=(items:ContinuityTurn[],end:number,deps:SourceDependency[]=[]):StoredSummary=>({fromSequence:items[0].sequence,throughSequence:end,text:JSON.stringify([{turn:items[0].sequence,role:"user",evidence:items[0].question}]),dependencies:deps,sourceHash:summarySourceHash(items.filter(t=>t.sequence<=end)),scope:"all"});
const response=(value:unknown)=>Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify(value)}}]});
test("long histories combine bounded recent pairs with incremental prefix summaries",()=>{
  const items=turns(120),cache=stored(items,80),plan=continuityPlan(items,"all",new Set(),[cache]);
  assert.equal(plan.recent.messages.length,12);assert.equal(plan.cached,cache);
  assert.equal(plan.batch[0].sequence,81);assert.equal(plan.batch.length,SUMMARY_BATCH_PAIRS);
  assert(plan.input.reduce((n,t)=>n+t.user.length+t.assistant.length,cache.text.length)<=SUMMARY_INPUT_CHARACTERS);
  assert.equal(plan.fromSequence,1);assert.equal(plan.throughSequence,96);
  assert(!JSON.stringify(plan.input).includes("turn-81")&&!JSON.stringify(plan.input).includes("[S1]"));
});
test("withdrawn and uncited ancestors exclude summaries and only an independent later suffix can recover",()=>{
  const items=turns(35);for(const row of items.slice(0,10))row.dependencies=[source];
  const cache=stored(items,25,[source]),plan=continuityPlan(items,"all",new Set(),[cache]);
  assert.equal(plan.cached,undefined);assert.equal(plan.batch[0].sequence,11);
  assert(!JSON.stringify(plan.input).includes("Cedar Lantern"));
  assert.equal(continuityPlan(items,"all",new Set([dependencyKey({...source,version:2})]),[cache]).cached,undefined);
});
test("summary caches bind exact source attempts, quote evidence, and scope",()=>{
  const items=turns(30),cache=stored(items,20);
  assert.equal(continuityPlan(items,"all",new Set(),[cache]).cached,cache);
  const edited=items.map(t=>t.sequence===1?{...t,attemptId:"replacement"}:t);
  assert.equal(continuityPlan(edited,"all",new Set(),[cache]).cached,undefined);
  const invented={...cache,text:JSON.stringify([{turn:1,role:"user",evidence:"A detail never supplied."}])};
  assert.equal(continuityPlan(items,"all",new Set(),[invented]).cached,undefined);
  assert.equal(continuityPlan(items,"different",new Set(),[cache]).recent.messages.length,0);
});
test("summary batches obey character and total dependency budgets",()=>{
  const items=turns(20).map(t=>({...t,question:"q".repeat(2000),answer:"a".repeat(6000)}));
  const plan=continuityPlan(items,"all",new Set(),[]);assert(plan.batch.length<=2&&plan.recent.messages.length<=2);
  const tooMany=Array.from({length:513},(_,i)=>({...source,memoryId:String(i)}));
  const blocked=turns(1);blocked[0].dependencies=tooMany;
  assert.equal(continuityPlan(blocked,"all",new Set(tooMany.map(dependencyKey)),[]).batch.length,0);
  assert.equal(parseSummary(JSON.stringify([{turn:1,role:"system",evidence:"Fictional"}])),null);
});
test("summary model selects verified literal quotes from bounded inputs or previous notes",async()=>{
  const previous=[{turn:1,role:"user" as const,evidence:"My fictional prototype is Cedar Lantern."}],input=[{turn:2,user:"I will build a small planting calendar.",assistant:"Start with one screen."}];
  let sent:any;
  const result=await summarizeConversation(previous,input,env,(async(_url,options)=>{sent=JSON.parse(options!.body as string);return response({notes:[previous[0],{turn:2,role:"user",evidence:"small planting calendar"}]});}) as typeof fetch);
  assert.equal(sent.response_format.json_schema.name,"conversation_summary");
  assert.deepEqual(JSON.parse(sent.messages.at(-1).content),{previousNotes:previous,turns:input});
  assert.equal(parseSummary(result.text)?.length,2);assert.equal(sent.provider.data_collection,"deny");
});
test("invented or misattributed summary quotes and malformed structured responses are rejected",async()=>{
  const input=[{turn:1,user:"A fictional garden plan.",assistant:"Choose one screen."}];
  for(const notes of [[],[{turn:1,role:"user",evidence:"Invented quote"}],[{turn:1,role:"assistant",evidence:"A fictional garden"}],[{turn:99,role:"user",evidence:"A fictional garden"}]])await assert.rejects(summarizeConversation([],input,env,(async()=>response({notes})) as typeof fetch),ProviderError);
});
test("answer requests distinguish exact earlier quotes from recent turns and canonical memory",async()=>{
  const summary=JSON.stringify([{turn:1,role:"user",evidence:"My fictional prototype is Cedar Lantern."}]);let calls=0;
  const fetcher=(async(_url,options)=>{calls++;const payload=JSON.parse(options!.body as string),input=JSON.parse(payload.messages.at(-1).content);assert.deepEqual(input.conversationSummary,parseSummary(summary));assert.deepEqual(input.context,[]);return response({answer:"You called it Cedar Lantern.",citations:[]});}) as typeof fetch;
  await generateAnswer("What name did I choose?",[],{},env,fetcher,undefined,[],summary);
  await assert.rejects(generateAnswer("Question",[],{},env,fetcher,undefined,[],"invalid"),ProviderError);assert.equal(calls,1);
});
