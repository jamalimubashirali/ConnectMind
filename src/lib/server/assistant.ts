import "server-only";
import { createHash } from "node:crypto";
import { extractSuggestions, generateAnswer, ProviderError } from "../ai/openrouter.ts";
import { accessibleFacts } from "../preview-model.ts";
import type { ContextFact } from "../preview-model.ts";
import type { Workspace } from "../workspace-types.ts";
import type { HistoryMessage, SavedReply, SourceDependency } from "../conversation-types.ts";
import { retrievalQuestion, uniqueDependencies } from "../ai/history.ts";
import type { SessionUser } from "./auth.ts";
import { userTransaction } from "./db.ts";
import { HttpError } from "./http.ts";
import { workspace } from "./workspace.ts";
import { factSignature, retrieveMemories, sourceDependency } from "./retrieval.ts";

import { stillSignedIn, claim, finish, reserveProviderCall } from "./ai-requests.ts";
import { AnswerClock } from "../ai/metrics.ts";
import type { ContinuityControls } from "./continuity.ts";
export { assertAiClaim } from "./ai-requests.ts";

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
type AnswerHooks = {
  claimed?: boolean;
  rerank?: boolean;
  expectedContextRevision?: number;
  stage?: (stage: "preparing" | "searching" | "ranking" | "answering" | "saving") => Promise<void>;
  history?: (w: Workspace, controls:ContinuityControls) => Promise<{ messages: HistoryMessage[]; facts: ContextFact[]; omitted: boolean; summary?:string; summaryInfo?:Partial<NonNullable<SavedReply["history"]>> }>;
  active?: () => Promise<void>;
  persist?: (reply: SavedReply, sources: SourceDependency[]) => Promise<void>;
};
export async function answerQuestion(request: Request, user: SessionUser, question: string, scope: string, id: string, hooks: AnswerHooks = {}) {
  if (!hooks.claimed) await claim(user, id, "answer", null);
  let success = false;
  const clock = new AnswerClock();
  const deadline = AbortSignal.timeout(45000);
  try {
    await hooks.stage?.("preparing");
    const before = await clock.measure("prepare", () => workspace(user));
    if(hooks.expectedContextRevision!==undefined && hooks.expectedContextRevision!==before.preferences.contextRevision)throw new HttpError(409,"Context settings changed. Retry with your current settings.");
    let history: {messages:HistoryMessage[];facts:ContextFact[];omitted:boolean;summary?:string;summaryInfo?:Partial<NonNullable<SavedReply["history"]>>}={messages:[],facts:[],omitted:false};
    const pool = (before.preferences.useMemory?accessibleFacts(before.state, user.id, Date.now(), before.people):[]).filter(f => scope === "all" || f.ownerId === scope || f.ownerId === user.id);
    const disclosed = new Map<string, ContextFact>();
    const fetcher: typeof fetch = (url, options) => fetch(url, { ...options, signal: options?.signal ? AbortSignal.any([options.signal, deadline]) : deadline });
    const validate = async (next: ContextFact[] = []) => {
      await stillSignedIn(request, user);
      await hooks.active?.();
      const after = await workspace(user);
      if(after.preferences.contextRevision!==before.preferences.contextRevision)throw new HttpError(409,"Context settings changed while generating this answer. The answer was discarded.");
      const allowed = new Set(accessibleFacts(after.state, user.id, Date.now(), after.people).map(f => factSignature(after, f)));
      // Include every fact exposed to embeddings/reranking, even if it is absent
      // from the final prompt or uncited. Withdrawal discards the entire workflow.
      if ([...disclosed.values(), ...next, ...history.facts].some(f => !allowed.has(factSignature(before, f)))) throw new HttpError(409, "Your available context changed while the answer was being generated. The answer was discarded; ask again with the current context.");
      if (deadline.aborted) throw new ProviderError("The AI request timed out. Please try again later.", 504);
    };
    const dispatch = async (facts: ContextFact[]) => {
      facts = [...new Map([...facts, ...history.facts].map(fact => [factSignature(before, fact), fact])).values()];
      await validate(facts);
      await reserveProviderCall(user, id);
      clock.providerCalls++;
      const fresh = facts.filter(f => !disclosed.has(factSignature(before, f)));
      await userTransaction(user, async db => {
        for (const owner of new Set(fresh.filter(f => f.shared).map(f => f.ownerId))) await db.query("INSERT INTO app.audit_events(owner_id,actor_id,recipient_id,event_type,title,detail) VALUES($1,$2,$2,'access',$3,$4)", [owner, user.id, user.name + " used shared context with AI", fresh.filter(f => f.ownerId === owner).length + " approved memories were included in an OpenRouter retrieval or answer request. The question was not recorded."]);
      });
      for (const fact of facts) disclosed.set(factSignature(before, fact), fact);
    };
    if(hooks.history)history=await clock.measure("prepare",()=>hooks.history!(before,{dispatch,validate,fetcher,clock}));
    await hooks.stage?.("searching");
    const retrieved = await clock.measure("retrieval", () => retrieveMemories(user, before, pool, retrievalQuestion(question, history.messages), { before: dispatch, validate, fetcher, clock, rerank: hooks.rerank, stage: hooks.stage }));
    await hooks.stage?.("answering");
    const reply = await clock.measure("chat", () => generateAnswer(question, retrieved.facts, Object.fromEntries(Object.values(before.people).map(p => [p.id, p.name])), process.env, fetcher, () => dispatch(retrieved.facts), history.messages,history.summary));
    await validate();
    await hooks.stage?.("saving");
    const result = { ...reply, retrieval: retrieved.retrieval, history: { turnsUsed: history.messages.length / 2, omitted: history.omitted,...history.summaryInfo }, timings: clock.snapshot() };
    await hooks.persist?.(result, uniqueDependencies([...disclosed.values()].map(fact => sourceDependency(before, fact))));
    success = true;
    return result;
  } catch (error) { if (error instanceof ProviderError) throw new HttpError(error.status, error.message); throw error; }
  finally { await finish(user, id, success); }
}
export async function extractionMessage(user: SessionUser, messageId: string) {
  const row = await userTransaction(user, db => db.query("SELECT question FROM app.conversation_turns WHERE id=$1", [messageId]), true);
  if (!row.rowCount) throw new HttpError(404, "This saved message is unavailable.");
  return row.rows[0].question as string;
}
export async function suggestMemories(request: Request, user: SessionUser, message: string, id: string, sourceTurnId?: string) {
  try { await claim(user, id, "extract", hash(message)); }
  catch (error) {
    if (sourceTurnId && error instanceof HttpError && error.status === 409) {
      const completed = await userTransaction(user, db => db.query("SELECT 1 FROM app.ai_requests WHERE kind='extract' AND input_hash=$1 AND state='completed'", [hash(message)]), true);
      if (completed.rowCount) {
        await userTransaction(user, db => db.query("UPDATE app.conversation_turns SET extraction_state='completed' WHERE id=$1", [sourceTurnId]));
        return { count: 0, workspace: await workspace(user) };
      }
    }
    throw error;
  }
  let success = false;
  try {
    await stillSignedIn(request, user);
    if (sourceTurnId) {
      await extractionMessage(user, sourceTurnId);
      await userTransaction(user, db => db.query("UPDATE app.conversation_turns SET extraction_state='processing' WHERE id=$1", [sourceTurnId]));
    }
    // No received context, assistant output, or conversation history goes into extraction.
    const suggestions = await extractSuggestions(message, process.env, fetch, async () => { await stillSignedIn(request, user); if (sourceTurnId) await extractionMessage(user, sourceTurnId); await reserveProviderCall(user, id); });
    await stillSignedIn(request, user);
    const count = await userTransaction(user, async db => {
      if (sourceTurnId && !(await db.query("SELECT id FROM app.conversation_turns WHERE id=$1 FOR KEY SHARE", [sourceTurnId])).rowCount) throw new HttpError(404, "This saved message is unavailable. Nothing was saved.");
      let added = 0;
      for (const suggestion of suggestions) {
        const duplicate = await db.query("SELECT 1 FROM app.memories m JOIN app.memory_versions v ON v.memory_id=m.id AND v.version=m.current_version WHERE m.status<>'archived' AND lower(btrim(v.body))=lower(btrim($1))", [suggestion.text]);
        if (duplicate.rowCount) continue;
        const parent = await db.query("INSERT INTO app.memories(owner_id,category,status,source_label,suggestion_evidence,suggestion_fingerprint,source_turn_id) VALUES($1,$2,'suggested','AI suggestion from your message',$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id", [user.id, suggestion.category, suggestion.evidence, hash(suggestion.text.toLowerCase()), sourceTurnId ?? null]);
        if (!parent.rowCount) continue;
        await db.query("INSERT INTO app.memory_versions(memory_id,version,owner_id,body) VALUES($1,1,$2,$3)", [parent.rows[0].id, user.id, suggestion.text]);
        added++;
      }
      if (added) await db.query("INSERT INTO app.audit_events(owner_id,actor_id,event_type,title,detail) VALUES($1,$1,'memory','AI memory suggestions are ready for review',$2)", [user.id, added + " private suggestions. Review and confirm each before it can be used or shared."]);
      await db.query("SELECT app.finish_ai_request($1,true)", [id]);
      if (sourceTurnId) await db.query("UPDATE app.conversation_turns SET extraction_state='completed' WHERE id=$1", [sourceTurnId]);
      return added;
    });
    success = true;
    return { count, workspace: await workspace(user) };
  } catch (error) { if (error instanceof ProviderError) throw new HttpError(error.status, error.message); throw error; }
  finally { if (!success) { await finish(user, id, false); if (sourceTurnId) await userTransaction(user, db => db.query("UPDATE app.conversation_turns SET extraction_state='failed' WHERE id=$1 AND extraction_state='processing'", [sourceTurnId])); } }
}
