# ConnectedMind project context

## Current founder clarification — 6 November 2026

**Model integration, 8 November 2026:** the founder selected NVIDIA for every AI role, approved sharing wholly fictional development data, then requested integration. Nemotron 3.5 Super VL provides chat/suggestions, Nemotron 3 Embed 1B generates memory/query vectors, and optional Nemotron 3.5 Rerank 8B reorders permitted candidates. [Application retrieval is now integrated](RETRIEVAL_INTEGRATION.md): PostgreSQL caches exact viewer/version/grant-specific embeddings and combines semantic/keyword ranking. A visible loopback-development mode permits fictional-data collection; production retains deny. See [current verification](VERIFICATION.md) and [the selected profile](NVIDIA_MODEL_PROFILE.md).

Build a ChatGPT-like application with ConnectedMind's own chat history and memory setup, backed by an OpenRouter model. Memory is created from conversations inside ConnectedMind and stored in our database. Access to other providers' saved memory is an optional later feature only if a user wants it and the provider supports authorized access. It is not a core dependency or an immediate milestone. Existing explicit sharing between ConnectedMind accounts remains part of the wider vision.

The current code captures facts from the user's own in-app messages. Persistent memories and [private saved conversations with multi-turn history](CONVERSATIONS_IMPLEMENTATION.md) now work. The founder authorized this next milestone on 8 November: saved/reopenable chats, rename/delete, safe replay/retry, original-message links for memory review, and transitive source checks. A real NVIDIA follow-up recalled a prototype name stated only in the chat. Use [product scope](PRODUCT_SCOPE.md), [the current plan](PHASE_1_PLAN.md), and [verification](VERIFICATION.md). Earlier proposals below remain historical.

Semantic-plus-keyword recall uses NVIDIA embeddings and PostgreSQL/pgvector, with bounded on-demand indexing, permission checks, and context/call budgets. Saved chat history now participates in those checks. Broader quality/latency evaluation, background processing, and semantic duplicate/conflict review remain future work.

## Historical discussion and implementation record

Recovered on **4 November 2026**, Asia/Karachi, from the recent project discussion and its original pasted conversation.

This is a record of the discussion, decisions, proposed design, and later corrections. It does not establish that the proposed product has been built or that external product, investment, or application information is current.

Follow-on assessment requested on 4 November 2026: [critical review and revised MVP recommendations](CRITICAL_REVIEW.md), with [a risk register](RISK_REGISTER.md). These are recommendations for review, not newly accepted founder decisions.

Latest proposed next step: [Phase 1 feasibility plan](PHASE_1_PLAN.md), which explicitly tests conversational memory capture, persistence, cross-person retrieval, ongoing updates, and withdrawal in support of the living context network vision. A shared brief is one possible experiment within that vision.

Implementation started after the user authorized building in Codex, requested Docker for local services, and prioritized design first. The workspace now contains a Next.js interactive design preview, a [design specification](DESIGN_SPEC.md), [run instructions](README.md), preview-model tests, and Docker Compose configuration for PostgreSQL/pgvector. At the initial design check, Docker was unavailable. On 5–6 November 2026, after the user fixed Docker and authorized the next phase, the design was connected to Better Auth accounts, local verification/reset/invitation emails, PostgreSQL private memories and immutable versions, accepted connections, exact published snapshots, withdrawal/expiry, and access auditing. Separate runtime roles and row-level policies are implemented and integration-tested in a separate database. On 6 November, after the founder added OpenRouter settings, server-side AI answers and explicit extraction from the user's message were implemented, including private suggestion review, verified citations, request budgets, and permission/session checks before releasing an answer. Synthetic-provider integration and desktop/mobile browser tests exercise the flow. The key authenticates, but the configured NVIDIA free endpoint cannot serve the app's privacy requirements and prohibits personal/confidential inputs. The founder initially chose to keep that setting while choosing a compatible replacement. A later read-only check found the saved model set to free Xing4.0. Live synthetic evaluation of Xing4.0 produced a passing missing-context response, one rejected answer format, and repeated provider limits that prevented completing extraction and injection checks; see [model testing](MODEL_TESTING.md). Live-model validation, real outbound email, deletion/retention, and external assistant integrations remain pending. See [current run instructions](README.md) and [verification](VERIFICATION.md).

## 1. Project identity and evidence

The product's working name in the discussion is **ConnectedMind**. The current local project and ChatGPT project are labelled **ConnectMing**. No explicit final naming decision was found; preserve this distinction until a name is chosen.

Sources recovered:

