# Verification record

## Daily-use beta — 9 November 2026 (Pakistan time)

Implemented all four requested parts of the [daily-use beta plan](DAILY_USE_BETA_PLAN.md): permission-aware long-chat summaries, settings/export/account erasure, guided onboarding, and broader reliability checks. See [implementation and measured limits](DAILY_USE_BETA_IMPLEMENTATION.md).

- Final `npm run test:integration` passed **70 scenarios** against `connectedmind_test` with loopback model mocks, after the final persistence/source/settings serialization changes. New cases cover a 42-turn chat, bounded/incremental summary reuse and cache pruning, unverifiable-quote fallback, disabling summaries during generation, settings/retry races, uncited ancestor withdrawal, conflicting immutable versions, memory-off indexing, 300 additional memories, two simultaneous accounts and third-account rejection, paged export/isolation/completion/logout, actual onboarding milestones, and password/origin/target/active-work/atomic/late-write account erasure. The earlier focused beta run passed 19 scenarios; the final full run is authoritative.
- Final `npm run check` passed: TypeScript, **41 unit tests**, and the production build including all three account routes. Seven new pure/adapter checks cover history/character/dependency bounds, source fingerprints/scope, exact role-attributed summary evidence, withdrawn dependencies, malformed summaries, and separation of summary quotes from recent chat and canonical memory.
- Additive migration **008_daily_use_beta** applied to both databases; recorded checksums match the unchanged SQL file. It adds private preferences/summaries, export indexes, account-action budgets, and narrowly scoped atomic erasure cleanup. Earlier migrations remain unchanged. The application database has **0 accounts, 0 memories, 0 conversations, 0 turns**; all fictional test data stayed separate.
- A real selected NVIDIA chat-model check over **18 seeded fixture turns** returned **Cedar Meridian**, a name outside the six recent pairs, with memory use off. It used a summary through turn 12, six recent pairs, and exactly **two provider calls** in **19.422s wall time**. Five stored quotes passed exact evidence validation. The temporary account was deleted. [Frozen live report](artifacts/ai-continuity-tests/2026-11-08T20-46-57.426Z.json). This is one continuation over seeded history, not 18 live exchanges or a general reliability estimate; earlier quality/availability failures remain recorded.
- Browser QA at **1440×1000** and **390×844** verified the complete first-chat → explicit memory confirmation → cited new-chat recall flow, completion/dismiss/reopen, settings saved across reload, a completed native NDJSON download, password/literal-confirmation deletion controls, and mobile long-chat summary/timing display with memory off. Final account deletion was exercised through the isolated API suite. The export contained 35 records and an `export_complete` marker with no credential fields. Mobile had no horizontal overflow; fresh-page console logs after the final UI reload contained no warnings/errors. Browser answers used a mock, separate from the real NVIDIA result.
- The QA tab closed, viewport reset, isolated preview stopped, generated visual account/login fixture and its verified test-only Downloads file removed. No listeners remain on 3000/3001. PostgreSQL and Mailpit remain healthy. Keys, saved model choices, and synthetic-development/rerank environment settings were preserved.
- Scanning **16 public build files** and **two new JSON reports** found no configured provider/auth/database secret values; values were never printed. [Machine-readable final verification](artifacts/daily-use-beta-verification.json) records checksums, counts, and evidence paths.

Browser evidence: [desktop onboarding](artifacts/beta-onboarding-desktop.jpg), [mobile onboarding](artifacts/beta-onboarding-mobile.jpg), [desktop settings](artifacts/beta-settings-desktop.jpg), [mobile settings](artifacts/beta-settings-mobile.jpg), [mobile summary and timings](artifacts/beta-continuity-mobile.jpg). Remaining limits include summary information loss/bounded catch-up, per-page export consistency, modest tested concurrency and collection size, real-model availability/accuracy, and production deployment/retention/backup/security/accessibility work.

## Quality, performance, and memory review — 9 November 2026 (Pakistan time)

Implemented all four parts of the [accepted plan](QUALITY_PERFORMANCE_PLAN.md): stage measurements and fictional evaluations, background passage preparation, explicit review of related memories, and daily chat polish. See [implementation and limits](QUALITY_PERFORMANCE_IMPLEMENTATION.md).

