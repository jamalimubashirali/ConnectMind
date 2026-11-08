import "server-only";
import { accessibleFacts } from "../preview-model.ts";
import { embed, INDEX_BATCH, retrievalSettings } from "../ai/retrieval.ts";
import { aiSettings, dailyLimit, ProviderError } from "../ai/openrouter.ts";
import type { IndexProgress } from "../indexing-types.ts";
import type { Workspace } from "../workspace-types.ts";
import { cacheMatcher, contentHash, factSignature, sourceGrant } from "./memory-sources.ts";
import type { CachedSource } from "./memory-sources.ts";
import type { SessionUser } from "./auth.ts";
import { userTransaction } from "./db.ts";
import { workspace } from "./workspace.ts";
import { finish, reserveProviderCall, stillSignedIn } from "./ai-requests.ts";
import { HttpError } from "./http.ts";

async function pendingIndex(user: SessionUser, w: Workspace) {
  const settings = retrievalSettings(), facts = accessibleFacts(w.state, user.id, Date.now(), w.people);
  const enabled = w.preferences.useMemory && aiSettings().enabled && !!settings.embeddingModel && process.env.AI_BACKGROUND_INDEXING !== "false";
  if (!enabled) return { progress: { enabled: false, indexed: 0, total: facts.length, pending: 0, state: "ready", retryAfter: null, notice: null } as IndexProgress, missing: [], settings };
  const data = await userTransaction(user, async db => ({
    cached: (await db.query<CachedSource>("SELECT memory_id,version,content_hash,grant_id FROM app.memory_embeddings WHERE viewer_id=$1 AND model=$2 AND revision=$3 AND memory_id=ANY($4::uuid[])", [user.id, settings.embeddingModel, settings.revision, facts.map(f => f.id)])).rows,
    backoff: (await db.query("SELECT next_attempt_at,last_error FROM app.memory_index_backoff WHERE owner_id=$1 AND model=$2 AND revision=$3", [user.id, settings.embeddingModel, settings.revision])).rows[0],
    active: !!(await db.query("SELECT 1 FROM app.ai_requests WHERE kind='index' AND state='processing' AND created_at>now()-interval '2 minutes' LIMIT 1")).rowCount,
  }), true);
  const indexed = new Set(data.cached.filter(cacheMatcher(w, facts)).map(row => row.memory_id));
  const missing = facts.filter(fact => !indexed.has(fact.id));
  const retryAfter = data.backoff?.next_attempt_at ? new Date(data.backoff.next_attempt_at).toISOString() : null;
  const waiting = retryAfter && Date.parse(retryAfter) > Date.now();
  const state: IndexProgress["state"] = !missing.length ? "ready" : data.active ? "processing" : waiting ? "backoff" : "pending";
  return { progress: { enabled, indexed: indexed.size, total: facts.length, pending: missing.length, state, retryAfter: state === "processing" ? new Date(Date.now()+15000).toISOString() : waiting ? retryAfter : null,
    notice: state === "backoff" ? "Memory search preparation will retry later. Keyword matching is available." : null } as IndexProgress, missing, settings };
}
export async function indexProgress(user: SessionUser) { return (await pendingIndex(user, await workspace(user))).progress; }
export async function prepareMemories(request: Request, user: SessionUser, id: string) {
  const before = await workspace(user), pending = await pendingIndex(user, before);
  if (!pending.progress.enabled || pending.progress.state !== "pending") return pending.progress;
  const batch = pending.missing.slice(0, INDEX_BATCH), settings = pending.settings;
  const result = await userTransaction(user, async db => (await db.query("SELECT app.claim_ai_request($1,'index',$2,$3) AS result", [id, contentHash(batch.map(f => factSignature(before, f)).join("\n")), dailyLimit()])).rows[0].result);
  if (result === "busy" || result === "duplicate") return { ...(await indexProgress(user)), state: "busy" as const, retryAfter: new Date(Date.now() + 15000).toISOString() };
  if (result !== "accepted") return { ...pending.progress, state: "backoff" as const, retryAfter: new Date(Date.now() + 300000).toISOString(), notice: "Search preparation is paused by the AI allowance. Keyword matching is available." };
  let success = false;
  const validate = async () => {
    await stillSignedIn(request, user);
    const current = await workspace(user);
    if(current.preferences.contextRevision!==before.preferences.contextRevision || !current.preferences.useMemory)throw new HttpError(409,"Memory settings changed. Search preparation was discarded.");
    const allowed = new Set(accessibleFacts(current.state, user.id, Date.now(), current.people).map(f => factSignature(current, f)));
    if (batch.some(f => !allowed.has(factSignature(before, f)))) throw new HttpError(409, "Memory access changed during preparation. The result was discarded.");
  };
  try {
    const vectors = await embed(batch.map(f => f.text), "passage", process.env, fetch, async () => {
      await validate(); await reserveProviderCall(user, id);
      await userTransaction(user, async db => {
        for (const owner of new Set(batch.filter(f => f.shared).map(f => f.ownerId))) await db.query("INSERT INTO app.audit_events(owner_id,actor_id,recipient_id,event_type,title,detail) VALUES($1,$2,$2,'access',$3,$4)", [owner, user.id, user.name + " prepared shared memory search", batch.filter(f => f.ownerId === owner).length + " approved memories were sent to OpenRouter for search preparation. Questions were not recorded."]);
      });
    });
    await validate();
    await userTransaction(user, async db => {
      await db.query("SELECT pg_advisory_xact_lock(726431002)");
      const prefs=(await db.query("SELECT context_revision FROM app.user_preferences WHERE owner_id=$1 FOR SHARE",[user.id])).rows[0];
      if(prefs?.context_revision!==before.preferences.contextRevision)throw new HttpError(409,"Memory settings changed before indexing. The result was discarded.");
      for (const [index, fact] of batch.entries()) await db.query(`INSERT INTO app.memory_embeddings(viewer_id,memory_id,owner_id,version,grant_id,model,revision,dimensions,content_hash,embedding)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::public.vector)
        ON CONFLICT(viewer_id,memory_id,version,model,revision,source_id) DO UPDATE SET embedding=excluded.embedding,created_at=now()`,
      [user.id, fact.id, fact.ownerId, fact.version, sourceGrant(before, fact)?.id ?? null, settings.embeddingModel, settings.revision, settings.dimensions, contentHash(fact.text), JSON.stringify(vectors[index])]);
      await db.query(`INSERT INTO app.memory_index_backoff(owner_id,model,revision) VALUES($1,$2,$3)
        ON CONFLICT(owner_id,model,revision) DO UPDATE SET failures=0,next_attempt_at=NULL,last_error=NULL,updated_at=now()`, [user.id, settings.embeddingModel, settings.revision]);
    });
    success = true;
  } catch (error) {
    if (error instanceof HttpError || ["42501","23503"].includes((error as { code?: string }).code??"")) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(409, "Memory access changed during preparation. The result was discarded.");
    }
    if (!(error instanceof ProviderError)) throw error;
    await userTransaction(user, db => db.query(`INSERT INTO app.memory_index_backoff(owner_id,model,revision,failures,next_attempt_at,last_error)
      VALUES($1,$2,$3,1,now()+make_interval(secs=>$5),$4) ON CONFLICT(owner_id,model,revision) DO UPDATE SET
      failures=least(6,app.memory_index_backoff.failures+1),
      next_attempt_at=now()+make_interval(secs=>least(900,greatest($5,30*power(2,app.memory_index_backoff.failures)::integer))),last_error=$4,updated_at=now()`,
    [user.id, settings.embeddingModel, settings.revision, error.status, error.status === 429 ? 300 : 30]));
  } finally { await finish(user, id, success); }
  return indexProgress(user);
}
