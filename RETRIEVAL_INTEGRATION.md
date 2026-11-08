# Memory retrieval integration

Implemented **8 November 2026**, updated **9 November 2026** for separate idle background indexing and per-turn reranking. ConnectedMind uses the selected NVIDIA models for application-owned memory retrieval, alongside chat and memory suggestions. [Saved conversations and follow-up context](CONVERSATIONS_IMPLEMENTATION.md) and the [quality/performance phase](QUALITY_PERFORMANCE_IMPLEMENTATION.md) build on this foundation. Current checks: **34 unit tests, 54 integration scenarios, TypeScript, and production build**; see [observed live quality, including failures](NVIDIA_QUALITY_EVALUATION.md).

At the original milestone, **22 unit tests and 33 integration scenarios** passed. One historical real-provider app check passed in 10.856 seconds with two cached vectors, hybrid retrieval, reranking, one relevant citation, and exactly four provider calls including inline passage indexing; its temporary fixture was deleted. See [that sanitized report](artifacts/ai-integration-tests/2026-11-08T13-24-53.325Z.json). The current answer path prepares passages separately.

## Request flow

1. Load the authenticated user's confirmed memories and exact approved incoming snapshots, restricted to the selected person scope.
2. Reuse matching PostgreSQL embeddings prepared by the separate authenticated idle-workspace endpoint. Each preparation batch handles at most **16 missing passage embeddings**. Store the requesting viewer, memory version, sharing grant, content hash, model, dimensions, and index revision with each vector.
3. Embed the question in `query` mode. Use pgvector exact cosine search over that viewer's currently permitted scoped rows, then combine semantic and keyword rankings using reciprocal rank fusion.
4. If enabled, rerank at most **24 candidates / 24,000 text characters**. Pass only the selected texts and question, without database identifiers or private extraction evidence.
5. Send at most **12 facts / 12,000 text characters** to the chat model. Return validated source citations and retrieval status with the answer.

Since the quality/performance phase, answers never generate passage vectors inline. The visible idle workspace prepares missing memories in separate authenticated requests and resumes next session. It pauses while typing/generating and waits for its own current batch before sending. Keyword ranking still considers all permitted scoped facts while coverage is incomplete, and the answer displays a notice. Preparation failures use bounded backoff; there is no unattended worker. Set `AI_BACKGROUND_INDEXING=false` to pause new batches. See [current implementation](QUALITY_PERFORMANCE_IMPLEMENTATION.md).

Native vectors are **2048 dimensions**. Initial search is exact rather than ANN: pgvector's `vector` HNSW index limit is 2000 dimensions. Evaluate a `halfvec` index or an independently validated smaller representation when collection size warrants it. Changing the embedding model/revision requires new derived vectors; canonical memory text stays in PostgreSQL.

## Local configuration

```dotenv
OPENROUTER_MODEL=nvidia/nemotron-3.5-super-vl:free
OPENROUTER_EMBEDDING_MODEL=nvidia/nemotron-3-embed-1b:free
OPENROUTER_EMBEDDING_REVISION=1
OPENROUTER_RERANK_MODEL=nvidia/nemotron-3.5-rerank-8b:free
AI_RERANK_ENABLED=true
CONNECTEDMIND_SYNTHETIC_DATA=true
```

These model IDs and local development flags are saved in this workspace. The existing key and unrelated settings were preserved. The example configuration defaults both flags to `false`.

`CONNECTEDMIND_SYNTHETIC_DATA=true` allows provider collection only when **`NODE_ENV=development` and `APP_ORIGIN` is an exact loopback origin**. The app displays a synthetic-development banner. This implements the founder's authorization to use wholly fictional names, messages, and facts while building/testing. Production and other origins retain `data_collection: deny`, even if the flag is present. Keys remain server-only.

Reranking is optional: turn off **Extra relevance check** for a new message, or set `AI_RERANK_ENABLED=false` globally. A saved turn retains its original choice through retry/replay. Embeddings activate when the supported NVIDIA embedding model is configured. Clear `OPENROUTER_EMBEDDING_MODEL` for keyword-only retrieval. Bump `OPENROUTER_EMBEDDING_REVISION` when intentionally rebuilding an index under the same model ID. Revisions accept 1–32 letters, numbers, underscores, periods, or hyphens.

Run `npm run db:migrate` and restart `npm run dev` after configuration changes. Migrations `004_memory_retrieval` and `005_embedding_source_identity` are additive; earlier applied migrations were preserved.

## Permission and failure behavior

- Row-level policies check the current confirmed owner version or exact active grant, recipient, connection, expiry, and text hash. Another account cannot read the viewer's cache. Pending suggestions and private evidence never enter retrieval inputs.
- Private edits invalidate the owner's old vector while preserving the recipient's still-approved snapshot. Reviewed republication creates a new grant-specific cache identity. Archive and withdrawal/disconnect purge affected rows. Time-expired grants become unreadable immediately through RLS, without depending on cleanup timing.
- A vector write that races with withdrawal remains hidden and cannot block a later approved share. Physically retained expired/racing rows remain subject to RLS; a general retention/purge service is still future work.
- Session and source permissions are rechecked before every external stage, after retrieval responses, and before answer release. Every fact sent to embeddings or reranking is tracked for this check, including facts omitted from the final prompt or citations. An invalidated source discards the workflow.
- Invalid/unavailable optional retrieval responses fall back to keyword or the prior valid ranking, with a visible notice. Provider rate limits and application quota/session/permission failures stop the workflow. There is no automatic paid-model fallback or retry.
- The answer path now uses at most **three provider calls**, sharing an overall 45-second deadline. The existing database ceiling of four remains a defensive bound. Embedding/rerank calls have shorter 12/15-second deadlines. The shared daily allowance reserves the first call at claim time and charges each additional stage before dispatch; failed attempts still count. Extraction and each background index batch remain one call. No database transaction is held during network requests.
- Access audit events cover shared facts sent for retrieval or answers. Questions, query vectors, prompts, and answers are not stored in the request tracker or access audit.

## Verification commands

```powershell
npm run check
npm run db:migrate:test
npm run test:integration

# Dry-run or one bounded real-provider app check, only fixed fictional fixtures:
npm run test:ai:integration -- --synthetic --list
npm run test:ai:integration -- --synthetic
```

Run checks using Next's generated types sequentially. The live app check uses `connectedmind_test`, a temporary fictional account, the selected real free models, and at most four inference requests. It checks the synthetic banner/key boundary, persisted vectors, hybrid retrieval, reranking, citations, and call accounting, then removes its account and stops its server. It never modifies application database records. Exact results are recorded in [verification](VERIFICATION.md).

Sources: [OpenRouter embeddings API](https://openrouter.ai/docs/api/api-reference/embeddings/create-embeddings), [rerank API](https://openrouter.ai/docs/api/api-reference/rerank/create-rerank), [pgvector search and indexing](https://github.com/pgvector/pgvector).
