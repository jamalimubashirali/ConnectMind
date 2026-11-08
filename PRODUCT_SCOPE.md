# ConnectedMind product scope

Confirmed by the founder on **6 November 2026**. This clarification takes precedence over earlier recommendations that made importing other assistants' memory or connecting external assistants an immediate requirement.

## Core product

**Implemented milestones, 9 November 2026:** the founder selected NVIDIA for chat, embeddings, and optional reranking, approved fictional development data, and authorized saved conversations, follow-up chat, and the four-part daily-use beta. [Retrieval is integrated](RETRIEVAL_INTEGRATION.md), [private conversations and source-linked memory review work](CONVERSATIONS_IMPLEMENTATION.md), and [long-chat summaries, settings/export/erasure, guided onboarding, and broader reliability checks are implemented](DAILY_USE_BETA_IMPLEMENTATION.md). A visible loopback-development mode permits collection of fictional inputs; production retains deny.

Build an AI chat application with a ChatGPT-like conversation experience and **ConnectedMind's own persistent memory system**. Users talk inside ConnectedMind. An OpenRouter model provides inference behind that experience. ConnectedMind stores and controls the conversations, memory, permissions, and trusted connections in its own database.

OpenRouter is the model gateway. It is not the source of a user's stored personal memory. ConnectedMind constructs each model request from the user's message, relevant conversation context, and memories the requester is allowed to use. Changing the inference model must not require moving personal memory to another service.

The existing vision of connections and explicitly approved sharing between ConnectedMind accounts remains in scope. A relationship alone does not grant access to private chat history or memory.

## What creating memory means

In this project, "memory extraction" means identifying durable facts in a user's **own messages inside ConnectedMind**, proposing an accurate memory, and saving it in ConnectedMind's database after review. It does not mean retrieving saved memory from ChatGPT, Gemini, OpenRouter, or another assistant service.

For example: a user writes "I am learning TypeScript" in our chat → ConnectedMind proposes that fact → the user reviews it → our database stores it → a later conversation can use it with whichever supported OpenRouter model is selected.

Conversation history and personal memory have different purposes. History preserves a discussion and supports follow-up questions. Personal memory preserves useful facts across different discussions. Both belong to the application; neither depends on access to another service's memory.

## Memory retrieval and embeddings

Embeddings now support search of our own stored memories. PostgreSQL keeps the canonical text, ownership, versions, and sharing permissions. A separate embedding model creates numerical representations, and pgvector ranks relevant permitted memories by similarity before hybrid keyword/semantic ranking.

The Docker/PostgreSQL setup stores 2048-dimensional vectors tagged by viewer, exact source version/grant, model, revision, and content hash. While the app is visible and idle, a separate batch prepares at most 16 missing passages; answers never generate passage vectors inline. Queries use their own input mode, exact cosine search, and keyword ranking. Large collections index incrementally with a visible coverage notice; keyword search covers unprepared memories. Turning saved-memory use off pauses preparation and excludes memory-dependent history.

The founder selected hosted NVIDIA models through OpenRouter for development. A local/private embedding deployment remains a possible later hosting choice. Keep model and index revision separate from canonical memory so a change can rebuild derived vectors correctly; this has no dependency on importing another provider's saved memory.

Include exact/keyword matching, a context budget, version-aware indexing, duplicate/conflict review, and bounded background retries. Derived vectors must follow the same current-memory and approved-sharing boundaries as their source text. Semantic similarity helps rank information; it does not grant access or establish that two memories mean the same thing.

The optional reranking stage reorders only already-permitted facts before the chat model sees selected context. It is enabled locally to test the integration; compare relevance and latency before enabling it broadly. The historical [retrieval shortlist](RETRIEVAL_MODELS.md) is superseded by the founder's selected NVIDIA profile.

## Implementation status

| Capability | Current state |
| --- | --- |
| Accounts and private persistent memories | Implemented with Better Auth and PostgreSQL |
| Memory capture from our user's message | Implemented as explicit private suggestions with review, editing, and confirmation |
| OpenRouter behind the assistant | Implemented; selected NVIDIA chat model; explicit local synthetic mode and production deny policy |
| Trusted connections and reviewed memory sharing | Implemented with approved snapshots, expiry, and withdrawal |
| Persistent conversation threads and messages | Implemented: private saved chats, pagination, rename/delete, reply states, idempotent send/retry |
| Multi-turn conversation continuity | Implemented: bounded recent turns, incremental private exact-quote summaries, contextual retrieval, transitive source/settings checks |
| Embeddings and semantic memory retrieval | Implemented: version/grant-aware cache, pgvector cosine search, keyword fusion, and optional reranking |
| Quality and response visibility | Implemented: fictional paired evaluations, numerical stage timings, saved progress, per-turn rerank choice |
| Memory comparison and review | Implemented: local related/duplicate/detail-change hints and explicit private update-existing or keep-new review |
| Everyday chat usability | Implemented: safe Markdown/code, private title/message search, idle background passage preparation |
| Account settings and data controls | Implemented: memory/summary choices, paged owned-data export, password-confirmed atomic account erasure |
| Guided first-use memory loop | Implemented: persisted first chat → explicit review → cited recall in a new chat, dismiss/reopen |
| Broader reliability checks | Implemented: long chats, 300 additional memories, conflicting versions, simultaneous accounts, export/deletion races; sustained capacity remains unmeasured |
| Other providers' saved memory | Future optional feature; no connector or retrieval API is implemented |

## Immediate development order

The initial chat/retrieval/conversation milestones, [quality/performance plan](QUALITY_PERFORMANCE_PLAN.md), and [daily-use beta plan](DAILY_USE_BETA_PLAN.md) are implemented. Keep the current workflow stable before expanding scope.

1. Measure sustained capacity, larger history/search/index performance, and contention beyond the small simultaneous-account check. Current serialization and exact vector search need deployment-specific measurement.
2. Broaden ordinary fictional model evaluations across repeated long discussions, summary information loss, conflicting facts, retrieval relevance, availability, and latency. Retain observed failures; do not infer reliability from the small passing live samples.
3. Complete production deployment, email delivery, backup/restore and deletion-retention policies, provider hosting terms, abuse controls, and security/accessibility review before real-data use.
4. Validate repeated private chat → reviewed memory → later recall with users. Sharing remains a separate explicit choice. Consider more sophisticated conflict review only when evidence supports it.

## Future optional integrations

Consider another provider's saved memory only when a user requests that feature and the provider offers a supported, authorized way to access it. Such an integration is a separate later feature with its own permissions and data mapping. It is not a dependency for the core app or the current development phase.

Earlier discussions and feasibility reviews remain historical context. Use this scope and the revised [phase plan](PHASE_1_PLAN.md) for current priorities.
