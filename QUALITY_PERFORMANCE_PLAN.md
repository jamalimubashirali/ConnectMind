# Quality, speed, and memory reliability

Accepted for implementation **8 November 2026** after the founder requested a plan and implementation of the next phase. This builds on saved conversations and NVIDIA retrieval; ownership, review, and sharing boundaries remain unchanged.

**Implemented 9 November 2026 (Pakistan time).** All four parts are delivered. See [implementation](QUALITY_PERFORMANCE_IMPLEMENTATION.md), [observed model outcomes](NVIDIA_QUALITY_EVALUATION.md), and [verification](VERIFICATION.md). The small live evaluation found output defects and variable latency; completion of this phase does not establish model or production readiness.

## Delivery order

| Part | Deliverable | Acceptance |
| --- | --- | --- |
| 1. Measure quality and time | Repeatable ordinary fictional scenarios, source/citation checks, per-stage durations, and bounded live rerank comparisons | Reports separate quality failures from provider availability; timings contain no prompts or credentials |
| 2. Remove indexing from answers | Authenticated background passage batches while the workspace is open; reuse version/grant-specific vectors; retain keyword coverage | Answers never generate missing passage vectors inline; indexing respects session, permissions, budgets, expiry, and backoff |
| 3. Review related memories | Local related/duplicate/detail-change hints, side-by-side review, explicit update-existing or keep-new choice | No automatic merge; stale/foreign targets fail; updates remain private until sharing is republished |
| 4. Polish daily chat | Safe Markdown/code blocks, copy-code control, title/message search, visible generation progress and timing details | No executable HTML or remote-image loading; search remains owner-scoped; no partial answer bypasses final permission checks |

## Implementation decisions

- Use the existing PostgreSQL cache as the durable record of indexing progress. Missing permitted current vectors form the pending work. A small authenticated endpoint processes one batch; the browser requests more only while idle and visible. Work resumes next session. A persistent unattended worker is outside this iteration.
- Keep the existing single-workflow account limit and shared daily allowance. The interface waits for its own index request before sending a chat; it pauses preparation while typing or generating. Failed preparation uses bounded backoff and never retries in a tight loop.
- Make reranking a per-turn choice under the server's configured model, retaining the global off switch. Compare it against the same fictional retrieval scenarios before deciding its default for broader use.
- Suggest related memories with deterministic local text/detail matching. Different dates, numbers, or negation are review hints, not proof that facts contradict. Human review chooses the final text; confirmed memory is never silently overwritten.
- Preserve the original source message/evidence for a reviewed update in the new immutable memory version. Recipient snapshots remain unchanged until an explicit sharing update.
- Collect stage durations and counts, not user text. Display progress and optional response details. Continue buffering model output until session and source checks pass.
- Search private conversation titles and message text with parameterized queries and search-bound pagination. Render Markdown without raw HTML and suppress remote images.

## Validation and rollout

1. Unit checks for matching hints, safe rendering, timing bounds, retrieval choices, and search validation.
2. Isolated database/API scenarios for indexing, backoff/quota, stale/foreign merge targets, private versions, shared withdrawal, search, progress, and retry replay.
3. TypeScript and production build; browser checks at desktop/mobile sizes.
4. A bounded real NVIDIA evaluation using only fixed fictional fixtures, with no automatic retry or paid fallback. Record observed quality and latency without treating one sample as a benchmark guarantee.
5. Apply additive migrations, preserve existing keys/settings, update run instructions and verification evidence.

Completion means these controls work together in the app and the reports identify what passed, failed, or could not run. Broader datasets, semantic conflict adjudication, unattended workers, and production release gates remain separate follow-on work.
