import "server-only";
import type { PoolClient } from "pg";
import { z } from "zod";
import { aiSettings, dailyLimit } from "../ai/openrouter.ts";
import { dependenciesAllowed, dependencyKey } from "../ai/history.ts";
import { accessibleFacts } from "../preview-model.ts";
import type { ConversationList, ConversationPage, ConversationSummary, ConversationTurn, SavedReply, SendTurn, SourceDependency } from "../conversation-types.ts";
import { answerQuestion, assertAiClaim } from "./assistant.ts";
import { sourceDependency } from "./retrieval.ts";
import { verifiedSession } from "./auth.ts";
import type { SessionUser } from "./auth.ts";
import { userTransaction } from "./db.ts";
import { HttpError } from "./http.ts";
import { queryContext, workspace } from "./workspace.ts";
import {preparedContinuity} from "./continuity.ts";
import {accountControls} from "./preferences.ts";

const uuid = z.uuid();
export function conversationId(value: string) { if (!uuid.safeParse(value).success) throw new HttpError(404, "This conversation or message is unavailable."); return value; }
export const createConversationSchema = z.strictObject({ conversationId: uuid });
export const renameConversationSchema = z.strictObject({ title: z.string().trim().min(1).max(120) });
export const sendTurnSchema = z.strictObject({ turnId: uuid, attemptId: uuid, question: z.string().trim().min(1).max(2000), scope: z.union([uuid, z.literal("all")]), afterTurnId: uuid.nullable(), rerank: z.boolean().default(true) });
export const retryTurnSchema = z.strictObject({ attemptId: uuid });
const summarySql = `SELECT c.*,to_char(c.updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_time,c.next_sequence-1 AS turn_count,
  (SELECT t.id FROM app.conversation_turns t WHERE t.conversation_id=c.id ORDER BY t.sequence DESC LIMIT 1) AS last_turn_id,
  EXISTS(SELECT 1 FROM app.conversation_turns t WHERE t.conversation_id=c.id AND t.state='processing') AS processing FROM app.conversations c`;