- [Original project discussion](context-sources/original-project-discussion.txt): the complete pasted conversation covering the origin, scope, market discussion, YC strategy, founder choices, and technical blueprint. The original attachment and this copy have matching SHA-256 hashes.
- [Recent review and application discussion](context-sources/recent-review-and-application-discussion.md): all nine turns from **Explore AI social platforms**, in chronological order, retaining user messages and final assistant responses. These took place on 3 November 2026 in Pakistan time. The history response reported no further turns.

The current workspace was empty before these context files were added. It was not a Git repository. No application, migration, deployment, prototype, customer data, or completed YC submission was found here. This observation applies to this workspace, not every location or service the founder may use.

## 2. Origin and original need

The conversation began with a question about whether AI platforms have social features. The founder clarified that the intended idea came from his father asking ChatGPT for advice about decisions involving him. His father had to explain his background from scratch even though he had already discussed his education, career, plans, and circumstances with his own AI.

The desired experience is continuity across people's AI contexts: an assistant recognizes a trusted relationship and can use the other person's relevant, explicitly authorized information in a decision. Reusing context already given to an AI is a central part of the original benefit.

The defining example is a father asking about his adult son's academic or career plans. The son's education, projects, and approved career information could inform the answer while private information remains inaccessible.

The original proposal was described as a **relationship-aware AI memory network**: personal knowledge, relationships, permissions, and retrieval combined into a portable context layer for assistants.

## 3. Explicit founder decisions

These are direct user choices, rather than recommendations made by the earlier assistant:

| Topic | User's stated choice |
| --- | --- |
| Company model | Both consumer product and developer infrastructure |
| Target market | Global |
| Founding team | Solo |
| Development stage | Idea |
| Technical background | Experience across multiple technical areas |
| Proficiency | Intermediate |
| Work requested previously | YC application strategy, MVP plan, positioning, complete technical blueprint, and solo-founder development strategy |

The later application draft says the founder intends to write the code and handle technical development, uses AI for research and technical planning, and has outsourced no development. This is a drafted answer; the history does not independently verify every statement in it.

The earlier suggestion to find a technical cofounder was superseded by the user's explicit solo-founder choice. A cofounder remains an option, not an agreed prerequisite.

## 4. Positioning and long-term direction

The suggested mission was to make personal AI knowledge portable, connected, and permission-aware. The suggested tagline was: **AI that understands the people connected to you.**

The proposed company would let people selectively share personal context with trusted individuals and their assistants. Each person retains control of their own memory. A relationship is established separately from the permissions to access information.

The proposed differentiation has four parts:

1. Personal ownership and portability of memory.
2. Understanding relationships between people.
3. Enforcing access for a particular recipient, fact or category, purpose, and period.
4. Showing where facts came from and keeping them current.

The staged business direction was a consumer application first, a developer API after validation, and possible enterprise offerings later. The initial application would use the same underlying authorization and retrieval capabilities that could eventually be exposed to developers. These were strategic recommendations, not evidence of customers or revenue.

Broader uses discussed included mentoring, education, professional collaboration, business knowledge, coaching, and healthcare coordination. These were possible expansion areas, not first-release commitments.

## 5. Proposed first customers and validation

The proposed entry segment was parents and adult children who repeatedly make education, career, or study-abroad decisions together and already ask AI for advice involving one another.

The original plan suggested testing with the founder's family, interviewing 15–20 pairs, and piloting with about 10 families. The later review narrowed the immediate experiment to **one recurring task with 5–10 pairs of consenting adults**, compared with the effort and usefulness of a shared background document.

Proposed questions for interviews:

- When did a family-related AI question last require explaining someone else's background?
- How often does that situation recur?
- Which facts would each person share, and which would they keep private?
- How much effort would people tolerate to import, confirm, and update information?
- Do people return without reminders, and will they pay for the resulting value?

Proposed pilot targets were 20 or more connected users, 30–50 real questions, repeat use, and no unauthorized disclosures in the access-control test suite. These are experimental targets, not achieved results or YC requirements.

Suggested measures were invitation acceptance, completion of the first shared question, relevance of retrieved memories, answer usefulness, weekly returning pairs, willingness to pay, and revocation behavior. Passing a test suite would not prove complete security.

## 6. MVP scope

The first working product was proposed as a two-account web experience with five main capabilities:

| Capability | Proposed behavior |
| --- | --- |
| Personal memory vault | Add small facts manually or from selected text/documents; inspect, correct, confirm, update, and delete them |
| Relationship connections | Invite another account, accept or reject the invitation, and assign relationship labels |
| Selective sharing | Grant access to individual memories or categories for a named recipient; support expiration and revocation |
| Contextual assistant | Answer questions using only currently authorized information and show supporting sources |
| Internal API foundation | Keep application capabilities organized so external assistants and developers can be supported later |

