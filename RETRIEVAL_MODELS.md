# OpenRouter embeddings and reranking shortlist

**Selection update, 8 November 2026:** the founder chose an all-NVIDIA development profile. Use [NVIDIA model selection](NVIDIA_MODEL_PROFILE.md) for the selected embedding and rerank IDs. The table and recommendation below preserve the earlier research alternatives; no retrieval client is implemented yet.

Checked **7 November 2026**, Asia/Karachi, using public OpenRouter catalogues and model pages. Found **40 embedding models** and **12 rerank models**. These are research candidates, not models activated in this application. No API key or billable inference request was used for this research.

The [saved public catalogue snapshot](artifacts/openrouter-retrieval-catalog-2026-11-07.json) includes all listed models and source URLs. Availability and prices can change; confirm the serving endpoint when implementing and testing.

## Embedding candidates

| Exact OpenRouter model ID | Listed USD / 1M input tokens | Why evaluate it |
| --- | --- | --- |
| [`baai/bge-m3`](https://openrouter.ai/baai/bge-m3) | $0.01 | First candidate for multilingual personal-memory search; documented 1,024-dimensional output fits a compact pgvector setup. |
| [`qwen/qwen3-embedding-8b`](https://openrouter.ai/qwen/qwen3-embedding-8b) | From $0.01 | Alternative for multilingual and longer-text retrieval; compare on our own queries. One listed provider charges $0.04, so provider routing affects cost. |
| [`perplexity/pplx-embed-v1-0.6b`](https://openrouter.ai/perplexity/pplx-embed-v1-0.6b) | $0.004 | Lower-cost, lightweight hosted alternative; validate relevance and the required data policy before choosing it. |

These model choices generate vectors from ConnectedMind's own stored facts and queries. They do not access another application's saved memory. Embedding model identity, dimensions, normalization, and query/document formatting must stay consistent across indexing and search. Changing models normally requires rebuilding the existing index.

## Reranker candidates

| Exact OpenRouter model ID | Listed USD / 1M input tokens | Why evaluate it |
| --- | --- | --- |
| [`mongodb/rerank-3-lite`](https://openrouter.ai/mongodb/rerank-3-lite) | $0.02 | First hosted candidate: current lightweight VoyageAI/MongoDB reranker at a low listed token rate. |
| [`mongodb/rerank-2.5-lite`](https://openrouter.ai/mongodb/rerank-2.5-lite) | $0.02 | Earlier lightweight alternative for comparison. |
| [`qwen/qwen3-reranker-8b`](https://openrouter.ai/qwen/qwen3-reranker-8b) | $0.20 | Instruction-aware multilingual alternative. Its single listed endpoint reported status `-2` in one metadata snapshot; verify availability rather than assuming it can serve a request. |

Reranking receives the query and candidate texts and reorders them by relevance. It does not store memory, grant access, or generate the final chat answer. Billing includes the material sent for reranking; it is not just the user's question. General catalogue `prompt`/`completion` prices were zero for these rerank models even though their model pages list charges. Use the published rerank rates and actual usage, not those zero fields, when estimating cost.

## Free options and their current limitation

- [`nvidia/nemotron-3.5-embed-1b:free`](https://openrouter.ai/nvidia/nemotron-3.5-embed-1b:free): zero-priced embedding endpoint.
- [`nvidia/nemotron-3.5-rerank-8b:free`](https://openrouter.ai/nvidia/nemotron-3.5-rerank-8b:free): zero-priced rerank endpoint.

Both model pages explicitly prohibit personal or confidential uploads and state that use is logged for security and product improvement. They can be candidates for synthetic examples, but do not choose them for real personal memories under those terms. Keep the local Docker embedding option in the plan if inference API spend must remain zero.

## Recommended application design

Initial hosted candidates to evaluate: **BGE-M3 for embeddings**, with **rerank-3-lite as an optional second stage**. This is a cost/architecture recommendation, not a measured quality result or a confirmed private route with the saved key.

The intended request flow is:

1. Resolve the authenticated user's permitted memory and approved shared snapshots.
2. Embed the question and combine vector search with keyword/exact matching in PostgreSQL/pgvector.
3. Retrieve a bounded candidate set, for example 20 facts.
4. When enabled, rerank those already-permitted candidates and select a few, for example five, within the context budget.
5. Send the selected facts and relevant conversation turns to the chat model through OpenRouter.

OpenRouter documents separate `POST /api/v1/embeddings`, `POST /api/v1/rerank`, and chat-completion APIs using the same OpenRouter key. A separate provider API key is not needed for ordinary OpenRouter-hosted calls; paid candidates require available OpenRouter credits. [RAG API guide](https://openrouter.ai/docs/guides/evaluate-and-optimize/rag)

Keep reranking optional while the memory set is small. Compare retrieval without it against retrieval with it using normal synthetic questions, paraphrases, names/dates, and relevant versus irrelevant facts. Enable it when the relevance improvement justifies the additional request, latency, and cost. If the reranker times out or is unavailable, preserve useful retrieval through the original authorized ranking.

Before sending real memory to either endpoint, verify required provider policy eligibility with synthetic compatibility checks. BGE-M3 and Qwen embedding providers appeared in OpenRouter's public ZDR endpoint catalogue; this catalogue alone does not establish all processors' retention behavior. The Voyage rerank candidates were not established as ZDR routes by this research. Retain the application's required data-collection restriction and assess the actual serving endpoint. No privacy setting was changed.

Neither embedding retrieval nor reranking is implemented yet. The immediate chat-persistence work remains first. Model selection, relevance evaluation, and API integration are part of the subsequent retrieval step in the [phase plan](PHASE_1_PLAN.md).
