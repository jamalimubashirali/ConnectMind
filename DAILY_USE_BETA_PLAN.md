# Daily-use beta phase

Authorized **9 November 2026**: implement long-chat continuity, settings/data controls, guided onboarding, and broader reliability checks together. Core inference remains on the configured NVIDIA/OpenRouter profile. All evaluation data is fictional.

**Completed:** all four deliverables are implemented and verified. Final checks passed **41 unit tests, 70 API scenarios, TypeScript, production build, desktop/mobile QA**, and the bounded two-call real NVIDIA continuity check. Migration 008 is applied to both databases. See [implementation details and limits](DAILY_USE_BETA_IMPLEMENTATION.md) and [verification evidence](VERIFICATION.md).

## Deliverables and decisions

1. **Long conversations.** Store private, bounded model-generated summaries of older complete turns alongside the latest six complete turn pairs. Incremental summaries include the exact dependencies of all summarized material, including uncited and inherited memory sources. Validate source fingerprints, scope, account settings, sessions, and worker identity before use/write/release. Never summarize an ineligible turn or reuse a withdrawn summary. At most one bounded summary request per answer, within the existing four-call ceiling and overall deadline. On ordinary summary failure, keep a valid existing summary/recent history with a notice; session/source/quota changes stop the workflow.
2. **Settings and data.** Persist account-scoped memory-use and summary-use settings with stale-write checks. Changing context settings invalidates in-flight context work. Disabling memory excludes it from answers, inherited history, summaries, and background indexing; it does not delete canonical memories or prohibit explicit suggestion review. Export owned data as a streamed NDJSON download, with no credentials, invitation tokens, query vectors, or other accounts' private rows. Use password-confirmed, same-origin account deletion through the identity role. Atomic database cleanup removes identity/app records, grants/vectors, and dependent derived summaries/replies in other accounts while retaining their original user questions. Reject deletion while the account has a bounded active AI workflow; retry after it finishes. Existing external disclosures/downloads and separate mail/backup retention cannot be recalled.
3. **Onboarding.** A dismissible, resumable three-step guide: first chat, review a memory from an owned message, and cite that memory in another conversation. Server-recorded milestones reflect actual completed operations, not client checkboxes. Example text is fictional and never sent automatically. Settings can reopen the guide.
4. **Reliability.** Extend ordinary fictional coverage for long histories and summary failure/withdrawal, large collections, stale/conflicting memory updates, multiple accounts/concurrency, settings races, export isolation/completion, deletion cleanup and in-flight behavior. Record measured outcomes and bounds separately from small real-model checks; preserve failures and avoid automatic retries or model switches.

## Acceptance

- Relevant early context can survive beyond six recent pairs through a valid summary; private/shared changes cannot re-enter new prompts through summaries.
- Account preferences apply server-side across tabs and retries, survive sign-in, and reject stale edits.
- Owned export includes archived memory versions and saved chats without authentication secrets; large exports use bounded pages and require a final completion record.
- Deletion removes owned database data and controlled derived copies, invalidates sessions, and does not remove another account's original questions or unrelated data.
- Onboarding advances only through the real chat → review → cross-chat recall loop and can be dismissed/reopened.
- Unit/API checks, production build, desktop/mobile browser QA, additive migrations, and updated verification evidence complete the phase. Broader deployment, unattended workers, email delivery, retention/backup policy, and real-data hosting remain separate release work.