The proposed interface had six main screens: Dashboard, My Memory, Connections, Sharing Settings, AI Assistant, and Privacy & Activity. Registration and login were also needed. Mobile-responsive web was the initial delivery format.

The earlier plan deferred social feeds, followers, likes, public AI agents, an agent marketplace, native mobile apps, custom LLM training, a separate graph database, complex multi-agent orchestration, and automatic synchronization of all external chatbot histories.

## 7. Technical plan and how it evolved

The first architecture suggested Next.js/React, a Python/FastAPI backend, PostgreSQL/Supabase, pgvector, and optional future graph or memory products such as Neo4j, Graphiti, Mem0, or Zep.

The later technical blueprint explicitly simplified this for a solo founder:

| Area | Latest proposal in the discussion |
| --- | --- |
| Architecture | Modular monolith with logical modules |
| Application | Next.js, React, TypeScript |
| Backend | Next.js Route Handlers initially |
| Authentication and managed data services | Supabase |
| Database | PostgreSQL |
| Semantic search | pgvector |
| Relationship graph | Structured relational tables initially |
| AI processing | Existing provider API for extraction, embeddings, and generation; provider/model not finalized |
| Hosting | Vercel and managed Supabase services were suggested |
| Python | Experiments/evaluation first; separate processing service only if needed |
| External integrations | REST API first; MCP later |

This is a proposed stack, not an installed or implemented configuration. No LLM model, paid plan, region, storage limits, or operating budget was finalized.

The logical modules were identity, relationships, memory, permissions, retrieval/ranking, answer generation, audit, and validation. The backend and database enforce permissions before information is passed to a model.

## 8. Proposed data model

Six initial tables were sketched:

| Entity | Main information discussed |
| --- | --- |
| `profiles` | Auth-linked user ID, display name, creation time |
| `relationships` | Two user IDs, directional labels, pending/accepted/blocked status, creator, acceptance time |
| `memories` | Owner, category, atomic fact, source type/reference, confidence, sensitivity, active/superseded/deleted status, validity dates, timestamps, embedding |
| `memory_grants` | Owner, recipient, relationship, one memory or one category, purpose, active/revoked state, expiry and revocation time |
| `conversations` | User-owned conversation metadata |
| `audit_events` | Actor, action, resource, allowed/denied decision, request ID, metadata, timestamp |

Initial categories: education, career, projects, skills, interests, goals, preferences, important events, and other.

Memories were intended to be small, individually addressable records. Source, owner, dates, confidence, sensitivity, and validity should stay attached to each fact. Conflicting information needs correction or supersession rather than silent replacement by an assumption.

The schema sorted the two user IDs to prevent duplicate relationship pairs and provided labels in both directions. Its labels were illustrative and still need consistent UI meaning. The example `vector(1536)` was only a placeholder to match the eventual embedding model.

The source contains starter SQL and sample policies. They were expressly incomplete, with remaining consistency checks, triggers, privileges, policies, and tests. The later review specifically identified missing exclusion of soft-deleted memories in the example shared-read policy. Treat the SQL as design material, not a deployable security foundation.

## 9. Permission and privacy model

The core rule from the discussion: accepting a relationship does not authorize access to the other person's memory. Access requires a separate grant.

Before another user's fact can be used, the design calls for checking:

1. The requester is authenticated from the server-side session.
2. The relationship is accepted and connects the actual owner and recipient.
3. The grant was issued by the memory owner to that recipient.
4. It is active, unrevoked, and unexpired.
5. It covers the specific fact or category.
6. The memory is active, valid, and eligible for the requested sharing.
7. The requested use fits the grant's purpose.

Row-level security was proposed for all exposed database tables, with separate policies for reads and writes. Owners manage their own memories and grants; recipients cannot change grants issued to them. Relationship creation, invitation acceptance, and access to audit history need their own rules.

The earlier blueprint also called for server-only administrative secrets, schema validation, rate limits, secure sessions, access logs, and permission tests that attempt to access data by changing object IDs. Memory text and uploaded documents are untrusted content; they cannot alter access policy.

The initial pilot was proposed for consenting adults sharing ordinary education, career, project, and goal information. Highly sensitive records and children's profiles were outside that pilot proposal.

**Revocation correction:** revoking permission can stop future authorized retrieval. It cannot make a recipient, an external AI service, a copied document, or a previous chat forget information already disclosed. Cached contexts require renewed authorization checks. A valid demonstration must inspect fresh retrieval, and should not promise that repeating a question in an existing chat erases earlier facts.

