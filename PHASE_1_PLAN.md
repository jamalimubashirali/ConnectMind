# Next phase: ConnectedMind chat and its own memory

Updated **8 November 2026** after the founder authorized implementation. The initial conversation milestone is complete: saved chats, follow-ups, safe retries, and source-linked memory review are implemented. The [implementation record](CONVERSATIONS_IMPLEMENTATION.md) describes delivered behavior and evidence. The earlier feasibility plan remains [historical context](context-sources/phase-plan-before-in-app-scope-2026-11-06.md).

## Objective

Build a ChatGPT-like application where users converse inside ConnectedMind, our database owns their chat history and personal memory, and an OpenRouter model generates the responses. The application must be useful without connecting another assistant account or reading another provider's stored memory.

The broader permission-controlled network remains part of the product: people can connect their ConnectedMind accounts and explicitly share selected memory. See the founder-confirmed [product scope](PRODUCT_SCOPE.md).

## Current foundation

The founder's [NVIDIA profile](NVIDIA_MODEL_PROFILE.md), [memory retrieval](RETRIEVAL_INTEGRATION.md), and [saved conversation milestone](CONVERSATIONS_IMPLEMENTATION.md) are implemented. A visible loopback-development mode permits collection of fictional inputs; production retains deny. Further development should evaluate quality, latency, long histories, and duplicate/conflicting memories.

| Capability | State |
| --- | --- |
| Verified accounts, sessions, local email, PostgreSQL | Implemented |
| Private memory with edits, versions, review, and archive | Implemented |
| Memory suggestions from the user's own in-app message | Implemented; explicit action and review |
| OpenRouter answers using permitted application memory | Implemented; guarded local synthetic mode, production deny policy |
| Trusted connections, reviewed sharing, expiry, withdrawal | Implemented |
| Persistent conversation threads and messages | Implemented: owned private history, rename/delete, pagination, safe retries |
| Multi-turn chat with follow-up questions | Implemented: bounded history and current permitted memory, with inherited source dependencies |
| Semantic memory retrieval | Implemented: exact cosine search, keyword fusion, version/grant-specific cache, optional rerank |
| Reading another provider's saved memory | Optional later feature; no implementation is required now |

Existing application checks use real account/database flows with a mock model. Separate NVIDIA synthetic checks now cover ordinary chat, memory suggestions, and the selected retrieval endpoints. Earlier Xing4.0 format/provider failures remain historical evidence; they are not evidence that access to another service's memory is needed.

## 1. Finish normal model interaction

Initial NVIDIA checks now pass, including retrieval, saved conversations, and a live follow-up that recalled a name stated only in the conversation. Continue broader quality/availability evaluation as normal development.

Use the configured OpenRouter model with synthetic conversations. Investigate the rejected answer format while keeping source validation. Verify ordinary answers, missing-context behavior, and creating memory suggestions from a user's own message. Record provider availability, response time, and reported cost. Stop repeated calls when provider limits prevent meaningful testing.

This step does not require an external memory API or importing a ChatGPT account.

## 2. Add persistent private conversations

**Delivered 8 November:** database-backed conversations/turns, history navigation, rename/delete, pagination, processing/failure states, and safe replay/retry.

Add database-backed conversations and messages scoped to the authenticated owner. Support starting a conversation, listing it, reopening it, and continuing it after a reload or a fresh sign-in. Keep sample preview data separate from real accounts.

Define message send/retry behavior so an interrupted request does not silently duplicate a user turn. Preserve server-side credentials and the existing request controls.

Deliverable: a chat feels continuous and survives closing/reopening the page.

## 3. Assemble multi-turn context

**Delivered 8 November:** bounded conversation pairs, current-scope filtering, contextual retrieval, and transitive source dependencies that exclude withdrawn ancestors.

Construct model requests from a bounded set of relevant conversation turns plus current permitted memory. Keep conversation history and durable memory separate: recent turns support a follow-up question; confirmed personal facts support a different conversation later.

Recheck approved shared context when constructing a new request. Stored replies that used a connection's memory need source/version dependencies so they cannot silently replay withdrawn shared facts into later requests. No external assistant integration is needed to implement this behavior.

Deliverable: a question such as "Can you expand on that?" refers to the current conversation, while a new chat can recall appropriate saved personal facts.

## 4. Complete application-owned memory continuity

