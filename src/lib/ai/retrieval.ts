import type { ContextFact } from "../preview-model.ts";
import { ProviderError, requestJson, validModel } from "./provider.ts";
import type { AiEnvironment, BeforeRequest } from "./provider.ts";

export const EMBEDDING_DIMENSIONS = 2048;
export const INDEX_BATCH = 16;
export type RetrievalInfo = { mode: "keyword" | "hybrid"; reranked: boolean; indexed: number; total: number; notices: string[] };
export function retrievalSettings(env: AiEnvironment = process.env) {
  // Other embedding families need their own input-mode/dimension validation.
  const model = env.OPENROUTER_EMBEDDING_MODEL?.trim();
  const embeddingModel = model === "nvidia/nemotron-3-embed-1b:free" || model === "nvidia/nemotron-3-embed-1b" ? model : null;
  const rerank = env.OPENROUTER_RERANK_MODEL?.trim() ?? "";
  const revision = env.OPENROUTER_EMBEDDING_REVISION?.trim() ?? "1";
  return { embeddingModel, dimensions: EMBEDDING_DIMENSIONS,
    revision: /^[a-zA-Z0-9_.-]{1,32}$/.test(revision) ? revision : "1",
    rerankModel: env.AI_RERANK_ENABLED === "true" && validModel(rerank) ? rerank : null };
}
function sameModel(response: unknown, requested: string) {
  return typeof response === "string" && response.replace(/^private\/openrouter\//, "").replace(/:free$/, "") === requested.replace(/:free$/, "");
}
export async function embed(input: string[], type: "passage" | "query", env: AiEnvironment = process.env, fetcher = fetch, beforeRequest?: BeforeRequest): Promise<number[][]> {
  const { embeddingModel } = retrievalSettings(env);
  if (!embeddingModel) throw new ProviderError("Configure the supported NVIDIA text embedding model.", 503);
  if (!input.length || input.length > (type === "query" ? 1 : INDEX_BATCH) || input.some(text => !text.trim() || text.length > 2000)) throw new ProviderError("The embedding input exceeds the allowed limits.");
  const value = await requestJson("embeddings", { model: embeddingModel, input, input_type: type, encoding_format: "float" }, env, fetcher, beforeRequest, 1048576, 12000);
  if (!sameModel(value.model, embeddingModel) || !Array.isArray(value.data) || value.data.length !== input.length || value.data.some((item: any) => !item || !Number.isInteger(item.index))) throw new ProviderError("The embedding response did not match the requested model or inputs.");
  const sorted = [...value.data].sort((a, b) => a.index - b.index);
  return sorted.map((item, index) => {
    const vector: unknown = item?.embedding;
    if (item?.index !== index || !Array.isArray(vector) || vector.length !== EMBEDDING_DIMENSIONS || !vector.every(x => typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= 3.402823466e38) || !Number.isFinite(Math.hypot(...vector)) || Math.hypot(...vector) === 0) throw new ProviderError("The model returned an invalid embedding vector.");
    return vector as number[];
  });
}
export function boundFacts(facts: ContextFact[], count = 12, characters = 12000) {
  let used = 0;
  return facts.filter(fact => { if (used + fact.text.length > characters) return false; used += fact.text.length; return true; }).slice(0, count);
}
export function keywordScore(fact: ContextFact, question: string) {
  const words = new Set(question.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);
  return (fact.category + " " + fact.text).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)?.reduce((n, w) => n + Number(words.has(w)), 0) ?? 0;
}
export function keywordRank(facts: ContextFact[], question: string) {
  return facts.map((fact, order) => ({ fact, order, score: keywordScore(fact, question) })).sort((a, b) => b.score - a.score || a.order - b.order).map(({ fact }) => fact);
}
export function hybridRank(facts: ContextFact[], question: string, semanticIds: string[]) {
  const keywords = keywordRank(facts, question).filter(f => keywordScore(f, question) > 0).slice(0, 24);
  const scores = new Map<string, number>();
  for (const ids of [keywords.map(f => f.id), semanticIds.slice(0, 24)]) for (const [rank, id] of ids.entries()) scores.set(id, (scores.get(id) ?? 0) + 1 / (60 + rank + 1));
  return facts.map((fact, order) => ({ fact, order, score: scores.get(fact.id) ?? 0 })).sort((a, b) => b.score - a.score || a.order - b.order).map(({ fact }) => fact);
}
export async function rerank(question: string, facts: ContextFact[], env: AiEnvironment = process.env, fetcher = fetch, beforeRequest?: BeforeRequest): Promise<ContextFact[]> {
  const { rerankModel } = retrievalSettings(env);
  if (!rerankModel) return facts;
  if (facts.length < 2 || facts.length > 24 || facts.reduce((n, f) => n + f.text.length, 0) > 24000 || !question.trim() || question.length > 2000) throw new ProviderError("The rerank input exceeds the allowed limits.");
  const value = await requestJson("rerank", { model: rerankModel, query: question, documents: facts.map(f => f.text), top_n: facts.length }, env, fetcher, beforeRequest, 131072, 15000);
  if (!sameModel(value.model, rerankModel) || !Array.isArray(value.results) || value.results.length !== facts.length) throw new ProviderError("The reranker returned an incomplete ranking.");
  const seen = new Set<number>(); let previous = Infinity;
  return value.results.map((item: { index: number; relevance_score: number }) => {
    if (!Number.isInteger(item?.index) || item.index < 0 || item.index >= facts.length || seen.has(item.index) || !Number.isFinite(item.relevance_score) || item.relevance_score > previous) throw new ProviderError("The reranker returned invalid source indices or scores.");
    seen.add(item.index); previous = item.relevance_score;
    return facts[item.index];
  });
}
