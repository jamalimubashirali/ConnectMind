import { createHash } from "node:crypto";
import { conversationHistory, dependenciesAllowed, HISTORY_DEPENDENCIES, uniqueDependencies } from "./history.ts";
import type { HistoryTurn, SourceDependency } from "../conversation-types.ts";
export const SUMMARY_INPUT_CHARACTERS=18000;
export const SUMMARY_BATCH_PAIRS=16;
export type ContinuityTurn=HistoryTurn & {id:string;sequence:number;attemptId:string};
export type SummaryNote={turn:number;role:"user"|"assistant";evidence:string};
export type StoredSummary={fromSequence:number;throughSequence:number;text:string;dependencies:SourceDependency[];sourceHash:string;scope:string};
export const stripOldCitations=(text:string)=>text.replace(/\[S[0-9]+\]/g,"").trim();
export const summarySourceHash=(turns:ContinuityTurn[])=>createHash("sha256").update(JSON.stringify(turns.map(t=>[t.id,t.attemptId,t.sequence,t.scope,t.question,t.answer,t.dependencies]))).digest("hex");
export function parseSummary(text:string):SummaryNote[]|null {
  try {
    const value=JSON.parse(text);
    if(!Array.isArray(value)||!value.length||value.length>8||text.length>4000)return null;
    if(value.some(n=>!n||Object.keys(n).sort().join(",")!=="evidence,role,turn"||!Number.isInteger(n.turn)||n.turn<1||n.turn>500||!["user","assistant"].includes(n.role)||typeof n.evidence!=="string"||!n.evidence.trim()||n.evidence.length>240))return null;
    return value;
  }catch{return null;}
}
export function continuityPlan(turns:ContinuityTurn[],scope:string,allowed:Set<string>,summaries:StoredSummary[]) {
  let suffix:ContinuityTurn[]=[];
  for(const turn of turns) {
    if(turn.state!=="completed"||!turn.answer||turn.scope!==scope||!dependenciesAllowed(turn.dependencies,allowed)||turn.dependencies.length>HISTORY_DEPENDENCIES) {suffix=[];continue;}
    suffix.push(turn);
  }
  const recent=conversationHistory(suffix,scope,allowed),count=recent.messages.length/2;
  const older=count?suffix.slice(0,-count):[];
  const cached=summaries.find(s=>s.scope===scope&&s.fromSequence===older[0]?.sequence&&s.throughSequence<=(older.at(-1)?.sequence??0)&&dependenciesAllowed(s.dependencies,allowed)&&parseSummary(s.text)&&
    uniqueDependencies([...recent.dependencies,...s.dependencies]).length<=HISTORY_DEPENDENCIES&&summarySourceHash(older.filter(t=>t.sequence<=s.throughSequence))===s.sourceHash&&
    parseSummary(s.text)!.every(note=>{const source=older.find(t=>t.sequence===note.turn&&t.sequence<=s.throughSequence);return !!source&&(note.role==="user"?source.question:stripOldCitations(source.answer!)).includes(note.evidence);}));
  const batch:ContinuityTurn[]=[];let chars=cached?.text.length??0;
  for(const turn of older.filter(t=>t.sequence>(cached?.throughSequence??0))) {
    const size=turn.question.length+turn.answer!.length;
    const deps=uniqueDependencies([...recent.dependencies,...(cached?.dependencies??[]),...batch.flatMap(t=>t.dependencies),...turn.dependencies]);
    if(batch.length>=SUMMARY_BATCH_PAIRS||chars+size>SUMMARY_INPUT_CHARACTERS||deps.length>HISTORY_DEPENDENCIES)break;
    batch.push(turn);chars+=size;
  }
  const input=batch.map(t=>({turn:t.sequence,user:t.question,assistant:stripOldCitations(t.answer!)}));
  return {recent,older,cached,batch,input,fromSequence:cached?.fromSequence??batch[0]?.sequence,
    throughSequence:batch.at(-1)?.sequence??cached?.throughSequence,
    dependencies:uniqueDependencies([...(cached?.dependencies??[]),...batch.flatMap(t=>t.dependencies)]),
    sourceHash:summarySourceHash(older.filter(t=>t.sequence<=(batch.at(-1)?.sequence??cached?.throughSequence??0)))};
}