- `npm run check` passed: TypeScript, **34 unit tests**, and the production build. Added pure matching, Markdown/URL rendering, numerical timing, evaluation classification, and presentation checks. The provider adapter rejects the two observed malformed-answer patterns; complete inline/fenced code examples remain allowed.
- `npm run test:integration` passed **54 scenarios** in `connectedmind_test` using a synthetic key and loopback mocks. New coverage includes cold keyword fallback without inline passage calls, bounded resumable batches, ready-cache reuse, cache/backoff isolation, failure backoff/recovery, logout during indexing, one-call index admission, per-turn rerank dispatch/counts, saved progress/timing/replay, immutable rerank input, malformed-answer rejection before persistence, frozen/stale/foreign review targets, private reviewed provenance, unchanged shared snapshots/vectors, source-chat deletion, and literal private title/message search with query-bound pagination. All earlier session/sharing/history cases remain passing.
- Migration `007_quality_performance` applied to both databases. Applied earlier migrations were unchanged. Root application aggregates remain **0 accounts, 0 memories, 0 conversations, 0 turns**. No application data was reset; all functional/model/browser fixtures used the separate test database.
- Small real NVIDIA comparisons used only ordinary fictional fixtures. An initial run received **HTTP 502** after three calls. Six subsequent completed samples passed the first factual/source rubric, but answer-text inspection found **two presentation defects**. The frozen reports are retained; the [offline correction](artifacts/ai-quality-tests/review-2026-11-08T19-39-36.965Z.json) records four clean answers and two failures. A clearer answer instruction and shared app/evaluator guard were added. The [focused format comparison](artifacts/ai-quality-tests/2026-11-08T19-38-43.857Z.json) passed both rerank modes in **6.578s / 11.074s**, with six calls. Both saved answers also pass the final app guard offline. In total: **27 actual provider dispatches**, eight completed samples, six clean and two earlier defects under the revised rubric. These small, ordered samples do not establish general latency or reliability. See the [complete quality record](NVIDIA_QUALITY_EVALUATION.md).
- Browser checks at **1440×1000** and **390×844** passed: idle preparation, rerank choice, Markdown headings/lists/tables/code, copy-code success, expandable timing details, message-text search and snippets, rapid search replacement/restoration, explicit update-existing review, fixed target category, and the resulting private memory. No page overflow or captured console warnings/errors. Browser answers used a loopback mock and are separate from real model evidence.
- The QA tab closed, viewport reset, isolated preview stopped, generated visual account and login fixture removed. Ports 3000/3001 have no preview listeners. Provider keys and saved model/settings were preserved.
- Final scan of **16 public build files** and all new quality reports found no configured provider/auth/database secrets. Values were never printed.

Browser evidence: [desktop chat](artifacts/quality-chat-desktop.jpg), [mobile chat](artifacts/quality-chat-mobile.jpg), [desktop review](artifacts/quality-memory-review-desktop.jpg), [mobile review](artifacts/quality-memory-review-mobile.jpg). Remaining work includes broader model-quality/latency evaluation, semantic conflict adjudication, large/long-history testing, unattended indexing if needed, and the existing production release gates.

## Saved conversations and follow-up milestone — 8 November 2026

Implemented private conversation storage, paginated chat history, rename/delete, multi-turn inference, retry/replay, stale-worker recovery, and saved-message links for memory suggestions. All reply source dependencies propagate into descendants, including facts disclosed to retrieval stages but not cited in an answer.

- `npm run check` passed: TypeScript, **27 unit tests**, production build, and all new conversation routes.
- `npm run test:integration` passed **44 scenarios** in `connectedmind_test`. New checks cover ownership/origin isolation, idempotent creation/send/retry, reload/fresh-session persistence, chronological follow-ups, processing replays, concurrent/stale requests, failed/interrupted replies, late workers, timestamp-precise list pagination, message pagination, source links, preserved memories on chat deletion, inherited/uncited expiry, scope changes, and deletion during generation.
- Migration `006_conversations` applied to both databases. Earlier applied migrations were unchanged.
- `npm run test:ai:integration -- --synthetic --conversations` passed using the real NVIDIA models and fixed fictional fixtures. First reply: **19.151 seconds**; follow-up: **10.109 seconds**. The model recalled **Cedar Lantern**, a prototype name stated only in the conversation. Two saved turns reopened, a repeated send replayed without another call, and exactly **seven provider calls** were recorded. The temporary account was deleted. [Sanitized live report](artifacts/ai-integration-tests/2026-11-08T14-09-47.852Z.json).
- Browser checks at **1440×1000** and **390×844** passed: send, reload, rename, new/reopen, persisted extraction status, original-message dialog/navigation, delete confirmation/cancel, and mobile history navigation. No horizontal mobile overflow or captured console warnings/errors. Browser QA used a loopback mock; actual model quality is established only by the separate small live check above.
- Browser tab closed, temporary viewport reset, visual fixture account and generated login file removed, isolated preview stopped. Application records were kept separate from all test fixtures.
- Final scan of **15 public build assets** found no configured provider/auth/database secrets. Application aggregates remain **0 accounts, 0 memories, 0 conversations, 0 turns**; only the additive migration changed the application database.