## 10. Memory creation and answer generation

Two distinct pipelines were proposed.

**Memory creation:** user-provided text, note, conversation, or selected document → structured fact extraction → schema checks, duplicate/conflict checks → user review and confirmation → storage with metadata and embeddings.

The extraction model should capture explicit, durable facts; avoid inventions and secrets; flag sensitive or conflicting material; return structured output; and leave access decisions to the backend. The MVP would not save every AI conversation sentence automatically.

**Question answering:** authenticated question → resolve the intended connected person → determine the authorized scope → retrieve and rank only eligible facts → assemble facts with sources, dates, and confidence → generate an answer → validate cited memory IDs → record access events.

The proposed hybrid retrieval combined semantic similarity, exact/keyword matching, relationship constraints, recency, confidence, and validity. An illustrative score was `0.55 × vector + 0.25 × keyword + 0.10 × recency + 0.10 × confidence`; these were experimental weights, not measured results.

The source suggested filtered exact retrieval at very small scale and considering a tuned vector index later. No retrieval implementation or evaluation result was recovered.

Answers were to cite the facts used. The backend should reject references to memory IDs outside the authorized result set. Missing and conflicting information should be identifiable rather than filled in as fact.

## 11. Proposed API and repository structure

The suggested routes were:

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/api/relationships/invite` | Invite a user |
| POST | `/api/relationships/accept` | Accept a connection |
| GET | `/api/relationships` | List the requester's connections |
| POST | `/api/memories` | Create a memory |
| GET | `/api/memories` | Read memories within the allowed scope |
| PATCH | `/api/memories/:id` | Update an owned memory |
| POST | `/api/shares` | Create a grant |
| DELETE | `/api/shares/:id` | Revoke a grant |
| POST | `/api/assistant/query` | Ask a contextual question |
| GET | `/api/audit` | Read permitted activity history |

A query example supplied a question and `relationship_id`. The server derives the caller from the session and validates access; a submitted user ID cannot establish identity.

Future MCP tools were sketched as `get_my_profile`, `list_connected_people`, `search_authorized_memories`, and `get_memory_sources`, with the same authorization engine. Provider support, user authorization, transport, and integration details remain to be established.

The proposed repository grouped routes and screens in `app`, interface elements in `components`, logical services in `lib`, database changes/tests in `supabase`, and retrieval question/expected-result datasets in `evaluations`. These directories have not been created as application code here.

## 12. Proposed eight-week development sequence

| Week | Scope | Intended milestone |
| --- | --- | --- |
| 1 | Repository, Next.js, Supabase, accounts, profiles, initial migrations | Working accounts |
| 2 | Invitations, relationship states and labels, two separate sessions | Two connected users |
| 3 | Memory creation, categories, edits/deletion, extraction review, provenance | Persistent personal memory |
| 4 | Individual/category grants, expiry, revocation, database policies and tests | Enforced sharing |
| 5 | Embeddings, semantic/keyword search, duplicate/update behavior | Searchable memory |
| 6 | Query endpoint, authorized retrieval, cited answers | Two-person contextual assistant |
| 7 | Family pilot, unrelated testers, real questions, usability and access failures | Initial user evidence |
| 8 | Onboarding, fixes, deployment, demo, evidence and application materials | Reviewable MVP demonstration |

This was an estimated plan assuming substantial development time, not a start date, delivery commitment, or completed schedule. The later review recommended validating a recurring use case before committing to the full roadmap.

## 13. Demonstration and immediate milestone

The proposed demonstration uses separate father and son sessions. Add confirmed education, career, and project facts to the son's account; connect the accounts; show that the connection alone gives no private access; grant selected categories; ask a question and show the supporting memories; then revoke access and verify that a fresh retrieval excludes those memories.

The most recent proposed implementation milestone was a **working two-account prototype with database-backed permissions**. The three immediate work areas were the database/authorization foundation, the two-user application, and an evaluation set linking questions to expected authorized facts.

## 14. Competition, business model, and market discussion

Competitors or adjacent categories discussed included Mem0, Supermemory, Zep/Graphiti, Prifina, personal knowledge tools, shared AI workspaces, provider-native memory, and possible features built by major assistant providers.

The later review challenged the early originality claims. It referenced a [May 2025 paper](https://arxiv.org/abs/2505.18279) about multi-user memory with private/shared information and changing access permissions, and [Supermemory documentation](https://supermemory.ai/mcp/). These are references from the earlier review, not fresh research performed during this recovery.

The intended differentiation therefore needs specific user and workflow evidence. The earlier review did not establish that the idea has no competitors or that the underlying technical combination is new.

Suggested monetization stages were individual/family subscriptions, developer API usage, and enterprise integration. No pricing, unit economics, paid demand, retention, revenue, or enterprise buyer research was documented.

The earlier valuation discussion used hypothetical ARR at 5–15 times revenue: $10M ARR → $50M–$150M, $50M → $250M–$750M, $200M → $1B–$3B, and $500M → $2.5B–$7.5B. A $5–10B ambition was also discussed. These were speculative scenarios, not a company valuation, market-size estimate, forecast, or investment evidence. Consumer validation would not by itself validate the developer infrastructure business.

## 15. YC strategy and application context

The founder asked whether this could lead to Y Combinator and then worked through application questions. The proposed narrative linked the father-son origin to a permission-controlled context network, stated the idea-stage status honestly, and emphasized the founder's ability to build it.

Suggested application topics covered what the company will make, why the founder chose the problem, competitors, actual progress, initial acquisition through direct outreach/referrals and invitations, and evidence of technical execution. The proposed one-minute founder video was a personal explanation of the founder, problem, solution, initial use case, and next work; it was distinct from a product demo.

The historical discussion cited the Winter 2027 application deadline as **3 November 2026 at 9 a.m. Pakistan time**, and discussed late applications and an in-person January–March batch. It also described a $500,000 standard investment split into $125,000 for 7% and $375,000 via an uncapped MFN SAFE. These are historical claims. The recovery date is 4 November 2026; no current application status, terms, eligibility, or late-application handling was checked. See the original references if needed: [YC apply](https://www.ycombinator.com/apply) and [YC FAQ](https://www.ycombinator.com/faq).

The record does not show that an application or founder video was submitted, a demo recorded, investment offered, or a company incorporated.

Proposed founder evidence in the later discussion included the GitHub account [jamalimubashirali](https://github.com/jamalimubashirali) and projects ARIA, EduAssist, NotesBuddy, SkillSightAI, IAM-Agent, Reachout, and the MUET ORIC website. It also listed merged Code-Khata contributions. The prior assistant reported reviewing 52 public repositories; this number was not rechecked here.

An application draft listed the co-authored paper **EduAssist: Enhancing Academic Skills and Engagement Through Personalization and Gamification**, Pakistan Journal of Engineering and Technology, 9(1), 6–18 (2026), with [this DOI](https://doi.org/10.51846/vol9iss1pp6-18). This is retained as earlier application material, not a new authorship verification.

The user said he had no example of hacking a non-computer system to his advantage and requested a simple honest answer. For entrepreneurship programs and test scores, the previous assistant offered conditional “None to report” drafts; the user did not independently confirm those absences. Do not turn conditional drafts into biographical facts.

## 16. Corrections and unresolved questions

The later assessment is the more cautious interpretation of the earlier plan:

- A personal family experience establishes an observed problem, not frequency, retention, or willingness to pay.
- Existing work is closer than the early enthusiasm suggested. Differentiation needs testing.
- Asking people to rebuild a separate memory profile may undermine the original promise of reusing context already told to an AI. Import and update effort is a central unresolved product question.
- An external integration must use a supported, authorized route. The blueprint does not establish automatic access to anyone's existing private assistant memories.
- Revocation controls future retrieval and cannot retract prior disclosure.
- Starter SQL and policies are incomplete and should not be treated as implemented security.
- Valuation scenarios and a YC application strategy do not establish commercial success or likely acceptance.

Open decisions include the final product name; the first recurring task; the practical import/update path; exact consent and purpose semantics; treatment of category grants when new memories are added; consistency of relationship labels; LLM and embedding choices; cost limits and pricing; implementation of full policies and audit visibility; and the current state of any application or work outside this folder.

## 17. Continuation context

Continue from a global, solo-founder, idea-stage relationship-aware memory product. Preserve the explicit consumer-plus-infrastructure ambition, with a small consumer experience proposed as the initial test. The latest stack proposal is a Next.js modular monolith with Supabase, PostgreSQL, and pgvector; FastAPI and a dedicated graph database are optional later additions.

The central user experience is one person letting a trusted person's assistant retrieve selected, current personal facts with traceable sources. Keep identity, relationship, ownership, permission, relevance, and prior disclosure distinct. Treat the architecture, roadmap, targets, and application text as proposals until actual implementation or user evidence is available.

The recovered record supports a next milestone of validating one recurring task and building a small two-account prototype with enforced grants, fresh retrieval checks, correction, sources, and revocation. No implementation has been started by this context-recovery task.