**Delivered initial loop:** saved-message extraction, original-message links, persisted review status, confirmation, and existing memory lifecycle controls. Semantic duplicate/conflict review remains future work.

Create memory candidates from the user's own messages in ConnectedMind. Continue the existing review/correction/confirmation flow and keep memory controls clear. Save durable facts in our PostgreSQL database, retrieve them in later chats, and support editing and forgetting through the applicable memory lifecycle.

Keep changes to private memory separate from sharing. Confirmation makes a fact usable by the owner; another ConnectedMind account receives it only through an explicit sharing publication.

Deliverable: a user can tell the app a useful fact, review the saved memory, open a new conversation, and see that memory used accurately.

## 5. Add relevant memory retrieval and supporting processing

Use the existing PostgreSQL/pgvector foundation. Start with exact similarity search over permitted memory at small scale and combine semantic results with keyword/exact matches for names, dates, and project identifiers. Compare it with the current keyword baseline using questions with different wording from the saved fact. Tune retrieval against expected memories rather than assuming vectors always improve the answer.

Evaluate a lightweight local embedding model/service in Docker first to avoid an additional per-request API charge. Check available compute and the languages the app needs before choosing a model. The chat model produces replies; this separate embedding model produces vectors. If a hosted embedding service is chosen later, account for its cost and data-processing behavior separately.

Keep the supporting work bounded:

- Embed confirmed memory facts first. Decide later whether searching old chat excerpts adds measured value; do not embed every conversation automatically.
- Bind each embedding to the exact source/version, embedding model identifier, dimensions, and processing state. Generate a new vector when that source changes. Exclude archived, outdated, or unapproved material from fresh retrieval.
- Keep private memory search and approved shared-snapshot search within their existing database authorization rules. Do not search another person's newer private version through an older sharing grant.
- Process indexing in bounded background jobs with retries. Make failed or pending indexing visible and retain a useful text-search fallback. A separate queue service is not required for the initial design.
- Identify exact duplicates and propose review for similar or conflicting memories. Similar wording must not silently merge different facts, dates, or preferences.
- Budget the recent turns and retrieved memories sent to the model. Add versioned conversation summaries when long chats need them, with source dependencies and current permission checks.

Deliverable: a paraphrased question retrieves the right permitted fact, while edits, archive, and withdrawal remain effective. Add an approximate vector index or a separate reranker only when measured scale/quality calls for it.

The selected development models are now integrated: `nvidia/nemotron-3-embed-1b:free` for embeddings and optional `nvidia/nemotron-3.5-rerank-8b:free` for reranking. Reranking is enabled locally to exercise the integration; the example defaults it off. Keep broader enablement dependent on relevance/latency comparison. The implemented stage uses only permitted candidates, bounded request size/deadline, and fallback to valid ranking on ordinary retrieval failure; rate limits stop the workflow. See [integration details](RETRIEVAL_INTEGRATION.md). The free hosted terms still limit use to fictional development data.

Technical references: [pgvector exact/vector search and hybrid retrieval](https://github.com/pgvector/pgvector), [OpenRouter's separate embeddings API](https://openrouter.ai/docs/api_reference/embeddings).

## 6. Verify the complete experience

Use synthetic accounts and conversations to check:

- A conversation survives reload and fresh sign-in and can be continued.
- A follow-up question uses the intended prior turns.
- A reviewed memory survives across separate chats and model changes.
- Semantically related wording retrieves the expected memory; irrelevant similar text does not crowd out exact names or dates.
- Changed or archived memory is not retrieved through a stale embedding. Pending/failed indexing has a usable fallback.
- Duplicate/conflicting memory is handled without silently overwriting an unrelated fact.
- An edited or archived memory is handled correctly in future requests.
- One account cannot read another account's private messages or memories.
- Existing approved sharing works with the new conversation flow; withdrawal does not get bypassed through historical answer reuse.
- The interface explains when memory is saved, what the assistant used, and when a model request fails.

Record actual live-model results separately from mock-backed application tests. Full account deletion, deployment, and the previously documented release work remain separate milestones.

## Future optional provider-memory integrations

Consider importing saved memory from another provider only if a user wants that feature and the provider offers a supported, authorized access mechanism. Such an integration has its own explicit consent and mapping to ConnectedMind memory. It is not an MVP requirement, current testing objective, or blocker for our own chat/memory system.
