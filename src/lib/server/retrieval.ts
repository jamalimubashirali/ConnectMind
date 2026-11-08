import "server-only";
import type { ContextFact } from "../preview-model.ts";
import type { Workspace } from "../workspace-types.ts";
import { boundFacts, embed, hybridRank, keywordRank, rerank, retrievalSettings } from "../ai/retrieval.ts";
import type { RetrievalInfo } from "../ai/retrieval.ts";
import { ProviderError } from "../ai/provider.ts";
import type { SessionUser } from "./auth.ts";
import { userTransaction } from "./db.ts";
import { cacheMatcher } from "./memory-sources.ts";
import type { CachedSource } from "./memory-sources.ts";
import type { AnswerClock } from "../ai/metrics.ts";
export { factSignature, sourceGrant, sourceDependency } from "./memory-sources.ts";

type Controls = { before: (facts: ContextFact[]) => Promise<void>; validate: () => Promise<void>; fetcher: typeof fetch; clock?: AnswerClock; rerank?: boolean; stage?: (stage: "ranking") => Promise<void> };
export async function retrieveMemories(user: SessionUser, w: Workspace, facts: ContextFact[], question: string, controls: Controls) {
  const settings = retrievalSettings();
  const info: RetrievalInfo = { mode: "keyword", reranked: false, indexed: 0, total: facts.length, notices: [] };
  let ranked = keywordRank(facts, question);
  if (!facts.length) return { facts: [], retrieval: info };
  const matches = cacheMatcher(w, facts);
  const timed = <T,>(name: "queryEmbedding" | "vectorSearch" | "rerank", work: () => Promise<T>) => controls.clock ? controls.clock.measure(name, work) : work();
  if (settings.embeddingModel) {
    try {
      const cached = await userTransaction(user, db => db.query<CachedSource>(`SELECT memory_id,version,content_hash,grant_id FROM app.memory_embeddings
        WHERE viewer_id=$1 AND model=$2 AND revision=$3 AND memory_id=ANY($4::uuid[])`, [user.id, settings.embeddingModel, settings.revision, facts.map(f => f.id)]), true);
      const indexed = new Set(cached.rows.filter(matches).map(row => row.memory_id));
      info.indexed = indexed.size;
      if (info.indexed < facts.length) info.notices.push("Some memories are waiting for background search preparation. Keyword matching still covers them.");
      if (!info.indexed) throw new ProviderError("No prepared memory vectors are available.");
      const [queryVector] = await timed("queryEmbedding", () => embed([question], "query", process.env, controls.fetcher, () => controls.before([])));
      await controls.validate();
      // RLS checks live source access, including expiry/withdrawal. Search is
      // restricted to this viewer's scoped facts, never a global vector corpus.
      const nearest = await timed("vectorSearch", () => userTransaction(user, db => db.query<CachedSource>(`SELECT memory_id,version,content_hash,grant_id FROM app.memory_embeddings
        WHERE viewer_id=$1 AND model=$2 AND revision=$3 AND memory_id=ANY($4::uuid[])
        ORDER BY embedding <=> $5::public.vector, memory_id LIMIT 24`, [user.id, settings.embeddingModel, settings.revision, facts.map(f => f.id), JSON.stringify(queryVector)]), true));
      const semanticIds = nearest.rows.filter(matches).map(row => row.memory_id);
      if (semanticIds.length) { ranked = hybridRank(facts, question, semanticIds); info.mode = "hybrid"; }
    } catch (error) {
      if (!(error instanceof ProviderError) || error.status === 429) throw error;
      if (info.indexed) info.notices.push("Semantic search is temporarily unavailable. Used keyword matching.");
    }
  }
  const candidates = boundFacts(ranked, 24, 24000);
  if (controls.rerank !== false && settings.rerankModel && candidates.length > 1) {
    try {
      await controls.stage?.("ranking");
      ranked = await timed("rerank", () => rerank(question, candidates, process.env, controls.fetcher, () => controls.before(candidates)));
      await controls.validate(); info.reranked = true;
    } catch (error) {
      if (!(error instanceof ProviderError) || error.status === 429) throw error;
      info.notices.push("Reranking is temporarily unavailable. Used the existing memory ranking.");
    }
  }
  return { facts: boundFacts(ranked), retrieval: info };
}
