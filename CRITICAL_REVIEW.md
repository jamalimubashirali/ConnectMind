# ConnectedMind: critical review and revised MVP direction

Reviewed **4 November 2026**, Asia/Karachi.

Scope: the recovered project discussions, starter SQL and proposed policies, architecture, user flows, and current primary documentation. There is no application code in this workspace to audit or exercise. Findings about the sample design are concrete; product-market fit, performance, actual operating costs, and production security remain untested.

Related records: [original context](PROJECT_CONTEXT.md), [original discussion](context-sources/original-project-discussion.txt), [full risk register](RISK_REGISTER.md).

Planning update: [the proposed next phase](PHASE_1_PLAN.md) tests the living network objective directly through conversational memory capture, persistence, cross-person retrieval, updates, and withdrawal. The fixed-brief recommendation below remains an experiment in controlling disclosure; the phase plan assesses the broader experience.

## 1. Assessment

**Proceed with a focused experiment, while changing the first product's sharing model.** The proposed technologies can support the experiment. The largest risks are convenient access to existing context, two-person adoption, meaningful consent, permission behavior over time, and whether users prefer the product to a shared document.

My recommended first product is an **education and career brief that an adult can prepare, review, and share with one named person for AI-assisted discussion**. Private facts remain separate. What gets shared is a specific published version with an exact preview, source labels, an expiry, and a named recipient. Future edits require explicit publication.

This is a recommendation, not a change to your accepted company model. Keep the consumer-plus-developer ambition and global target. Validate one consumer workflow first, and use evidence from actual developers before building a public API product.

### What I would keep

- Next.js/TypeScript, Supabase Auth, PostgreSQL, managed hosting, and a modular monolith.
- Explicit invitations and separate sharing approval.
- Confirmed facts, provenance, correction, source-backed answers, and auditability.
- A two-account demonstration.
- A direct connection model at the beginning.

### What I would change before implementation

- Share fixed, reviewed brief versions rather than live categories of an evolving private memory vault.
- Separate raw sources, private facts, approved shareable text, and generated answers.
- Treat publication, updates, withdrawal, deletion, and prior disclosure as different operations.
- Start with tightly bounded import and question answering; defer broad automatic memory capture.
- Introduce a central server-only authorization/data-access module and enforce the same invariants in the database.
- Test usefulness before adding semantic search, graph traversal, or external assistant integrations.
- Make the schedule depend on evidence and access-control gates.

## 2. The assumptions most likely to undermine the idea

### A. Existing personal AI context is not an integration plan

The original value comes from reusing information you already supplied elsewhere. A separate vault that requires rebuilding your background only tests willingness to maintain another profile.