Evidence and implementation limits: [saved conversations](CONVERSATIONS_IMPLEMENTATION.md), [desktop](artifacts/saved-conversation-desktop.jpg), [mobile](artifacts/saved-conversation-mobile.jpg), [mobile chat menu](artifacts/saved-conversation-mobile-menu.jpg). Remaining work includes broader quality/latency and long-history evaluation, semantic duplicate/conflict review, and the existing production release gates.

## Application embedding and rerank integration — 8 November 2026

Integrated the NVIDIA embedding and rerank clients into the app's answer pipeline. Retrieval uses a viewer/version/grant-specific PostgreSQL vector cache, separate passage/query modes, exact cosine search, semantic/keyword fusion, and bounded optional reranking. Added visible matching/fallback status and a guarded local synthetic-development mode. The workspace enables that mode and reranking for fictional testing; production and non-loopback origins retain deny.

### Final checks

- `npm run check` passed: TypeScript, **22 unit tests**, and production build.
- `npm run test:integration` passed **33 scenarios** using `connectedmind_test` and loopback mocks. Coverage includes cache reuse, selected-person scope, invalid retrieval fallback, private edits versus approved snapshots, archive, expired vectors, withdrawal during embedding/rerank/chat, pending-suggestion exclusion, reviewed text versus private evidence, and per-stage/four-call quota enforcement.
- A regression simulates a vector insert completing after grant withdrawal. The stale row remains RLS-hidden and cannot block the next approved grant. Additive migration `005_embedding_source_identity` follows `004_memory_retrieval`; no applied earlier migration was changed.
- The expanded functional suite resets only generated fixture accounts' query counters between phases, avoiding dependence on crossing a minute boundary. The app's normal 30-query/minute limit remains intact.
- Both retrieval migrations applied to **connectedmind** and **connectedmind_test**. Application aggregates remain **0 accounts, 0 memories, 0 connections, 0 embeddings**; all test accounts/data were isolated from the application database.
- Scanned **15 public build assets** for configured provider/auth/database secrets: none found; secret values were never printed.

### Live real-provider app check

`npm run test:ai:integration -- --synthetic` **passed** using the real selected free NVIDIA models, a temporary fictional account, and two invented memories in `connectedmind_test`. The question was “What software am I building to help plan a garden?”

The app returned HTTP 200 in **10.856 seconds**, `mode: hybrid`, `reranked: true`, two indexed vectors, no fallback notices, and a validated citation to the gardening planner memory. The request tracker recorded exactly **four provider calls**. The rendered app showed the synthetic-development banner and did not expose the key. The runner deleted its account and stopped its isolated server.

Evidence: [sanitized live app report](artifacts/ai-integration-tests/2026-11-08T13-24-53.325Z.json), [integration behavior and configuration](RETRIEVAL_INTEGRATION.md). This verifies one small real-provider app flow, not general model quality, long-run availability, or production readiness. Browser layout checks were not repeated for these small status/banner additions.

## NVIDIA fictional-fixture evaluation — 8 November 2026

The founder explicitly authorized sharing wholly fictional examples during development. Added `--synthetic` to the chat evaluator to permit provider logging only inside that fixture-only CLI, plus a separate fixture-only embedding/rerank checker. The production/application adapter still requires `provider.data_collection: deny`; all **14 unit tests passed** after the changes. Both scripts passed syntax checks. No application code, database records, or saved key/model settings were changed by this evaluation.

All three selected NVIDIA endpoints responded. Ordinary chat grounding/attribution, missing-information abstention, durable memory suggestions with exact evidence, and exclusion of questions/hypotheticals passed across the recorded runs. Embedding output validated at **2048 dimensions**, using separate query/passage requests, and ranked the relevant fixture first. Reranking also put the relevant fixture first. Nine inference requests in total returned HTTP 200 and reported $0 cost; no automatic retry or adversarial fixture was used.

