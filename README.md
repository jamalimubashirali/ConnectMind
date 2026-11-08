# ConnectedMind

A local implementation of ConnectedMind: an AI chat application with its own persistent personal memory, OpenRouter model inference, and permission-controlled context sharing between trusted accounts. Users create memory through conversations inside this application. See the founder-confirmed [product scope](PRODUCT_SCOPE.md).

## Start the application

Requires Node.js 22.13 or newer, npm, and Docker Desktop with the Linux engine running.

```powershell
npm install
npm run setup:local
npm run db:up
npm run db:migrate
npm run dev
```

Open [ConnectedMind](http://127.0.0.1:3000). Use this exact origin, including 127.0.0.1. Generated configuration is already present in this workspace. `setup:local` preserves an existing `.env.local`; it never replaces existing credentials. `.env.example` documents required settings.

Create an account, open [the local inbox](http://127.0.0.1:18025), and click its verification link. Passwords require at least 12 characters. There is no default application account or password.

Verification, invitation, and password-reset messages are captured by Mailpit on this computer. External delivery is not enabled. Synthetic `@example.test` emails from verification tests may appear in that inbox.

## Try the real sharing loop

1. Create and verify two accounts with different email addresses. Use separate browser profiles or sign out between them.
2. In the first account, add a private memory under **Memory**.
3. In **People**, invite the second email address. Open its invitation from Mailpit while signed in as that verified address, then explicitly accept.
4. Return to the owner and choose **Manage what you share**. Review the full text and version, select an expiry, and publish.
5. In the recipient account, request context in **Your assistant**. Only the owner's approved snapshot is available alongside the recipient's own memories.
6. Edit the owner's memory. The recipient continues receiving the approved version until a new sharing update is published.
7. Stop sharing or end the connection. Fresh context requests exclude withdrawn material. **Activity** records retrieval without storing the recipient's question.

With a compatible OpenRouter model configured, the assistant uses the current message, bounded recent conversation turns, optional private summaries of older turns, and approved memory context. Conversations are private and survive reload or sign-in. Sources show exact versions; changed/withdrawn dependencies are excluded from later model history and summaries. Without provider configuration, the app retrieves context only. Previously displayed information remains a prior disclosure.

## Enable and test AI

Set these **server-only** variables in `.env.local` or `.env` and restart the app:

```dotenv
OPENROUTER_API_KEY=your_key
OPENROUTER_MODEL=your_compatible_model_id
AI_DAILY_REQUEST_LIMIT=20
```

Next.js loads `.env.local` before `.env`; the CLI scripts use the same precedence. Keep both files private. Never add `NEXT_PUBLIC_` to a provider key. The browser receives configuration status and the model name, never the key. `OpenRouter configured` means settings are present; it does not certify provider availability.

The chat model must support strict JSON schema output. Provider collection defaults to `data_collection: deny`; production always retains that policy. The explicit synthetic-development flag described below permits collection only in development on an exact loopback origin. Models never switch automatically. A routing preference is not a zero-retention guarantee: OpenRouter and its provider process submitted content under their policies.

**Current integration, 8 November 2026:** all three selected NVIDIA models are connected: `nvidia/nemotron-3.5-super-vl:free` for chat/suggestions, `nvidia/nemotron-3-embed-1b:free` for memory/query embeddings, and optional `nvidia/nemotron-3.5-rerank-8b:free` for reranking. The founder approved wholly fictional development data; this workspace enables `CONNECTEDMIND_SYNTHETIC_DATA=true` and `AI_RERANK_ENABLED=true`. Use `npm run dev` on the configured loopback origin and check the visible synthetic-development banner. Production ignores the synthetic allowance. See [retrieval integration](RETRIEVAL_INTEGRATION.md) and the [selected profile](NVIDIA_MODEL_PROFILE.md).

```powershell
# Authenticate the key without generating text or printing account metadata:
npm run check:ai -- --key-only
# After choosing a compatible model, run two small synthetic generation checks:
npm run check:ai
# Preview the configured free chat model's ordinary evaluation cases (no API calls):
npm run test:ai:model -- --list
# Allow logging of the runner's fixed fictional fixtures; no application data:
npm run test:ai:model -- --synthetic
# Check the selected embedding and rerank models with fixed fictional examples:
npm run test:ai:retrieval -- --synthetic
# One complete app answer using the real models and a fixed test-database fixture:
npm run test:ai:integration -- --synthetic
# Preview quality cases and request bounds without making model calls:
npm run test:ai:quality -- --list
# Compare ordinary fictional recall and missing-detail questions, rerank off/on:
npm run test:ai:quality -- --synthetic
# Recall an early fictional detail through a long-chat summary (at most two calls):
npm run test:ai:continuity -- --synthetic
```

The current [NVIDIA evaluation](NVIDIA_MODEL_TESTING.md) records passing ordinary chat/memory behavior, native 2048-dimensional embeddings with relevant retrieval, and a relevant rerank result. The rerank sample took approximately 11 seconds, so reranking remains optional. The earlier [Xing4.0 evaluation](MODEL_TESTING.md) remains historical. Live evaluators use only fixed fictional fixtures, make bounded calls without automatic retries, and never change the saved model setting. Without `--synthetic`, the chat runner keeps the app's deny policy; `check:ai` also keeps that policy.

Ask in **Your assistant** to receive an answer with validated source references. Select **Find memories in this message** under one of your messages to extract up to three private suggestions. In **Memory → Needs review**, inspect the evidence, correct the text/category, then confirm or dismiss. Only confirmed memories enter context. Confirmation never shares a memory; publish it separately in **People**. Extraction uses only the chosen message, never a connection's context or the assistant's answer.

**Your chats** lists saved conversations. Start a new chat, reopen one, rename it, or delete it. A failed reply keeps its user message and can be explicitly retried. Repeating an accepted send returns its saved result without another model call. Memory review can open the original saved user message. Deleting a chat retains saved memories and clears their source links. See [saved conversations](CONVERSATIONS_IMPLEMENTATION.md) for limits and retry/history behavior.

Search **Your chats** by title or message text. Replies support Markdown, tables, and copyable code, with raw HTML and remote images suppressed. Generation progress and expandable response details show the current stage and numerical timings. The extra relevance checkbox controls reranking for each new message when enabled on the server.

Memory review compares suggestions with related confirmed memories in your own account. Choose **Keep as new memory** or explicitly **Update existing memory** after reviewing both statements. Different numbers/negation are hints to inspect; no automatic merge or truth decision occurs. An update creates a new private version and retains its source evidence. Existing shared copies keep their approved version.

AI calls have a shared UTC daily allowance (default 20 calls), at most one answer/extraction/index workflow in flight per account and two across the installation, bounded context/output, a 45-second overall answer deadline, and no automatic answer retry. A prepared answer uses query embedding, optional rerank, and chat, plus at most one older-message summary: **four calls maximum**. Disabling reranking removes one call; disabling saved memory removes embedding/reranking. Passage preparation is a separate one-call batch; extraction remains one call. The first call is reserved at claim time; each additional stage is charged before dispatch, including failed attempts. Standalone CLI API checks use a separate allowance; isolated live checks use only the test database's budget. Provider/credit/limit failures preserve the session.

Memory retrieval uses a viewer/version/grant-specific pgvector cache and semantic/keyword fusion. While the workspace is open, visible, and idle, it prepares at most 16 missing confirmed memories per batch, with backoff after failures. Answers never generate passage vectors inline; keyword search still covers unprepared memories. Work resumes on reopening the app. Set `AI_BACKGROUND_INDEXING=false` to pause new preparation. Reranking is bounded and optional; set `AI_RERANK_ENABLED=false` to remove its extra latency globally. Withdrawing a share blocks future vector access as well as chat context. See [retrieval behavior](RETRIEVAL_INTEGRATION.md) and the [quality/performance implementation](QUALITY_PERFORMANCE_IMPLEMENTATION.md).

## First use and data controls

The getting-started guide walks through a first chat, explicit review of a memory from your own message, and cited recall in a new conversation. Progress is saved; dismiss it or reopen it in **Settings & data**.

Settings can disable saved-memory use or older-message summaries. Memory-off answers exclude memory-dependent history and pause indexing while retaining stored memories for review. Turning summaries off removes their stored copies. Long chats otherwise use selected, verified exact quotes from older eligible turns alongside six recent pairs; useful detail can still be omitted.

**Download my data** exports chats, memory versions, settings, and owned sharing records as NDJSON. A final `export_complete` record confirms completion; concurrent edits can affect later pages. **Review account deletion** requires your password and `DELETE MY ACCOUNT`, then atomically erases account data and controlled derived copies. Earlier downloads, external disclosures, development email, and backups have separate retention. See [behavior, bounds, and evidence](DAILY_USE_BETA_IMPLEMENTATION.md).

## Sample design

[The sample preview](http://127.0.0.1:3000/preview) preserves the original browser-local experience with Mubashir, Ahmed, and Sara. Its account switch is a design tool. Its sample data and scripted replies are separate from authenticated accounts. Real workspaces start empty and do not read or write this demo's localStorage.

## Services and configuration

| Service | Local address | Purpose |
| --- | --- | --- |
| Next.js | 127.0.0.1:3000 | Application and HTTP APIs |
| PostgreSQL 17 / pgvector | 127.0.0.1:15436 | Durable identity and application data |
| Mailpit SMTP | 127.0.0.1:11025 | Capture development emails |
| Mailpit inbox | 127.0.0.1:18025 | View captured emails |

Docker images are pinned to `pgvector/pgvector:0.8.7-pg17` and `axllent/mailpit:v1.27.4`. Both services use project-scoped named volumes and loopback port bindings. pgvector stores 2048-dimensional memory embeddings and performs exact cosine search over permitted rows.

```powershell
npm run db:status
npm run db:down
```

`db:down` stops services without deleting volumes. Run `db:up` to resume. Migrations are explicit and repeatable. The runner applies numbered SQL files in order, verifies their checksums, and never reapplies them on app startup. Add a new migration for a schema change; do not edit an applied file.

The migration script uses `DATABASE_ADMIN_URL`. Ordinary application requests use `DATABASE_URL` with the `connectedmind_app` role; Better Auth uses `AUTH_DATABASE_URL` with `connectedmind_auth`. Runtime roles cannot read each other's schemas. The admin connection is not used by web request handlers. Keep `.env.local` private and out of Git.

## Validation

```powershell
npm run db:migrate:test
npm run test:integration
npm run check
```

`check` runs TypeScript, 41 unit tests, and a production build. The 70 integration scenarios use a separate app server on port 3001 and only `connectedmind_test`. They cover sessions, database policies, sharing/version changes, vector retrieval, call limits, saved chat history, follow-ups, replay/retry, pagination, source links, inherited permission withdrawal, background indexing/backoff, private search, frozen memory review, timing/progress, malformed-answer rejection, long-chat summaries, account settings/export/deletion, onboarding, larger collections, and simultaneous accounts through loopback mocks. They never use the real provider key. Test cookies have a separate namespace. Generated fixtures' query counters and the isolated mock daily counter are reset for repeatability; application/provider limits stay unchanged. Run integration tests and `check` sequentially because Next dev regenerates TypeScript files in `.next-test`.

For one real NVIDIA saved-conversation/follow-up check with fixed fictional fixtures, run `npm run test:ai:integration -- --synthetic --conversations` (at most seven provider calls). It checks a conversation-only prototype name, saved turns, and no-call replay, then deletes its temporary test account. Do not run it while another preview uses port 3001.

For optional isolated visual QA, run `node scripts/dev-test.mjs --mock-ai` after the test migration. Its generated fixture is synthetic, confined to the test database, and written to an ignored `.cache` file. The mock does not evaluate real model quality. Stop it after use and remove that fixture file. It is not a user account setup method.

See [verification evidence](VERIFICATION.md) for the checked behaviors and limits.

## Implemented boundaries

- Verified email/password accounts, database-backed HTTP-only sessions, sign-out, and password reset that revokes earlier sessions.
- Independent private memories with immutable historical versions.
- Expiring, single-use invitations bound to the invited verified email. Accepting a connection shares no memories.
- Named-recipient grants containing only approved text, category, version, and expiry. Private source rows are not exposed to recipients.
- Transactional publication and withdrawal, database row-level policies, and stale version/revision checks.
- Archiving withdraws that memory. Disconnecting withdraws sharing in both directions.
- Current permission checks for fresh retrieval, no application response caching, disabled development request logs to avoid token-bearing URLs, bounded JSON requests, origin checks, and local development rate limits.
- A minimal activity trail that omits questions and conversation text. Private chat messages are stored separately in the conversation tables; authenticated chats do not use localStorage.
- OpenRouter structured answers with source validation, bounded hybrid memory context (up to 12 facts / 12,000 text characters), and session/permission rechecks before saving/returning a buffered answer. Changed, expired, or withdrawn sources discard the answer. Already-transmitted provider input cannot be recalled.
- Private saved conversations, immutable user messages, stable reply identities, safe retry/replay, bounded follow-up history, and transitive source dependencies. Chat deletion preserves saved memories while clearing original-message links.
- Explicit extraction from the user's own message, verbatim evidence, private review, editable suggestion categories, confirmation, duplicate request protection, and a shared request budget. AI tracking stores metadata only; saved suggestions retain their text and a short private evidence excerpt.

This is the local backend foundation. Before a real-data pilot, finish the remaining release gates: production deployment/proxy settings, email delivery, retention and restore behavior, backups, encryption/key handling, abuse controls, and a broader security/accessibility review. Account erasure is implemented and tested locally; production backups/email require their own lifecycle policies. HTTP and the shared loopback IP rate-limit key are deliberately limited to local development. The app uses a trusted server identity to set the transaction's RLS actor; database policies are defense in depth, not protection against a compromised server. Refreshing or retrying an interrupted create request can create a second memory; API idempotency is pending.

The chat/memory foundation, [quality/performance phase](QUALITY_PERFORMANCE_IMPLEMENTATION.md), and [daily-use beta phase](DAILY_USE_BETA_IMPLEMENTATION.md) are implemented. Useful next work is sustained capacity and broader model/retrieval evaluation, semantic conflict adjudication, and the release gates above. The [quality report](NVIDIA_QUALITY_EVALUATION.md) retains observed model failures as well as passing samples. Other providers' saved-memory imports remain optional later features. Citations identify a source/version but do not prove every generated claim is supported.

## Project context

- [Founder-confirmed product scope](PRODUCT_SCOPE.md)
- [Selected NVIDIA model profile](NVIDIA_MODEL_PROFILE.md)
- [NVIDIA synthetic test results](NVIDIA_MODEL_TESTING.md)
- [Memory retrieval integration](RETRIEVAL_INTEGRATION.md)
- [Saved conversations and follow-up implementation](CONVERSATIONS_IMPLEMENTATION.md)
- [Quality, performance, and review implementation](QUALITY_PERFORMANCE_IMPLEMENTATION.md)
- [Daily-use beta: summaries, settings, data controls, and onboarding](DAILY_USE_BETA_IMPLEMENTATION.md)
- [Paired NVIDIA quality evaluation](NVIDIA_QUALITY_EVALUATION.md)
- [OpenRouter embedding and reranker shortlist](RETRIEVAL_MODELS.md)
- [Design specification](DESIGN_SPEC.md)
- [Phase 1 feasibility plan](PHASE_1_PLAN.md)
- [Critical review](CRITICAL_REVIEW.md)
- [Risk register](RISK_REGISTER.md)
- [Recovered project context](PROJECT_CONTEXT.md)