type TurnRow = {
  id: string; assistant_id: string; conversation_id: string; sequence: number; question: string; scope: string;
  state: ConversationTurn["state"]; current_attempt_id: string; created_at: Date; answer_text: string | null;
  reply_facts: SavedReply["facts"]; source_ids: string[]; mode: SavedReply["mode"]; model: string | null;
  retrieval: SavedReply["retrieval"]; history_info: SavedReply["history"]; dependencies: SourceDependency[];
  error_message: string | null; extraction_state: string;
  timings: SavedReply["timings"]; progress_stage: ConversationTurn["progressStage"]; rerank_enabled: boolean;
  memory_enabled:boolean;preferences_revision:number;
};
const iso = (value: Date | string) => new Date(value).toISOString();
function summary(row: any): ConversationSummary {
  return { id: row.id, title: row.title, createdAt: iso(row.created_at), updatedAt: iso(row.updated_at), turnCount: Number(row.turn_count), processing: row.processing, lastTurnId: row.last_turn_id, ...(row.match_preview ? { matchPreview: row.match_preview } : {}) };
}
function serializeTurn(row: TurnRow, allowed: Set<string>): ConversationTurn {
  return { id: row.id, assistantId: row.assistant_id, sequence: row.sequence, question: row.question, scope: row.scope, state: row.state, attemptId: row.current_attempt_id, createdAt: iso(row.created_at),
    reply: row.state === "completed" ? { text: row.answer_text!, facts: row.reply_facts, sourceIds: row.source_ids, mode: row.mode, ...(row.model ? { model: row.model } : {}), ...(row.retrieval ? { retrieval: row.retrieval } : {}), ...(row.history_info ? { history: row.history_info } : {}), ...(row.timings ? { timings: row.timings } : {}) } : null,
    error: row.error_message, extractionComplete: row.extraction_state === "completed", historyAllowed: dependenciesAllowed(row.dependencies, allowed), progressStage: row.progress_stage, rerankEnabled: row.rerank_enabled };
}
async function recoverInterrupted(db: PoolClient, conversation?: string) {
  const interrupted = await db.query(`UPDATE app.conversation_turns SET state='failed',finished_at=now(),error_status=504,
    error_message='This reply was interrupted. You can retry it.' WHERE state='processing' AND processing_started_at<now()-interval '2 minutes'` + (conversation ? " AND conversation_id=$1" : "") + " RETURNING current_attempt_id", conversation ? [conversation] : []);
  for (const row of interrupted.rows) await db.query("SELECT app.finish_ai_request($1,false)", [row.current_attempt_id]);
  await db.query(`UPDATE app.conversation_turns t SET extraction_state='failed' WHERE extraction_state='processing' AND NOT EXISTS(
    SELECT 1 FROM app.ai_requests r WHERE r.owner_id=t.owner_id AND r.kind='extract' AND r.state='processing' AND r.created_at>now()-interval '2 minutes')`);
}
async function requireConversation(db: PoolClient, id: string, lock = false) {
  const found = await db.query("SELECT * FROM app.conversations WHERE id=$1" + (lock ? " FOR UPDATE" : ""), [id]);
  if (!found.rowCount) throw new HttpError(404, "This conversation is unavailable.");
  return found.rows[0];
}
export async function listConversations(user: SessionUser, cursor: string | null, query = ""): Promise<ConversationList> {
  const search = query.normalize("NFKC").trim().toLowerCase();
  if (search.length > 120) throw new HttpError(400, "Search with at most 120 characters.");
  let before: [string, string] | null = null;
  if (cursor) {
    if (cursor.length > 1200) throw new HttpError(400, "The conversation page is invalid.");
    try { const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")); if (!Array.isArray(parsed) || ![2,3].includes(parsed.length) || (parsed[2] ?? "") !== search || !z.iso.datetime().safeParse(parsed[0]).success || !uuid.safeParse(parsed[1]).success) throw new Error(); before = [parsed[0], parsed[1]]; }
    catch { throw new HttpError(400, "The conversation page is invalid. Refresh the list."); }
  }
  return userTransaction(user, async db => {
    await recoverInterrupted(db);
    const values: string[] = before ? [...before] : [];
    const clauses = before ? ["(c.updated_at,c.id)<($1::timestamptz,$2::uuid)"] : [];
    let sql = summarySql;
    if (search) {
      values.push(search); const parameter = "$" + values.length;
      const combined = "t.question || E'\\n' || coalesce(t.answer_text,'')";
      const match = "strpos(lower(" + combined + ")," + parameter + ")>0";
      clauses.push("(strpos(lower(c.title)," + parameter + ")>0 OR EXISTS(SELECT 1 FROM app.conversation_turns t WHERE t.conversation_id=c.id AND " + match + "))");
      sql = sql.replace("SELECT c.*,", "SELECT c.*,(SELECT substring(" + combined + " FROM greatest(1,strpos(lower(" + combined + ")," + parameter + ")-40) FOR 160) FROM app.conversation_turns t WHERE t.conversation_id=c.id AND " + match + " ORDER BY t.sequence DESC LIMIT 1) AS match_preview,");
    }
    const rows = await db.query(sql + (clauses.length ? " WHERE " + clauses.join(" AND ") : "") + " ORDER BY c.updated_at DESC,c.id DESC LIMIT 31", values);
    const page = rows.rows.slice(0, 30).map(summary), last = page.at(-1);
    return { conversations: page, nextCursor: rows.rows.length > 30 && last ? Buffer.from(JSON.stringify([rows.rows[29].cursor_time, last.id, search])).toString("base64url") : null };
  });
}
export async function createConversation(user: SessionUser, id: string) {
  try {
    return await userTransaction(user, async db => {
      await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,726431006))", [user.id]);
      const existing = await db.query(summarySql + " WHERE c.id=$1", [id]);
      if (existing.rowCount) return summary(existing.rows[0]);
      const count = await db.query("SELECT count(*)::int AS count FROM app.conversations");
      if (count.rows[0].count >= 500) throw new HttpError(409, "You have reached 500 conversations. Delete an old conversation before starting another.");
      await db.query("INSERT INTO app.conversations(id,owner_id) VALUES($1,$2)", [id, user.id]);
      return summary((await db.query(summarySql + " WHERE c.id=$1", [id])).rows[0]);
    });
  } catch (error) { if ((error as { code?: string }).code === "23505") throw new HttpError(409, "This conversation identifier is unavailable. Start a new conversation."); throw error; }
}
export async function renameConversation(user: SessionUser, id: string, title: string) {
  await userTransaction(user, async db => { await requireConversation(db, id, true); await db.query("UPDATE app.conversations SET title=$2,updated_at=now() WHERE id=$1", [id, title]); });
}
export async function deleteConversation(user: SessionUser, id: string) {
  await userTransaction(user, async db => {
    await requireConversation(db, id, true);
    // A dispatched provider request may still be running. Keep its concurrency
    // reservation until the worker observes deletion and finishes or times out.
    await db.query("DELETE FROM app.conversations WHERE id=$1", [id]);
  });
}
export async function conversationPage(user: SessionUser, id: string, before: string | null): Promise<ConversationPage> {
  const sequence = before === null ? null : Number(before);
  if (sequence !== null && (!Number.isInteger(sequence) || sequence < 1 || sequence > 501)) throw new HttpError(400, "The message page is invalid.");
  const data = await userTransaction(user, async db => {
    await requireConversation(db, id); await recoverInterrupted(db, id);
    const conversation = summary((await db.query(summarySql + " WHERE c.id=$1", [id])).rows[0]);
    const turns = await db.query<TurnRow>("SELECT * FROM app.conversation_turns WHERE conversation_id=$1" + (sequence !== null ? " AND sequence<$2" : "") + " ORDER BY sequence DESC LIMIT 26", sequence !== null ? [id, sequence] : [id]);
    return { conversation, rows: turns.rows.slice(0, 25).reverse(), more: turns.rows.length > 25 };
  });
  const w = await workspace(user);
  const allowed = new Set((w.preferences.useMemory?accessibleFacts(w.state, user.id, Date.now(), w.people):[]).map(f => dependencyKey(sourceDependency(w, f))));
  return { conversation: data.conversation, turns: data.rows.map(row => serializeTurn(row, allowed)), beforeSequence: data.more ? data.rows[0].sequence : null };
}
export async function savedUserMessage(user: SessionUser, conversationId: string, messageId: string) {
  return userTransaction(user, async db => {
    const row = await db.query("SELECT t.id,t.question,t.conversation_id,c.title FROM app.conversation_turns t JOIN app.conversations c ON c.id=t.conversation_id WHERE t.id=$1 AND t.conversation_id=$2", [messageId, conversationId]);
    if (!row.rowCount) throw new HttpError(404, "This saved message is unavailable.");
    return { id: row.rows[0].id, text: row.rows[0].question as string, conversationId, title: row.rows[0].title as string };
  }, true);
}
async function beginTurn(user: SessionUser, conversationId: string, input: SendTurn | { turnId: string; attemptId: string }, retry: boolean) {
  return userTransaction(user, async db => {
    await db.query("SELECT pg_advisory_xact_lock(726431002)");
    const conversation = await requireConversation(db, conversationId, true); await recoverInterrupted(db, conversationId);
    const existing = await db.query<TurnRow>("SELECT * FROM app.conversation_turns WHERE id=$1 AND conversation_id=$2", [input.turnId, conversationId]);
    const attempted = await db.query("SELECT turn_id,conversation_id FROM app.conversation_attempts WHERE id=$1", [input.attemptId]);
    if (attempted.rowCount) {
      if (attempted.rows[0].turn_id !== input.turnId || attempted.rows[0].conversation_id !== conversationId || !existing.rowCount) throw new HttpError(409, "This attempt identifier has already been used.");
      if ("question" in input && (existing.rows[0].question !== input.question || existing.rows[0].scope !== input.scope || existing.rows[0].rerank_enabled !== (input.rerank ?? true))) throw new HttpError(409, "This message identifier belongs to different content.");
      return { run: false, row: existing.rows[0] };
    }
    const last = (await db.query<TurnRow>("SELECT * FROM app.conversation_turns WHERE conversation_id=$1 ORDER BY sequence DESC LIMIT 1", [conversationId])).rows[0];
    if (last?.state === "processing") throw new HttpError(409, "A reply is already being prepared in this conversation.");
    if (retry) {
      if (!existing.rowCount) throw new HttpError(404, "This message is unavailable.");
      if (existing.rows[0].state !== "failed" || last?.id !== input.turnId) throw new HttpError(409, "Only the latest failed reply can be retried. Refresh this conversation.");
    } else {
      if (existing.rowCount) throw new HttpError(409, "This message is already saved. Reopen it or retry its failed reply.");
      if (!("afterTurnId" in input) || input.afterTurnId !== (last?.id ?? null)) throw new HttpError(409, "This conversation changed in another window. Refresh it before sending.");
      if (conversation.next_sequence > 500) throw new HttpError(409, "This conversation has reached 500 turns. Start a new conversation to continue.");
    }
    if (aiSettings().enabled) assertAiClaim((await db.query("SELECT app.claim_ai_request($1,'answer',NULL,$2) AS result", [input.attemptId, dailyLimit()])).rows[0].result);
    const {preferences}=await accountControls(db);
    let row: TurnRow;
    if (retry) row = (await db.query<TurnRow>(`UPDATE app.conversation_turns SET state='processing',current_attempt_id=$2,processing_started_at=now(),finished_at=NULL,
      error_status=NULL,error_message=NULL,memory_enabled=$3,preferences_revision=$4 WHERE id=$1 RETURNING *`, [input.turnId, input.attemptId,preferences.useMemory,preferences.contextRevision])).rows[0];
    else {
      const send = input as SendTurn;
      row = (await db.query<TurnRow>(`INSERT INTO app.conversation_turns(id,conversation_id,owner_id,sequence,question,scope,current_attempt_id,rerank_enabled,memory_enabled,preferences_revision)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`, [input.turnId, conversationId, user.id, conversation.next_sequence, send.question, send.scope, input.attemptId, send.rerank ?? true,preferences.useMemory,preferences.contextRevision])).rows[0];
      await db.query("UPDATE app.conversations SET next_sequence=next_sequence+1,title=CASE WHEN next_sequence=1 AND title='New conversation' THEN $2 ELSE title END,updated_at=now() WHERE id=$1", [conversationId, send.question.replace(/\s+/g, " ").slice(0, 80)]);
    }
    await db.query("INSERT INTO app.conversation_attempts(id,turn_id,conversation_id,owner_id) VALUES($1,$2,$3,$4)", [input.attemptId, input.turnId, conversationId, user.id]);
    return { run: true, row };
  });
}
async function ensureActive(user: SessionUser, row: TurnRow) {
  const result = await userTransaction(user, db => db.query("SELECT 1 FROM app.conversation_turns WHERE id=$1 AND current_attempt_id=$2 AND state='processing'", [row.id, row.current_attempt_id]), true);
  if (!result.rowCount) throw new HttpError(409, "This conversation or reply changed. The answer was discarded.");
}
async function persistReply(user: SessionUser, row: TurnRow, reply: SavedReply, sources: SourceDependency[]) {
  await userTransaction(user, async db => {
    // Match summary writes and atomic account erasure: a late reply cannot
    // recreate a deleted account's controlled derived copy.
    await db.query("SELECT pg_advisory_xact_lock(726431002)");
    await requireConversation(db, row.conversation_id, true);
    const prefs=(await db.query("SELECT context_revision FROM app.user_preferences WHERE owner_id=$1 FOR SHARE",[user.id])).rows[0];
    if(prefs?.context_revision!==row.preferences_revision)throw new HttpError(409,"Context settings changed before saving. The reply was discarded.");
    if(!(await db.query("SELECT app.summary_sources_current($1::jsonb) AS allowed",[JSON.stringify(sources)])).rows[0].allowed)throw new HttpError(409,"Source access changed before saving. The reply was discarded.");
    const saved = await db.query(`UPDATE app.conversation_turns SET state='completed',answer_text=$3,reply_facts=$4,source_ids=$5,mode=$6,model=$7,retrieval=$8,
      dependencies=$9,history_info=$10,timings=$11,progress_stage='saving',finished_at=now(),error_status=NULL,error_message=NULL WHERE id=$1 AND current_attempt_id=$2 AND state='processing' RETURNING id`,
    [row.id, row.current_attempt_id, reply.text, JSON.stringify(reply.facts), JSON.stringify(reply.sourceIds ?? []), reply.mode, reply.model ?? null, reply.retrieval ? JSON.stringify(reply.retrieval) : null, JSON.stringify(sources), reply.history ? JSON.stringify(reply.history) : null, reply.timings ? JSON.stringify(reply.timings) : null]);
    if (!saved.rowCount) throw new HttpError(409, "This reply changed before it could be saved. Refresh the conversation.");
    await db.query("UPDATE app.conversations SET updated_at=now() WHERE id=$1", [row.conversation_id]);
    await db.query("UPDATE app.user_preferences SET first_chat_at=coalesce(first_chat_at,now()) WHERE owner_id=$1",[user.id]);
    if(reply.facts.length)await db.query(`UPDATE app.user_preferences p SET recall_at=coalesce(recall_at,now()) WHERE p.owner_id=$1 AND p.memory_reviewed_at IS NOT NULL
      AND EXISTS(SELECT 1 FROM app.memories m JOIN app.memory_versions v ON v.memory_id=m.id AND v.version=m.current_version
        LEFT JOIN app.conversation_turns t ON t.id=CASE WHEN v.reviewed_source THEN v.source_turn_id ELSE m.source_turn_id END
        WHERE (p.onboarding_memory_id IS NULL OR m.id=p.onboarding_memory_id) AND m.id=ANY($2::uuid[]) AND m.owner_id=$1 AND m.status='confirmed'
          AND (t.conversation_id<>$3 OR (m.id=p.onboarding_memory_id AND t.id IS NULL)))`,[user.id,reply.facts.filter(f=>f.ownerId===user.id).map(f=>f.id),row.conversation_id]);
    await db.query("SELECT app.finish_ai_request($1,true)", [row.current_attempt_id]);
  });
}
export async function sendConversationTurn(request: Request, user: SessionUser, conversationId: string, input: SendTurn | { turnId: string; attemptId: string }, retry = false) {
  let begun;
  try { begun = await beginTurn(user, conversationId, input, retry); }
  catch (error) { if ((error as { code?: string }).code === "23505") throw new HttpError(409, "This message or attempt identifier has already been used. Refresh the conversation."); throw error; }
  const row = begun.row;
  if (begun.run) {
    try {
      if (aiSettings().enabled) await answerQuestion(request, user, row.question, row.scope, row.current_attempt_id, {
        claimed: true, rerank: row.rerank_enabled,expectedContextRevision:row.preferences_revision, active: () => ensureActive(user, row), history: (w,controls) => preparedContinuity(user,row,w,controls), persist: (reply, sources) => persistReply(user, row, reply, sources),
        stage: async stage => { const result = await userTransaction(user, db => db.query("UPDATE app.conversation_turns SET progress_stage=$3 WHERE id=$1 AND current_attempt_id=$2 AND state='processing' RETURNING id", [row.id, row.current_attempt_id, stage])); if (!result.rowCount) throw new HttpError(409, "This reply changed. The answer was discarded."); },
      });
      else {
        const reply = await queryContext(user, row.question, row.scope);
        const w = await workspace(user);
        const current = new Map(accessibleFacts(w.state, user.id, Date.now(), w.people).map(f => [f.id, f]));
        if (reply.facts.some(f => { const now = current.get(f.id); return !now || now.version !== f.version || now.text !== f.text; })) throw new HttpError(409, "Your available context changed. Ask again with the current context.");
        if ((await verifiedSession(request.headers))?.user.id !== user.id) throw new HttpError(401, "Your session ended. Please sign in again.");
        await persistReply(user, row, { ...reply, mode: "context-only" }, reply.facts.map(f => sourceDependency(w, f)));
      }
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      const message = error instanceof HttpError ? error.message.slice(0, 300) : "The reply could not be completed. You can retry it.";
      await userTransaction(user, async db => {
        await db.query("UPDATE app.conversation_turns SET state='failed',finished_at=now(),error_status=$3,error_message=$4 WHERE id=$1 AND current_attempt_id=$2 AND state='processing'", [row.id, row.current_attempt_id, status, message]);
        await db.query("SELECT app.finish_ai_request($1,false)", [row.current_attempt_id]);
      });
      throw error;
    }
  }
  return { ...(await conversationPage(user, conversationId, null)), replayed: !begun.run };
}