Two checker issues were corrected: recognizing the model's valid “does not include” abstention wording, and recognizing the embedding endpoint's internal `private/openrouter/` model alias. Original reports remain intact; targeted checks passed after the corrections. The rerank sample took approximately 11 seconds, supporting optional use pending quality/latency evaluation.

See [NVIDIA test results and report links](NVIDIA_MODEL_TESTING.md) for exact coverage and commands. These checks do not implement application embedding retrieval or establish production readiness. Full build/integration/browser checks were not repeated for these CLI/documentation changes; the earlier application checkpoint remains below.

## NVIDIA model selection — 8 November 2026

Saved the founder's NVIDIA preference in `.env`: Nemotron 3.5 Super VL (free) for chat and own-message memory suggestions, Nemotron 3 Embed 1B (free) for the future embedding client, and Nemotron 3.5 Rerank 8B (free) for future optional reranking. All non-model environment settings were preserved. The latter two clients remain unimplemented; this is model selection, not retrieval delivery.

Public OpenRouter metadata advertised the expected output modalities and zero-priced token fields for the selected IDs. The older text embedding model was chosen after the newer 3.5 Embed 1B endpoint reported poor availability. See [the NVIDIA profile](NVIDIA_MODEL_PROFILE.md) for the endpoint restrictions and evidence limits. The data-collection restriction was retained; real personal/confidential inputs are not appropriate for these free endpoints under their published terms.

Checks performed: all **14 unit tests passed**, the evaluation script's syntax check passed, and `npm run test:ai:model -- --list` selected the saved NVIDIA chat model plus four ordinary cases with `data_collection: deny` and strict parameter requirements. That command made **zero generation requests**. The special instruction-in-memory fixture is excluded from the default selection. No live NVIDIA success is claimed, and the previous 24-scenario integration result remains the earlier checkpoint rather than a rerun today.

## Free Xing4.0 candidate — 6 November 2026

Ran five live generation attempts using the saved key, synthetic fixtures, and the actual provider adapter with the privacy/output constraints enabled. Two requests produced completions: missing-context abstention passed, while a two-person grounded answer failed schema validation. Three attempts returned rate-limit errors; one explicitly named Phala, with account daily quota still available. Memory extraction and prompt injection evaluation could not be completed. See the [test report and reproduction commands](MODEL_TESTING.md). The configured application model, environment files, and databases were not changed. These results do not establish live-model readiness or replace the earlier mock-backed integration evidence.

## Earlier OpenRouter integration checkpoint — 6 November 2026

Implemented server-side answers and explicit memory extraction. **Live generation is still blocked by model/provider eligibility; it has not been reported as passing.** The founder chose to keep the current model setting until selecting a compatible replacement.

### Final checks

