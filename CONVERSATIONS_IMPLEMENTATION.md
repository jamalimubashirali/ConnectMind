# Saved conversations and follow-up chat

Implemented **8 November 2026**, following the founder's request to build persistent conversations and multi-turn continuity on the existing NVIDIA retrieval integration.

**9 November update:** [daily-use beta continuity](DAILY_USE_BETA_IMPLEMENTATION.md) adds private, incremental exact-quote summaries of older eligible turns alongside the recent six pairs. It also adds server-enforced memory/summary preferences, context-revision fencing, export, atomic account erasure, and guided cross-chat recall. The original milestone results below remain historical; current checks and limits are in [verification](VERIFICATION.md).

## What works

- Private saved conversations with message history, automatic first-message titles, rename, delete, and pagination.
- Reopening a conversation after reload or a fresh sign-in. The selected chat is represented by `?chat=<id>`.
- Follow-up questions using bounded recent conversation turns plus the current permitted memory pipeline.
- Saved processing/failed/completed reply states, explicit retry, and idempotent replay after uncertain delivery.
- Memory suggestions from a saved user message, a private link to the full original message, and persisted extraction status.
- Source dependencies on saved replies, including inherited and uncited sources. Changed/withdrawn context is excluded from later model requests.

The sample `/preview` keeps its existing browser-local behavior. The authenticated app uses PostgreSQL. Provider keys and inference settings remain server-only; the existing local synthetic-development mode is unchanged.

## Storage and API

Migration `006_conversations` adds `app.conversations`, `app.conversation_turns`, and `app.conversation_attempts`. A turn atomically stores its immutable user message, stable assistant identity, reply state, result, and dependencies. Attempts have separate immutable identifiers so an explicit retry can replace a failed reply without duplicating the user message. All tables use owner-scoped row-level security and ownership-preserving foreign keys.

| Route | Behavior |
| --- | --- |
| `GET /api/conversations` | List recent conversations; cursor pagination |
| `POST /api/conversations` | Idempotent creation using a client-generated UUID |
| `GET /api/conversations/[id]` | Reopen recent turns; `beforeSequence` loads earlier turns |
| `PATCH /api/conversations/[id]` | Rename |
| `DELETE /api/conversations/[id]` | Delete the conversation and turns |
| `POST /api/conversations/[id]/turns` | Save a user message and generate its reply |
| `POST /api/conversations/[id]/turns/[turnId]/retry` | Retry the latest failed reply |
| `GET /api/conversations/[id]/source?messageId=...` | Open an owned saved user message for memory review |
| `POST /api/assistant/suggestions` with `messageId` | Extract from the server-loaded original user message |

List cursors preserve PostgreSQL timestamp precision, including ties within the same millisecond. A regression covers that boundary. APIs preserve the existing origin checks, request limits, session verification, and private/no-store responses.

## Retry and interruption behavior

Each send binds a stable turn ID and attempt ID to its conversation, question, and scope. Repeating an accepted attempt returns the saved current result; an in-flight replay returns HTTP 202. The backend never redispatches the provider for that replay. A changed payload or reused identifier is rejected.

An explicit retry uses a new attempt ID and keeps the same user/assistant identities. Only the latest failed turn can be retried. A conversation lock and last-turn check reject concurrent or stale-window appends. Completion checks the current attempt and processing state, so an old worker cannot overwrite a retry or recreate deleted history.

The server saves the user message before inference. The interface polls an in-progress reply, including after reload. Requests left processing for more than two minutes become failed and can be explicitly retried. Unconfirmed delivery retries preserve the original identifiers. Unsent drafts remain in the page.

Deleting a conversation during inference removes its history but keeps the active provider concurrency reservation until that worker observes deletion, finishes, or times out. This prevents deletion from bypassing the one-workflow-per-account limit.

## Conversation context and permissions

The model receives at most **six recent complete pairs / 12,000 history characters**, plus the separately bounded current memory context. Prior source numbers are removed from historical assistant text; fresh citations refer only to the current supplied facts. Follow-up retrieval includes a bounded previous user question to retain the topic.

Every saved reply retains exact source identity, owner, version, text hash, grant ID, and expiry for all facts disclosed during retrieval/answering, plus inherited dependencies from selected history. Sources are recorded as immutable snapshot references rather than foreign keys that could disappear and accidentally make a withdrawn dependency look valid.

History assembly checks those references against current permissions and scope. Invalid or mismatched turns are excluded along with dependent later turns. A later independent reply can establish a usable new suffix. Source checks also run before external stages and before saving the answer, preserving the existing in-flight withdrawal protections.

Old replies remain visible as prior disclosures in their owner's private history, with a context-changed notice when applicable. They are excluded from later inference when their dependencies are invalid or saved memory is disabled. Account erasure additionally removes dependent derived replies from other accounts, preserving their original questions. Limits or excluded history produce a notice. Summary generation is now available within a requested answer, with verified quotes and transitive source checks; there is no unattended summary worker or automatic provider retry.

## Memory source lifecycle

Suggestions use the saved user message loaded by the server, with the existing evidence verification and review/edit/confirm flow. Assistant messages and foreign messages cannot be selected as sources. Source links and extraction evidence remain private when a memory is shared.

Deleting a conversation clears its source links and retains saved memories. The deletion dialog explains this behavior. Deleting chat is separate from archiving a memory; confirmed memories remain usable until the owner changes their lifecycle.

## Bounds and verification

The initial bounds are 500 conversations per account, 500 turns per conversation, 30 conversations per list page, and 25 turns per message page. History uses at most 512 inherited dependencies; a stored reply can contain at most 1024 references. Existing inference deadlines and per-stage daily/concurrency budgets remain in force.

**Verified:** TypeScript, **27 unit tests**, production build, and **44 integration scenarios** against `connectedmind_test`. Coverage includes reload/fresh-session persistence, follow-up payloads, replay, concurrent sends, failures, late workers, pagination, source links, deletion, and inherited/uncited permission withdrawal.

A real NVIDIA check created two fictional saved turns. The follow-up correctly returned the conversation-only prototype name **Cedar Lantern**, used one prior pair, reopened the saved chat, and replayed without another call. Seven provider calls were recorded in total; the temporary account was deleted. [Sanitized live report](artifacts/ai-integration-tests/2026-11-08T14-09-47.852Z.json).

Desktop (1440×1000) and mobile (390×844) browser checks verified send, reload, rename, new/reopen, memory capture/source navigation, deletion confirmation/cancel, and mobile navigation. No horizontal mobile overflow or console errors were observed. These browser checks used the loopback mock; the real-model result above is separate. Preview credentials and account were removed, the tab closed, and viewport override reset.

- [Desktop saved chat](artifacts/saved-conversation-desktop.jpg)
- [Mobile conversation](artifacts/saved-conversation-mobile.jpg)
- [Mobile history menu](artifacts/saved-conversation-mobile-menu.jpg)

Run `npm run dev` to use the app. Run `npm run test:ai:integration -- --synthetic --conversations` for the bounded seven-call live fictional-fixture check, or `npm run test:ai:continuity -- --synthetic` for the two-call seeded long-chat check. Current larger-history/concurrency results are in the beta implementation; sustained capacity and broad real-model reliability remain useful next work.
