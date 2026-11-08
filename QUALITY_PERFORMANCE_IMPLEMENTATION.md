# Quality, performance, and memory review

This phase implements the [accepted plan](QUALITY_PERFORMANCE_PLAN.md). The application owns conversations and memory; the configured NVIDIA models behind OpenRouter remain unchanged.

**Daily-use beta update, 9 November:** [older-message summaries](DAILY_USE_BETA_IMPLEMENTATION.md) can add one bounded chat-model request to the prepared-answer pipeline below, retaining the four-call ceiling and 45-second deadline. Server-side memory/summary settings fence active work, and memory-off pauses passage preparation. The original quality phase's results remain historical; see [verification](VERIFICATION.md) for the latest regression and build.

## Search preparation and inference

`GET /api/assistant/index-memories` reports private coverage. Authenticated, same-origin `POST` with a UUID prepares one batch of at most 16 current permitted confirmed memories. Missing version/grant/model/revision/hash-specific cache entries form the pending work. The visible idle browser requests batches, pauses while typing/generating, and waits for its own active batch before chat/extraction. Preparation resumes next session; no unattended service is installed.

Each batch uses at most one provider call and the existing account/global concurrency and daily budget. Session and every batch source are checked before dispatch and before writing. RLS hides late writes after withdrawal. Invalid/unavailable embeddings record only a private status code, failure count, and retry time: exponential 30-second–15-minute backoff, at least five minutes for rate limits. A busy workflow waits at least 15 seconds. `AI_BACKGROUND_INDEXING=false` pauses preparation.

Answers query cached vectors and retain keyword coverage for missing ones. They use at most three external calls (query embedding, optional rerank, chat); disabling reranking leaves at most two. Cold answers never embed passages. Optional retrieval failures retain a valid baseline; source/session/quota checks remain mandatory. The global rerank switch is authoritative. A turn's own rerank choice is immutable through replay/retry.

## Review an overlapping suggestion

Review compares a suggestion against confirmed memories owned by the current account. Normalized wording and token overlap suggest duplicates/related statements; different numbers or negation mark details to inspect. These local hints do not prove a contradiction or find every semantic match. Pending suggestions are not sent for embeddings.

The reviewer sees the frozen existing version and proposed text and chooses keep-new or update-existing. Updating locks both owned rows, checks both versions/statuses, creates one immutable target version, and archives the suggestion in the same transaction. Stale or unavailable targets fail. The target category stays fixed. Source message/evidence is retained privately with the reviewed version and carried through later manual edits. Deleting the source chat clears links while preserving the reviewed memory and evidence. Existing recipient snapshots and vectors stay at their approved version until explicit republication.

## Chat interface and measurement

Saved progress moves through preparation, search, optional relevance check, answer, and save. Model output remains buffered until final session/source checks. Completed replies retain numerical timing metadata and model-call counts; replay returns the same values. Retrieval time includes its query/vector/rerank spans, so nested timings must not be added together. Generation time excludes final persistence and browser/network work. The CLI also records wall time.

Markdown uses `react-markdown`, GFM, and sanitization with raw HTML skipped. Links use the default transform restricted to HTTP(S)/relative URLs; external tabs have `noopener noreferrer`. Remote images render a text placeholder, without image fetches. Code is inert, horizontally scrollable, and copyable. No raw HTML rendering or code execution is added. Primary package guidance: [react-markdown security](https://github.com/remarkjs/react-markdown#security).

Live review exposed otherwise correct replies with incomplete metadata or stray text glued to a citation. The answer instruction now explicitly separates user-facing Markdown from citation bookkeeping. A shared presentation check rejects those observed patterns before persistence/release, with a saved failed/retryable state. The evaluator uses the same check. Closed fenced and inline code examples are excluded from this prose check. This catches specific formatting failures; it does not establish factual correctness or detect every possible stray string.

Chat search matches private titles, user messages, and assistant replies. It uses parameterized literal substring matching, a 120-character query bound, and query-bound timestamp-precise pagination. RLS applies independently to conversations and turns. Large-history full-text indexing is follow-on work.

## Repeatable fictional evaluation

```powershell
npm run test:ai:quality -- --list
npm run test:ai:quality -- --synthetic
# All four cases, with an explicit bounded allowance:
npm run test:ai:quality -- --synthetic --all --max-calls=27
# Focused current-version check:
npm run test:ai:quality -- --synthetic --case=updated-year
```

The runner shares the isolated live-app harness, requires the selected free NVIDIA profile, checks free quota, refuses an occupied preview port, and uses only a temporary fictional account in `connectedmind_test`. It deletes that account and stops its server after completion/failure. There is no automatic retry or paid fallback. Model calls are counted in the database and capped against the planned bound. `--list` makes no model requests.

Cases cover paraphrased recall, missing-detail abstention, a current version superseding an old year, and conversation-only nickname recall. Each runs reranking off then on with prepared memories and separate chats. Default: two cases, at most 11 calls. All four: at most 27. Version 3 reports include the cited fictional text/version/category and presentation checks. Reports under `artifacts/ai-quality-tests` separate invalid model output/incorrect detail from provider unavailability and application failures. `npm run test:ai:quality:review -- <report-filename> ...` adds an offline presentation review to earlier reports without changing them or making API calls. Scoring is a small deterministic rubric, not a comprehensive semantic judge. Fixed execution order, few samples, provider load, and warm caches limit latency conclusions; no p95 or general speedup is claimed.

See [verification](VERIFICATION.md) for observed checks, live outcomes, and browser evidence. The free-model profile remains suitable for the founder-authorized wholly fictional development workflow; real personal-memory hosting is a separate release decision already recorded in the model profile.