- `npm run check` passed: TypeScript, **14 unit tests**, and the production build, including `/api/assistant/query` and `/api/assistant/suggestions`.
- `npm run test:integration` passed **24 scenarios** against `connectedmind_test`. AI calls used a loopback mock and a synthetic bearer key, never the user's real key.
- Additive migrations `002_ai` and `003_suggestion_category` applied to both databases. The runner checks all numbered migration files; applied `001_application` was unchanged.
- `npm run check:ai -- --key-only` passed: OpenRouter accepted the configured key. The response's account metadata was not printed.
- The full synthetic live-generation check stopped on its first request: the configured `nvidia/nemotron-3.5-super-vl:free` model had no available route for the required privacy/strict-output settings. Its [published model policy](https://openrouter.ai/nvidia/nemotron-3.5-super-vl%3Afree) prohibits personal or confidential inputs. No fallback model or weaker routing policy was selected. No application context was used in this check.
- Scanned production public build assets for the configured OpenRouter, authentication, and database secrets; none were present. No secret values were printed.
- PostgreSQL and Mailpit are healthy. Application database aggregates remain **0 accounts, 0 memories, 0 connections**. Test users remain isolated in the test database.
- Preview servers stopped, ports 3000/3001 have no listeners, temporary synthetic login fixture removed, browser tab closed, viewport override reset. Docker services remain running.

The expanded integration checks verify:

1. Provider requests contain only the requesting account's confirmed memories and exact approved incoming snapshots, without private historical edits, unshared memories, or internal database IDs.
2. Responses identify validated source IDs and versions. Replayed request IDs do not cause another provider call.
3. Extraction receives only the user's chosen message. Suggestions preserve verbatim evidence, remain excluded from context/sharing until confirmation, allow text/category correction, and stay private after confirmation until explicitly published. Private extraction evidence is absent from a published snapshot. Direct SQL cannot reclassify a confirmed memory.
4. Unsupported citations and invented evidence fail without saving candidates. An upstream authentication error does not invalidate the workspace session or expose provider error text.
5. Revocation and expiry during a held provider request discard the whole buffered answer. Concurrent calls from the same account are rejected before another provider request.
6. Session revocation during generation blocks delivery. AI activity omits questions; request tracking contains metadata rather than prompts/answers. A shared daily allowance is enforced.

The original 17 account/sharing scenarios continue to pass. The added seven AI scenarios bring the total to 24. Unit tests also cover bounded context/response size, malformed/truncated output, model configuration, and refusal to send a real key to a mock URL. Run the integration suite and `check` sequentially: Next dev regenerates the test type files included by TypeScript, so concurrent execution can race over those files.

### Browser checks

Used a synthetic account in `connectedmind_test` and an explicitly mocked AI provider (`test/ui-preview`):

- Signed in, sent a message, and verified a source-labelled answer and the extraction action.
- Extracted a private suggestion, opened its original evidence, corrected the category, and confirmed it. The browser check caught and resolved the missing category edit/save wiring.
- Reloaded and verified the saved workflow through the workspace and activity view; the corrected category also passed the database-backed integration test.
- Checked desktop at 1440 × 1000 and mobile at 390 × 844. The mobile sourced answer had no horizontal overflow.
- Verified sign-out and cleaned up the test session/preview processes.

Saved evidence uses a **mock provider**, not a successful NVIDIA response:

- [Sourced answer, desktop](artifacts/connectedmind-ai-desktop.jpg)
- [Sourced answer, mobile](artifacts/connectedmind-ai-mobile.jpg)
- [Private confirmed memory, mobile](artifacts/connectedmind-ai-memory-mobile.jpg)

### Remaining limits

Choose a compatible model, then rerun the two synthetic live-generation checks and evaluate real-model grounding, attribution, prompt injection, extraction quality, abstention, latency, and cost. Mocked output verifies application behavior, not model quality. Valid references do not establish that every generated claim is supported.

Each message uses fresh context, with a keyword-ranked cap of 12 facts / 12,000 text characters; no embeddings or prior conversation history are sent. Extraction is an explicit user action, with at most three suggestions. A default 20-attempt daily allowance and concurrency limits are application controls, not a currency spending guarantee. Configure a provider key spending limit separately. Questions and AI answers remain page-local; confirmed/suggested memory text and a short private evidence excerpt persist in the database. Request IDs, hashes, kind, state, and timestamps also persist.

Permission checks are point-in-time checks, including a check after generation. Once input has reached OpenRouter/provider processing, withdrawal cannot recall it. Old visible answers are previous disclosures. The required routing preference does not guarantee zero retention. Production deployment, external email, account deletion/retention, backup/restore, load testing, comprehensive security/accessibility review, selected-text import, and external assistant connections remain outside this verified scope.

---

## Earlier local backend checkpoint — 6 November 2026

The authenticated workspace uses the Docker database. The design preview remains separate at `/preview`.

### Final automated checks

- TypeScript passed.
- All seven unit tests passed: the six preview permission/version scenarios and safe authentication return paths.
- Production build passed, including every authenticated page and API route.
- All **17 integration scenarios** passed using real HTTP requests, Better Auth sessions, local email, and PostgreSQL on the separate `connectedmind_test` database.
- PostgreSQL and Mailpit were healthy. pgvector extension version is 0.8.7.
- Confirmed both runtime roles have `rolsuper=false` and `rolbypassrls=false`.
- Confirmed the application database contains **zero accounts, memories, and connections** after automated and browser testing. No synthetic fixture was inserted there.

The integration suite verifies:

1. Signed-out reads and cross-origin writes are denied.
2. Unverified accounts cannot open a workspace.
3. Verified accounts start independently, without seeded demo data. Test cookies use a separate namespace.
4. Forged owner fields, missing origins, oversized bodies, and unsupported content types are rejected.
5. Other users cannot read or modify private memories.
6. Invitations are bound to the invited verified email and cannot be replayed. Acceptance shares nothing automatically.
7. Self-invitation and expired invitation acceptance fail.
8. Only the exact approved memory snapshot reaches its named recipient; private source metadata and unshared facts stay absent.
9. Concurrent publication using the same revision allows one commit and returns a conflict for the other.
10. Private edits leave the previous shared version intact; stale edits, stale sharing versions, and unsupported expiry values fail.
11. Explicit publication advances the visible version. Revocation blocks a fresh request, and a stale window cannot re-publish it.
12. Expired grants are excluded from fresh requests.
13. Archiving withdraws the memory.
14. Direct SQL with the runtime role enforces owner isolation, credential/application schema separation, and immutable old versions.
15. Disconnecting stops sharing in both directions. Access events omit private questions.
16. Concurrent private edits cannot overwrite the same version.
17. Password reset revokes previous sessions. New sign-in retains private data, and sign-out removes access.

The suite leaves synthetic accounts in its isolated database for diagnosis; it does not reset or drop the application database. No credentials or email tokens were printed. Development request logging is disabled so verification/reset tokens are not included in normal request logs.

### Browser verification

Used synthetic data in the isolated database and a separate local server on port 3001:

- Signed in through the real form and opened the authenticated workspace.
- Added a private memory, waited for save completion, reloaded, and verified persistence.
- Edited a memory and verified the resulting private version through live context retrieval.
- Checked mobile navigation and the live Memory screen.
- Verified clear context-only labels and the absence of generated AI advice.
- Verified sign-out returns to the sign-in page.
- Checked authentication at 1440 × 1000 and 390 × 844, and checked the live mobile view for horizontal overflow. None was observed.
- No console warnings or errors were captured in the final live source-view check.
- Reset viewport overrides, closed the test tab, removed the temporary fixture credential file, and stopped the owned preview servers. Docker services remain running. Start the app again with `npm run dev`.

Saved views:

- [Account entry, desktop](artifacts/connectedmind-auth-desktop.png)
- [Account entry, mobile](artifacts/connectedmind-auth-mobile.png)
- [Live context retrieval, desktop](artifacts/connectedmind-live-assistant-desktop.png)
- [Live memory, desktop](artifacts/connectedmind-live-memory-desktop.png)
- [Live memory, mobile](artifacts/connectedmind-live-memory-mobile.png)

### Scope of evidence

These checks establish the tested local behaviors. They are not a production security assessment, load test, backup/restore test, or accessibility audit. There is no external email delivery, model generation, conversational extraction, embedding retrieval, original transcript/file storage, or external assistant connection. Memories can be archived; account deletion and retention are future work. An interrupted create request is not idempotent. Previously disclosed facts remain prior disclosures; requests already authorized/in flight can finish, and old visible replies are not erased.

The current context endpoint returns up to 30 approved facts in the selected scope. It does not semantically rank them against the question and does not feed prior replies into fresh requests. Server-side permission checks and database policies use a trusted verified actor setting; a compromised application server is outside this test boundary.

---

## Earlier design verification — historical

Verified on 4 November 2026.

## Automated checks

- TypeScript: passed.
- Six preview-model tests: passed.
- Next.js production build: passed.
- Dependency installation reported zero known vulnerabilities at setup time.
- Docker Compose definition: parsed successfully using example environment values. No database was started.

## Browser checks

- Local application returned HTTP 200.
- Checked the desktop breakpoint at 1440 × 1000 and the mobile breakpoint at 390 × 844.
- Mobile memory view had no horizontal page overflow; navigation opened and closed correctly.
- Edited the shared goals memory. The edit remained private, while the recipient still saw version 1.
- Published the update and switched to the recipient's sample account. A fresh sample reply used version 2.
- Confirmed the unshared Northstar example was absent from the recipient's conversation.
- Withdrew sharing and asked a fresh question. The sample reply reported no approved context, and the received-context count was zero.
- Restored initial sample data for the user to explore.
- No browser console warnings or errors were captured in the final desktop check.
- Reset the temporary viewport override and retained the preview tab as a deliverable.

## Saved views

- [Assistant desktop](artifacts/connectedmind-assistant-desktop.jpg)
- [People desktop](artifacts/connectedmind-people-desktop.jpg)
- [Sharing dialog](artifacts/connectedmind-sharing-desktop.jpg)
- [Memory mobile](artifacts/connectedmind-memory-mobile.jpg)

## Boundaries

The app is an interactive design prototype. All account switching, versioning and access checks run over sample data in the browser. These tests do not establish authenticated isolation or production security.

Real account authentication, database-backed application persistence, memory extraction, AI generation, outbound email and external assistant integration remain unimplemented. Docker Desktop's Linux engine was not running during the setup check. The provided PostgreSQL/pgvector container is configured but has not been started or connected to the UI.
