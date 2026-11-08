# Daily-use beta implementation

Implemented **9 November 2026 (Pakistan time)** from the [accepted four-part plan](DAILY_USE_BETA_PLAN.md). ConnectedMind continues to own its chats, canonical memories, and permissions. The saved NVIDIA/OpenRouter model profile and keys are unchanged.

## Long-chat continuity

The assistant can combine the latest **six complete turn pairs / 12,000 history characters** with a private summary of older eligible turns in that conversation. Summaries contain selected **exact quotes**, each tagged with the original turn and user/assistant role. They are separate from cross-conversation personal memory. Assistant quotes do not become independent evidence of a personal fact.

One incremental summary request processes at most **16 older pairs / 18,000 input text characters**, including prior notes. The result has at most **eight quotes of 240 characters**, serialized within 4,000 characters. Each quote must occur verbatim in its attributed source or previously verified note. Source fingerprints cover the original prefix, attempt IDs, scope, text, and dependencies. A cached summary must still match that prefix and current permissions. Advancing a prefix removes its older cached summaries.

Summaries inherit every dependency of the material disclosed to summarization, including uncited and previously inherited memory sources. The combined recent/summary dependency budget is 512. Private-memory version changes and shared withdrawal, expiry, disconnection, or account deletion cannot re-enter fresh model context through a summary. A broken/failed/ineligible turn ends the usable earlier suffix. Historical source numbers are removed; fresh citations refer only to currently supplied memory facts.

Summary work uses the configured chat model, the same session/source checks, the **45-second answer deadline**, and the existing **four-call workflow ceiling**. A prepared memory-enabled answer can use summary + query embedding + optional rerank + chat. With memory off, an eligible conversation-only summary and chat need at most two calls. No passage embedding occurs inline. Numerical response details show summary time inside preparation time, rather than adding it twice.

An ordinary summary-model failure falls back to a valid previous summary and/or recent messages, with a notice. Source/session/settings changes, stale attempts, and quota failures stop the workflow. Summary selection is lossy: exact quotes avoid invented paraphrases but cannot preserve every detail. Large pre-existing backlogs advance in bounded batches, and omitted history is reported. There is no unattended summarizer or automatic retry.

## Settings and data controls

**Settings & data** is available from navigation and the account menu. Preferences are stored per account with stale-write revisions. A separate context revision changes when memory or summary use changes; in-flight context work must match it before another external stage and before persistence/release. Retrying a failed reply snapshots the current settings.

- **Use saved memories:** turning it off excludes personal/shared memories, memory-dependent history and summaries, query embedding/reranking, and background passage preparation from new answers. Stored canonical memories remain available for explicit review/editing. Sharing controls remain separate in People.
- **Use conversation summaries:** turning it off deletes the account's stored summaries and uses eligible recent messages only.
- **Show getting-started guide:** reopens the persisted guide and returns to the assistant.

`PATCH /api/account/preferences` accepts only the expected revision and these choices. The client cannot set onboarding milestones. SQL row policies restrict preferences and summaries to their owner; summary reads/inserts additionally require current source dependencies and settings.

### Export

`GET /api/account/export` downloads private, no-store **NDJSON**. The manifest states a creation cutoff and consistency limits; a final `export_complete` record and counts are required to establish a complete download. The export includes account metadata, settings/milestones, owned memories (including archived ones), immutable versions, chats/replies, currently eligible summaries, connection records, outgoing published shares/invitations, own activity, and AI usage metadata.

Fields are explicitly selected. Passwords, sessions, provider/database keys, invitation tokens/hashes, query vectors, input hashes, and other accounts' private memory rows are excluded. Previously received reply content is part of the account's own saved chat history, subject to account-erasure cleanup.

The generator reads **50 rows per page**, releases each transaction before yielding, respects backpressure/cancellation, and rechecks the authenticated session before and after each page. Logout interrupts the download. Exports have a five-minute bound and three starts per account per hour. This is a paged export, not a database snapshot: concurrent edits or deletion may affect later records. Interrupted files without a completion record should be discarded and downloaded again.

### Account erasure

`POST /api/account/delete` requires a verified active session, same-origin request, current password, and the exact confirmation **DELETE MY ACCOUNT**. Only that session's account can be targeted. Five attempts per hour are allowed. The normal generic authentication delete endpoint remains disabled.