Official OpenAI documentation describes connecting your MCP server to ChatGPT and providing tools, subject to workspace restrictions. It does not, by itself, establish a general mechanism for your independent application to read every user's existing private memory or chat history. My conclusion is limited: **broad automatic access remains an unproven dependency**. The history tools available in this chat are evidence of this environment's capabilities, not a demonstrated public integration for your startup. [Official OpenAI documentation](https://developers.openai.com/api/docs/guides/custom-mcp-server).

Recommended first input: selected text or a short structured background note. Offer a template the user can fill or ask their existing assistant to draft, then require review. Do not describe an AI-generated summary as a complete or verified memory export. Later, validate one specific authorized import format and one supported assistant client with real accounts. OpenAI documents user-selected file capabilities, with availability caveats; selected file access is distinct from unrestricted history access. [Plugin reference](https://developers.openai.com/plugins/reference).

**Breaker:** useful context is costly to obtain or keep current, and users will not tolerate the setup. The response is to change the acquisition workflow or target use case, not add a graph database.

### B. Two people must adopt a product to solve a possibly occasional problem

An enthusiastic founder and a cooperative parent are a biased starting sample. Other families may have the problem once per application cycle, prefer copying a paragraph, or be uncomfortable connecting accounts.

Give the creator useful output before an invitation: a clear, editable brief they can use themselves. Then measure whether another adult independently accepts, understands the scope, and uses it for a real recurring task. Keep a shared-document baseline in the experiment.

**Breaker:** pairs need repeated reminders, setup exceeds the effort saved, or one partner consistently refuses. Change the workflow or segment before investing in an ecosystem.

### C. The underlying technical category already has close substitutes

Supermemory documents cross-assistant memory, OAuth, and spaces with collaboration/access controls. The Collaborative Memory paper explicitly studies private/shared memories and time-varying, asymmetric access. These sources establish substantial adjacent work; they do not prove identical consumer products or equivalent usability. [Supermemory](https://supermemory.ai/mcp/), [research paper](https://arxiv.org/abs/2505.18279).

The differentiated hypothesis should be measurable: people can prepare accurate context with less effort, understand the sharing boundary, keep it current, and make better recurring decisions together. A graph, vector database, or permission field alone is weak differentiation.

### D. Trust requirements can exceed the value delivered

A user may need to trust a new service with years of context to save a few minutes. Reduce the required trust: selected inputs, an exact publication preview, a named recipient, private source storage, a clear processor disclosure, and an easy stop-sharing action. Avoid asking for an entire life history during onboarding.

## 3. Revised architecture

Use a single TypeScript application with explicit modules. Keep a managed worker/job mechanism only when imports need asynchronous work; do not add microservices for their own sake.

| Area | Recommendation | Reason |
| --- | --- | --- |
| App and backend | Next.js, thin routes/actions, server-only service modules | One deployable application with a clear trust boundary |
| Identity | Supabase Auth with verified identity and secure recovery | Avoid custom password handling; protect account changes |
| Canonical data | PostgreSQL | Keep publication and grants transactional |
| Search | Read the small authorized brief directly first; pgvector only when needed | Avoid retrieval misses in small evidence sets |
| Source storage | Private, owner-scoped storage; defer broad uploads | A shared fact must not expose its private transcript |
| Extraction | One provider and a versioned structured-output contract | Simpler evaluation and operating behavior |
| Async processing | Durable job/outbox records with bounded retries and idempotency | Recover from timeouts and deletion races |
| External assistants | One read-only integration after the web workflow works | Separate integration risk from core product value |
| Optional later tools | Graph database, dedicated Python service, additional memory vendor | Add only for a measured requirement |

Next.js recommends a server-only data access layer with authorization and minimal returned data. Server Actions still need authentication and authorization inside each action. Apply these principles to routes, actions, jobs, and future tool handlers. [Next.js data security](https://nextjs.org/docs/app/guides/data-security).

```mermaid
flowchart LR
    A["Selected background text"] --> B["Extract proposed facts"]
    B --> C["Owner reviews and corrects"]
    C --> D["Publish a fixed brief version"]
    D --> E["Grant named recipient access"]
    E --> F["Authenticate and authorize each question"]
    F --> G["Load approved brief text"]
    G --> H["Minimal context to AI provider"]
    H --> I["Check evidence and permissions"]
    I --> J["Answer with approved sources"]
    K["Withdraw, expire, block or delete"] --> F
    K --> I
```

The graph describes the request path, not a claim that information already sent to a provider or recipient can be recalled.

### Authorization boundary

Use one canonical permission predicate for recipient, active grant, connected account, brief version, expiry, deletion state, and allowed operation. Keep implementation and RLS behavior aligned through shared test fixtures. Do not scatter subtly different checks among UI screens, vector functions, and future integrations.

Ordinary database requests should execute with the actual authenticated caller's identity and appropriate limited privileges. Administrative keys and elevated functions need separate, narrowly scoped paths. Supabase documents that privileged roles/functions can bypass RLS, that views need attention, and that JWT claims can become stale. **Keep changing sharing permissions in current database state rather than relying solely on old token claims.** [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).

Check authorization before loading data into the application or model. Database policies can enforce filtering during vector retrieval; a model instruction to ignore private rows is insufficient. [Supabase RAG with permissions](https://supabase.com/docs/guides/ai/rag-with-permissions).

For private responses, avoid shared response caches. Recheck identities after logout/account switching, and clear sensitive client state. Cache design is an application decision; framework defaults should not be your access-control specification.

## 4. Replace broad grants with an understandable publication model

### Proposed behavior

1. The creator imports or writes selected context into private drafts.
2. Extraction produces suggestions, never published memories.
3. The creator corrects facts and selects the exact text to share.
4. The app displays a recipient preview: name/account, brief title, version, exact facts, dates, purpose label, expiry, and the service's AI-processing disclosure.
5. Publication freezes the shared text. The grant binds that version to that recipient.
6. Editing a private fact creates a new draft/version. It does not silently widen an existing share.
7. Publishing an update shows the difference and replaces the recipient's active version through an explicit, recorded operation.
8. Withdrawing a grant blocks fresh retrieval. Earlier disclosures remain a separate reality.

Use categories to organize selection. Avoid category grants that automatically include newly added memories in the first release. Otherwise, sharing “career” today may disclose a private job-search plan added next month.

A “purpose” label can document intent and bind your product's supported workflow. It cannot technically ensure that a recipient uses information only for that purpose outside the product. Do not claim that a text field or model classifier solves downstream use control.

The tradeoff is reduced automatic freshness: a fixed brief does not instantly reflect every private update. Use batch publication with a clear change preview and visible review dates. Measure whether users keep it current. If recurring value requires automatic updates, investigate a separate opt-in live-sharing model later, with explicit rules for new facts, recategorization and sensitive changes. Do not quietly convert an existing fixed share into a live grant.

Relationships should be **mutually accepted account connections**. A father/son label is user-asserted context. It is not proof of biological relationship, legal authority, or access rights. No permission should propagate through a friend-of-a-friend path.

### Logical data changes

| Entity | Changes needed |
| --- | --- |
| Accounts and profiles | Separate private account identity from limited display information |
| Invitations and connections | Expiry, intended recipient, single-use acceptance, rejection, disconnection, blocking, and transition rules |
| Sources | Owner, origin, private storage location, retention/deletion state; never shared by implication |
| Fact versions | Stable lineage, immutable text version, subject, author/assertion type, owner/steward, dates, confirmation state, and source reference |
| Brief versions and items | Frozen approved shareable text, permitted provenance labels, and internal dependencies |
| Grants | Named recipient, exact published version, permitted operations, expiry, revocation, policy revision |
| Query records | IDs of brief versions/items supplied, provider/model/prompt version, authorization decision, and delivery state |
| Jobs and deletion records | Idempotency key, source/version scope, retries, cancelled/deleted state, and purge progress |
| Activity events | Server-written events with restricted views and minimal content |

These are logical responsibilities; they do not mandate a large service architecture. The private fact table can remain owner-only. Recipients query a separate approved shared representation, which reduces accidental access to private columns.

For the first pilot, omit persistent multi-turn AI chat history. Each question can be answered from the current authorized brief. If you later store answers or summaries, track their input dependencies and recheck what may be reused in future model context. A copied fact in a recipient's summary must not become a new independent fact that bypasses the original grant.

This also limits conversational follow-up. Explain that limitation and test its effect on usefulness. A later conversation feature should have a defined brief version and fresh context construction. “Immutable version” describes how retained content is edited; it does not require keeping personal content forever. Deletion may remove content while leaving only the minimal tombstone necessary to prevent resurrection.

## 5. Specific problems in the starter SQL

These findings concern illustrative SQL in the recovered discussion, not a deployed system.

| Finding | Concrete consequence if implemented as shown | Required change |
| --- | --- | --- |
| Recipient SELECT branch omits memory lifecycle and validity conditions | Deleted, superseded, future-dated, or expired facts can remain readable under a matching grant | Enforce lifecycle eligibility in every recipient access path |
| Sensitivity and purpose fields do not affect the shown policy | Field values create an impression of enforcement without implementing it | Define behavior and constrain the workflow; remove unsupported promises |
| Category grants match mutable categories | New or recategorized facts can appear without a new sharing decision | Publish fixed versions; require explicit updates |
| RLS permits rows, while source reference, confidence and embedding occupy that row | An overly broad projection can disclose private metadata or source locations | Return approved fields only; separate private storage from shared facts |
| Relationship creator and state changes lack complete enforcement | A poorly protected write path could forge or self-accept a connection | Validate participants and invitation state atomically |
| Grant foreign keys do not alone establish all ownership/participant invariants | Invalid grants and inconsistent ownership can be stored if writes are insufficiently checked | Enforce invariants in database writes and service logic |
| Only sample SELECT/INSERT policies are supplied | Update, delete, grant changes, activity reads, functions and storage remain unspecified | Complete a deny-by-default access matrix |
| Conversations store only metadata | No message storage, dependency model, or rules for recalled answers are defined | Stay stateless initially or add explicit provenance and reuse rules |
| Foreign-key deletion behavior is incomplete | Offboarding may fail or leave retained references and derived data | Define and test an ordered deletion process |
| Confidence defaults to 1.0 | Unreviewed data can look certain by default | Use “unreviewed,” “owner confirmed,” or “document assertion”; reserve scores for evaluated purposes |

The relevant excerpts start around [relationship/schema definitions](context-sources/original-project-discussion.txt) lines 1482–1569 and the recipient policy around line 1740. The original text itself says the migration/policies are incomplete.

PostgreSQL also allows multiple permissive policies to combine with OR, and table owners ordinarily bypass row policies. A new permissive policy or privileged connection can undo the boundary you thought you had. Test the effective deployed roles and grants. [PostgreSQL row-security documentation](https://www.postgresql.org/docs/current/ddl-rowsecurity.html).

## 6. AI and retrieval changes

### Prefer complete, bounded evidence when it fits

For a small career brief, load all approved facts within a strict token limit. That can be a stronger baseline than semantic search, which may omit a crucial date, grade, constraint, or negation. Compare full-brief answers with retrieval-based answers before adding retrieval complexity.

When the authorized collection grows, use lexical and semantic retrieval with measured ranking. The original 0.55/0.25/0.10/0.10 weighted formula combines scores with different scales and has no empirical basis. Reciprocal rank fusion is a documented starting option, not a guaranteed optimum. [Supabase hybrid search](https://supabase.com/docs/guides/ai/hybrid-search).

pgvector documents that approximate-index filtering can reduce returned matches, and shared tenant indexes can influence recall and latency. Start with exact search within the eligible set where practical; add and measure indexes only when needed. This is a quality/performance issue distinct from whether RLS prevents returned unauthorized rows. [pgvector documentation](https://github.com/pgvector/pgvector).

### Treat assertions and evidence carefully

“Owner confirmed” means the person approved the assertion; it does not establish objective truth. Preserve statements such as “considering applying” rather than converting them to “will apply.” Keep subject identity, dates, negation, attribution, and competing versions.

Citations to authorized IDs establish allowed provenance, not whether the cited text supports the sentence. Evaluate sentence-level support, especially dates, numbers and recommendations. Separate personal facts from general guidance. For the MVP, avoid browsing or action tools so personal context is not placed into external search queries or transmitted by a model-generated action.

A source button should show only the approved excerpt or label. Sharing a fact extracted from a transcript does not authorize showing the complete transcript.

### Limit what an injected document can do

Imported text can contain malicious instructions. Give extraction and answering no capability to grant access, search arbitrary private profiles, send messages, or fetch arbitrary URLs. Use schema validation, bounded input/output, safe rendering, and adversarial tests. RAG and fine-tuning alone do not eliminate prompt injection. [OWASP guidance](https://genai.owasp.org/llmrisk/llm01-prompt-injection/).

Do not render model-supplied HTML, remote images, or arbitrary download links as trusted content. Use internal citation IDs and allowlisted UI components. This limits unintended external requests and data exposure; it does not make the model immune to manipulation.

Test English plus the languages actually used by pilot participants, including Urdu, Sindhi, or mixed-language text if relevant. Evaluate right-to-left display, transliteration, names, date formats, contradictions, and negation. Do not imply broad multilingual reliability from one successful English demonstration.

## 7. Revocation, deletion, providers, and in-flight requests

### Define the promise precisely

Recommended MVP contract: **once a stop-sharing operation has committed, a newly initiated request cannot retrieve that withdrawn brief from the service**. Existing requests may already have disclosed context to the AI provider, and completed answers may already have reached the recipient.

Reauthorize immediately before sending context to the provider and again before releasing a buffered answer. If the relevant policy/version changed during generation, discard that answer. Record the authorization revision used. These measures reduce the race window; they cannot recall a network request or bytes already delivered. Do not promise retroactive erasure or perfect cancellation.

For the private pilot, buffer sensitive answers and display a progress state. Add token streaming only after its release/cancellation semantics are deliberate and tested. A final citation check cannot undo content streamed earlier.

Distinguish four separate controls in the product:

- **Stop sharing:** denies future retrieval for a recipient.
- **Disconnect/block:** ends the connection and denies associated grants according to the stated policy.
- **Delete my data:** removes selected data and app-managed derivatives through a tracked purge process.
- **Remove from an external assistant:** depends on that external service and the recipient's control; ConnectedMind cannot guarantee it.

If persistent answers or summaries are added, decide whether the app continues to display a previously disclosed answer after withdrawal. The MVP recommendation avoids server-persisted recipient answers; future context construction must never blindly replay a previously authorized transcript.

### Track every place a fact can go

| Location | Required design |
| --- | --- |
| Raw import | Private; short configured retention; retain only necessary approved provenance |
| Facts and published copies | Versioned dependencies; deletion prevents further use across all app-managed copies |
| Embeddings | Treat as sensitive derived data; remove/recompute with the underlying version |
| Generated answers/summaries | Track dependencies if stored; prevent automatic reuse after authorization changes |
| Jobs and retries | Recheck owner/version/deletion state before read, provider dispatch, and write |
| Application caches | No shared private response caches; scoped keys and current authorization if introduced |
| Browser state | Clear sensitive state on logout/account switch; acknowledge screenshots, clipboard and downloaded copies |
| Activity/diagnostics | IDs and minimal metadata; redact prompt/response bodies, tokens, private URLs and email content |
| Backups | Document expiry; test restoration plus replay of deletion records before serving restored data |
| AI/provider systems | Separate configuration and retention terms; identify what data crosses this boundary |

OpenAI states that default abuse-monitoring logs can retain content for up to 30 days, with stated exceptions. Disabling application response storage is not equivalent to approved Zero Data Retention. Different endpoints/features have different retention behavior. Configure the chosen integration explicitly and disclose its actual processing; do not advertise “nothing is retained” from a single setting. [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data).

The proposed server-side retrieval/generation architecture processes readable content. Encryption in transit and at rest is useful, but it does not support a claim that only the two people can ever read it. A strict end-to-end encryption promise requires a different execution and key-management design, with its own usability and AI-processing tradeoffs.

## 8. Product and interface changes

### Replace a metrics-first dashboard with a task-first opening

The first screen should make the benefit concrete: **Prepare a brief for an education or career discussion.** Offer a short example, “Start with selected text,” and “Write my background.” Show a private preview immediately. Counts of saved memories and relationship nodes are secondary.

Suggested main navigation:

| Destination | Main job |
| --- | --- |
| My briefs | Prepare, review, publish and update |
| Shared with me | Read an authorized brief and ask a question |
| People | Accept invitations, manage connections and stop sharing |
| Activity | Understand sharing changes and service access |
| Settings | Account security, data controls and language |

### Make the sharing boundary visible

The confirmation view should answer, in ordinary language:

- Who will receive this? Show the exact account, not only a relationship label.
- Which text will they be able to use? Show every published item.
- What will stay private? State that original source documents are not included unless separately approved.
- Which AI service will process it inside this application?
- When does this access expire? Show the date, time and timezone.
- Will future edits be shared automatically? For this MVP, no.
- What does stopping access do? Explain future access and prior disclosure separately.

Suggested UI wording: “Share this version with Ahmed.” “New edits stay private until you publish them.” “Stop future access.” Avoid “Share my brain,” “AI knows everything,” “verified truth,” and “erase from their AI.”

A proposed default is 30-day access for a decision brief, clearly visible and editable before confirmation. Treat this as a usability hypothesis to test, not a legal requirement. No automatic extension or expiry through a client's local clock.

### Treat ordinary failure states as part of the design

Include pending/expired invitations, mistaken recipients, rejected connections, disconnected people, no published facts, expired access, conflicting facts, an unavailable model, processing failures, lost sessions, and attempted access from the wrong account.

Recipients should see a generic unavailable state when access is absent, without being told that a hidden medical note or private job search exists. Private totals and private graph edges should stay private. Relationship ambiguity should prompt a person selection; do not guess which “son” or “mentor” was meant.

Show confirmed-on and last-published dates. Keep a draft/update comparison easy to inspect. Display “not provided in this brief” for missing information; do not imply that the person has no such information anywhere.

Use readable mobile layouts, large controls, keyboard access, screen-reader labels, clear focus and text state labels rather than color alone. The older-parent workflow deserves testing on an actual phone. Include direction-aware layouts if the pilot uses right-to-left languages. [W3C accessibility reference](https://www.w3.org/WAI/WCAG22/quickref/).

### Family privacy includes both people

A parent paying for an account should not gain extra access to an adult child's information. Invitations must be declinable, reminders controllable, and withdrawal easy. Avoid giving the requester detailed reasons for refusal or private information about what was withheld.

The owner can see that a named account used the published brief and when. That does not imply a right to inspect every private question the recipient asked. Default activity views should protect the recipient's questions too.

Do not promise that withdrawal is undetectable; a recipient can notice access disappearing. Use neutral notifications that do not expose facts or sensitive brief titles on lock screens. Disable text capture/session replay on private views.

## 9. Operational and integration failures

### Small imports first

Start with bounded pasted text. A large chat export introduces parser formats, ZIP paths, oversized/decompressed payloads, third-party information, branch selection, unsupported attachments, malware risk, and processing cost. Add files only when the benefit is observed.

When file ingestion is added, upload directly to private storage using scoped authorization, verify type/size/content on the server, and process asynchronously. Vercel documents a 4.5 MB function request/response body limit and finite execution durations. Those are reasons to avoid routing a full archive through an interactive application request. [Vercel limits](https://vercel.com/docs/functions/limitations).

Jobs need stable IDs, bounded retries, immutable source/version references and cancellation/deletion checks. An import retried after an account purge must not recreate the person's memories. Do not rely on a successful HTTP response to mean a background task completed.

### Keep operating complexity proportional

Use one region for the pilot with the app and database close enough for measured latency. Use connection pooling appropriate to the deployment, isolated preview/staging data, schema migrations, a recoverable backup, uptime/error signals, and a way to disable sharing or generation quickly.

Publicly reachable preview deployments must not connect to a production dataset with broad credentials. A database backup is not a recovery plan until a restore exercise succeeds. A restored system must apply deletions and revocations recorded after the backup.

Keep a small provider adapter so a model can be changed deliberately, but do not build a universal multi-provider orchestration layer. Record model/prompt/embedding versions and rerun evaluations before upgrades. Never silently reroute personal data to a different processor during an outage.

### Account takeover and recovery

A strong sharing policy cannot protect an account whose session has been stolen. Include tested session expiry, logout, secure recovery, invitation binding, and additional verification for high-impact changes. Account recovery should not let someone use a family relationship as proof they own another adult's account.

Test forwarded invitation links, a signed-in wrong account, changed email addresses, replayed acceptance tokens, and simultaneous acceptance/revocation. Use short-lived single-use invitation tokens and server-side transition checks. Avoid a public directory that reveals who has registered.

### Future external assistants

When ready, expose a narrow read-only tool for an explicitly selected brief, with per-user account linking and per-client authorization. Sharing consent and authorizing an external client are separate decisions. A generic read scope must still respect the particular grant, expiry and active connection.

MCP security guidance requires attention to token audiences and confused-deputy risks and forbids token passthrough. A tool annotation is not your authorization engine. Use current SDK guidance, restricted scopes, appropriate OAuth safeguards and a tested client matrix before opening an integration. [MCP security guidance](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices).

Tool outputs may become part of an external assistant's retained context. The app should disclose that boundary and offer an in-app option for people who do not want that external disclosure.

## 10. Global rollout and personal-data obligations

A global customer target does not settle the data-processing design or applicable rules. Decide which countries the pilot will actually serve, what information is permitted, where it is processed, which suppliers receive it, and how access, correction, deletion and complaints are handled.

Where GDPR applies, guidance covers minimization, security, accurate data, limited storage and an appropriate legal basis. A person uploading a sentence about someone else does not establish that person's authority to share it. Keep the first pilot to selected adult-provided self-context, with a way to flag third-party information. A steward ID in your database is not a legal determination of ownership. [EDPB basics](https://www.edpb.europa.eu/sme/learn-the-basics/data-protection-basics_en).

A sharing checkbox is not automatically valid consent for every processing operation. Freely given, informed and specific consent matters when that is the chosen legal basis; power pressure deserves particular attention in family and workplace scenarios. Confirm the actual legal basis and user rights for your launch markets. [EDPB lawful-processing guidance](https://www.edpb.europa.eu/sme/be-compliant/process-personal-data-lawfully_en).

For applicable EEA transfers, supplier location and processing arrangements can add requirements beyond basic consent. Region selection alone is not a complete transfer analysis. Before public launch, complete a review of controller/processor roles, terms, contracts, subprocessors, retention and incident handling for the chosen markets. [EDPB transfer guidance](https://www.edpb.europa.eu/sme/be-compliant/international-data-transfers_en?trk=public_post_comment-text).

These are launch-design dependencies, not a conclusion that the same rule applies identically in every country. Healthcare, children, employer monitoring and financial decision products would need a separate scope and review.

## 11. Costs and evidence to collect

No model, provider plan or observed usage has been chosen, so a reliable monthly price estimate would be premature.

Track cost per **activated pair** and per **useful answered question**, including extraction, embeddings, input/output tokens, retries, failed imports, storage, hosting, transactional email, logging, and support time. For model inference, estimate:

```text
request cost =
  input tokens / 1,000,000 × chosen input rate
+ output tokens / 1,000,000 × chosen output rate
+ applicable tool/request charges

monthly service cost =
  inference + ingestion + hosting/database/storage
+ jobs + email/monitoring + support + failure/retry overhead
```

Use actual rates and a measured pilot workload when implementing. Include a high-use and abuse scenario. Two-person support can dominate low family subscription revenue even if inference looks cheap.

Add per-account import/token quotas, concurrency limits, bounded output size, retry ceilings, cost alerts and a service-level spending stop. Avoid offering unlimited use before observing the distribution. Billing should not disable the ability to withdraw sharing or request deletion.

Evaluate on real pilot questions plus deliberately difficult examples:

- Wrong person, wrong account, expired/revoked grants, deleted/superseded facts, changed sessions and stale tokens.
- Context changes during generation; source deletion during embedding; retries after purge.
- Unauthorized source URLs and private metadata in responses, client bundles, logs or previews.
- Prompt injection, malicious output markup, and requests to infer withheld information.
- Contradiction, outdated plans, numbers, negation, multilingual text and questions unsupported by the brief.
- Citations that exist but do not support the claim.
- Slow/failing providers, quota errors and unavailable jobs.

Evaluate permission correctness separately from retrieval and answer usefulness. A zero-disclosure test result is a release condition for tested cases; it is not proof against every possible leak. Do not use secret keyword detection alone as the access-control test.

## 12. Development sequence with decision gates

The original eight-week proposal is an optimistic schedule, not a basis for relaxing the sharing model or skipping operational checks. Use these stages instead.

| Stage | Work | Evidence needed to continue |
| --- | --- | --- |
| A. Problem and workflow | Interview unrelated adult pairs, compare a shared document, test clickable sharing screens | A recurring task and independently willing participants |
| B. Import feasibility | Selected-text prototype, review flow, real account/client integration spike where necessary | Accurate useful brief with tolerable effort; no assumed magic access |
| C. Permission foundation | Invitations, immutable publication, scoped reads, expiry, withdrawal, purge | Passing permitted/denied and lifecycle tests using actual request roles |
| D. Bounded assistant | One provider, current brief input, minimal disclosure, checked citations | Useful grounded answers and understandable failure behavior |
| E. Private pilot | 5–10 unrelated consenting adult pairs with real tasks | Repeat use, successful updates, understood controls and observed operating cost |
| F. Broader product | Improve onboarding, import path, supported languages and recovery | Retained use and a credible payment proposition |
| G. Developer infrastructure | Interview developers and integrate one real application | Evidence of a separate buyer need and an enforceable delegated API |

A suggested small experiment: recruit eight independent pairs; aim for at least six to complete the publish/accept/first-question flow without founder assistance within roughly ten minutes, and at least four to use it again on separate days over three weeks when real repeat tasks arise. Compare with the baseline and interview dropouts. These are proposed learning thresholds, not statistical market validation or universal success criteria.

Before exposing real user data, require the release-blocker checks in [the risk register](RISK_REGISTER.md). Before an external integration, additionally test account linking, client scopes, expiry, revocation, retained-output expectations, and client/workspace restrictions.

## 13. Decisions I recommend making now

1. Define v0.1 around an adult's education/career brief shared with one trusted account.
2. Choose fixed published versions and named-recipient grants as the initial access model.
3. Keep all original sources and unpublished facts private; share approved text and limited provenance.
4. Keep Next.js/Supabase/PostgreSQL; make vector retrieval conditional on a measured need.
5. Start with bounded selected text and one LLM provider.
6. Use stateless questions, buffered answers, and fresh authorization; defer persistent recipient chat and external client access.
7. Implement withdrawal, deletion, job cancellation, account recovery, minimal logging and incident disable controls before the pilot.
8. Measure the cost and effort saved relative to a shared document.
9. Treat a public developer platform as a later, independently validated customer offering.
10. Preserve the longer-term connected-memory vision while allowing the evidence to change the entry use case.

The unresolved business question is whether maintaining and sharing approved context delivers recurring value greater than the effort and trust it requires. The unresolved engineering question is whether every app-managed copy and request obeys a precise, understandable lifecycle. The pilot should be designed to answer both.