The identity role performs one atomic identity deletion. A narrowly scoped security-definer trigger removes application-owned data through cascades, clears verification/invitation records, removes dependent summaries in other accounts, and redacts their derived assistant replies. Those other accounts retain their original user questions and unrelated data. Owned memories/versions, conversations/attempts, preferences, shares, vectors, usage records, and identity sessions are removed together. Existing cookies no longer authenticate.

Deletion refuses a bounded active AI workflow in the account. Short transactions for context claims/final writes, memory/sharing mutations, settings, and erasure share a database advisory lock; no lock is held during a model request. Final source/settings checks prevent late workers from recreating a withdrawn or erased dependency. This serialization is a local correctness measure, not evidence of high write throughput under production load.

Deletion covers data controlled by this application. It cannot recall previous downloads or provider disclosures; captured development email and backups have separate retention. Production retention, restore tombstones, SMTP delivery, and deployment operations remain release work.

## Guided onboarding

The guide records three real operations on the server: a completed chat, explicit confirmation/review of a memory originating in an owned message, and a cited recall of that memory from a different conversation. Same-chat answers, memory-off answers, and client-supplied milestones cannot complete recall. A still-confirmed reviewed target remains pinned so later unrelated reviews do not move the goal. Deleting the original chat preserves the canonical memory and still permits later cross-chat recall.

The fictional first-message example fills the composer without sending. The review step uses the existing explicit extraction/review flow. The recall step opens a fresh chat with a question, without copying the answer into it. Progress survives refresh/sign-in; dismissing/reopening the guide does not reset milestones. This version guides the text-chat loop; it does not add external-provider memory access.

## Verification and measured limits

Final verification passed **41 unit tests, 70 API scenarios, TypeScript, and the production build**. Migration 008 is applied with matching checksums in both databases. Desktop/mobile browser QA covered onboarding, persisted choices, completed export, deletion gating, and summary details; generated visual/live accounts were removed. Application record counts remain zero. [Machine-readable verification](artifacts/daily-use-beta-verification.json) and [browser evidence](VERIFICATION.md) record the final checks.

The expanded suite uses ordinary fictional data and loopback model mocks in **connectedmind_test**. It covers long histories and bounded incremental summaries, invalid evidence/fallback, source withdrawal during summary generation, settings races and retry snapshots, conflicting immutable versions, 300 additional memories and partial indexing, two simultaneous account workflows with a third denied, paged export isolation/completion/logout, onboarding transitions, and password/origin/target/active-work/atomic/late-write erasure cases. Existing sharing/session/retrieval/retry cases remain part of the full regression.

One separate real NVIDIA check seeded **18 fixture turns**, kept memory use off, and asked for a name present only near the start. It returned **Cedar Meridian**, using a summary through turn 12 plus six recent pairs. Exactly **two provider calls** completed in **19.422 seconds wall time**; server preparation was 9.495s, including 9.332s summarization, and chat 5.871s. All five saved notes were literal verified quotes. The temporary account was deleted. [Frozen report](artifacts/ai-continuity-tests/2026-11-08T20-46-57.426Z.json).

This was one continuation over seeded history, not 18 live exchanges or a general model-reliability estimate. Earlier model availability/format failures remain recorded in the [quality evaluation](NVIDIA_QUALITY_EVALUATION.md). The mock suite establishes application behavior under the tested schedules, not real-model factual accuracy, arbitrary scale, or production readiness.

Reproduction:

```powershell
npm run db:migrate:test
npm run test:integration
npm run check
# Inspect the bounded two-call live case without dispatching:
npm run test:ai:continuity -- --list
# Optional, only with the approved fictional development configuration:
npm run test:ai:continuity -- --synthetic
```

Run suites sequentially because Next dev regenerates test-build types. Do not occupy port 3001 with another preview. A focused local beta regression is available through `npm run test:integration -- --beta-only`. `node scripts/dev-test.mjs --mock-ai --onboarding --long-chat` provides a disposable visual fixture in the separate test database; its ignored credentials and generated account must be cleaned up afterward.

See the [verification record](VERIFICATION.md) for final test counts, migration/build outcomes, browser evidence, and cleanup. Broader sustained-load tests, search/index performance at the configured collection limits, model availability/retention choices, production backups/restore, and accessibility/security review remain separate work.
