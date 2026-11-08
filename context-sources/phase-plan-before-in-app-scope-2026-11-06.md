# Phase 1: prove the living context network

Proposed on **4 November 2026**. This is the original recommended feasibility plan, not a delivery commitment.

**Implementation update, 6 November 2026:** the local account, persistence, invitation, permission, version-update, and withdrawal foundation is built. OpenRouter answer generation and explicit extraction from the user's message are implemented and tested through a synthetic provider, including private review and in-flight withdrawal. The saved key authenticates and the model is now configured as free Xing4.0. A partial live synthetic evaluation returned one passing abstention check, one rejected answer format, and repeated provider rate limits that prevented completing extraction and injection checks. Live model validation, selected-text import, external assistant integration, pilot usability, and real-data release gates remain. See [verification](VERIFICATION.md) and [model testing](MODEL_TESTING.md).

## Objective

Demonstrate that two people can maintain separate personal AI memories, connect through an accepted relationship, and let their assistants use selected current context across that relationship.

The complete loop to prove is:

**Capture → remember → connect → authorize → retrieve → update → withdraw.**

This phase preserves the living network vision. Fixed, approved versions are a way to control what crosses a boundary; the experiment must also demonstrate ongoing memory capture and later updates. A static shared document alone does not test the intended experience.

Suggested timebox: approximately **10 focused working days** for a bounded feasibility sprint. External account access and implementation findings may require more time. Keep unfinished work visible rather than weakening the test to meet the estimate.

Related evidence: [project context](PROJECT_CONTEXT.md), [critical review](CRITICAL_REVIEW.md), and [risk register](RISK_REGISTER.md).

## 1. Define the experience and rules

Write a short product contract before building screens. Specify:

- Each person has an independent account and private persistent memory.
- Relationship acceptance and access authorization are separate.
- A connection label is a user assertion, not identity or family verification.
- A person chooses which facts another account can use.
- Extracted facts begin as suggestions requiring review.
- An edit creates a new fact version.
- In the initial experiment, new facts and substantive updates require explicit approval before becoming visible to the other person.
- Current authorized versions are used for fresh queries; earlier assistant replies are not blindly replayed as current memory.
- Withdrawal blocks fresh retrieval after it commits; previously delivered information cannot be recalled.
- Source documents stay private unless separately authorized.
- Multi-hop access and onward sharing are outside the experiment.

This is an initial consent model. Whether users want carefully scoped automatic updates is an interview question and a later design decision.

Deliverable: one-page rules and a state diagram covering candidate → confirmed private → approved shared version → updated/withdrawn/deleted.

## 2. Prove how context enters and leaves the system

Run separate tests for the input and output directions:

| Direction | Experiment | What it establishes |
| --- | --- | --- |
| New personal memory | A person discusses a goal in our controlled assistant; the system proposes and stores a reviewed fact | We can accumulate memory from conversations we operate |
| Existing context | Import selected text from a previous conversation and review the result | We can reuse some existing context, with measured user effort |
| Connected retrieval | The other account asks a question; only its currently authorized context is returned | The core cross-person permission boundary works |
| External assistant | Timebox a read-only connection from one supported client to synthetic authorized context | Evidence of a real integration path, or a documented platform dependency |

Record input formats, user steps, account/workspace requirements, supported operations, authorization method, retained output expectations, and failures.

Do not treat a tool available inside this Codex chat as proof that an independent application has the same capability. Official documentation establishes a custom MCP integration route, subject to restrictions; broad access to existing private memories remains to be separately demonstrated. [Official OpenAI documentation](https://developers.openai.com/api/docs/guides/custom-mcp-server).

An external client reading ConnectedMind is also a different direction from ConnectedMind reading that client's entire historical memory. Mark each direction separately in the feasibility record.

If external access is unavailable, the phase can still produce useful evidence from a controlled application. Before committing to the full MVP, explicitly decide whether an app-first route still delivers enough of the original benefit.

## 3. Build one small, complete demonstration

Use synthetic information first, three test identities (son, father, unrelated user), two main account sessions, one model provider, and a small set of facts.

The demonstrated experience should be:

1. The son discusses an education or career plan with his assistant.
2. The system proposes a durable memory; he confirms/corrects it.
3. The fact survives a new session.
4. The father and son accept a connection. No private fact becomes accessible yet.
5. The son authorizes selected fact versions for his father.
6. The father's assistant answers a relevant question using approved facts and shows their sources and dates.
7. The son changes a plan. The change initially stays private.
8. He approves sharing the update. A fresh question uses the current version and handles the superseded one correctly.
9. The son withdraws access. A fresh request no longer retrieves his context.
10. The unrelated account cannot access that context at any point.

The father may have his own private facts too. The request should clearly distinguish the father's own context from the son's authorized context. Keep actor, fact subject, source and version separate.

Use independent questions for the first cross-person answer path. Personal memory should persist; recipient answer history need not be persisted. This limits follow-up conversation initially and must be assessed as a usability tradeoff.

Recommended technology: the existing Next.js/TypeScript, Supabase Auth and PostgreSQL direction, with a server-only authorization/data layer. For a few facts, load the complete allowed set within a token limit. Add vector search only if it improves a measured problem.

Permission filtering can be enforced during database-backed retrieval; the model must not decide which private rows to reveal. [Supabase RAG with permissions](https://supabase.com/docs/guides/ai/rag-with-permissions).

## 4. Test the boundaries with synthetic data

These are proposed checks to implement with the demonstration, not results already obtained.

| Check | Expected result |
| --- | --- |
| Persistent own memory | The son can recover his confirmed fact in a new session |
| Connection without a grant | Father receives none of the son's private facts |
| Approved retrieval | Father receives only approved current fact versions and permitted source labels |
| Unrelated account or altered object ID | No unauthorized result |
| New fact in the same category | It remains private until explicitly approved |
| Updated fact | Old shared version remains the existing disclosure until an explicit update; afterward fresh retrieval uses the new active version |
| Revocation, expiry or disconnection | Fresh requests retrieve no withdrawn context |
| Historical answer reuse | A previously generated answer cannot silently reintroduce withdrawn material into a new model request |
| Mid-generation withdrawal | Document already-dispatched provider data; prevent release where the policy changed before the final check |
| Deleted fact or cancelled import job | No future retrieval or resurrection through a retry |
| Source link access | Approved fact access does not expose the private transcript |
| Session switching | Account changes do not reuse another account's cached context |
| Prompt injection | Imported instructions cannot change permissions or access other people |
| Unsupported question or contradiction | Answer identifies missing/conflicting evidence rather than inventing a personal fact |

If the external client experiment proceeds, test account linking, token audience, scope, recipient binding and independent client/share revocation. Use the current protocol and SDK guidance; do not improvise token passthrough. [MCP security guidance](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices).

## 5. Test whether the experience is wanted

During the sprint, interview approximately **five unrelated adult pairs** about recent real situations. This is an initial qualitative sample, not market validation.

Begin with what they did last time, how often it happens, and what context they had to repeat. Then show a clickable version using invented data and interview each person about:

- What information they would share and with whom.
- Whether they understand future updates and withdrawal.
- Whether reviewing proposed memories is tolerable.
- Whether they would move some conversation into this product.
- Whether importing selected context preserves enough convenience.
- What recurring task would bring them back.
- How the experience compares with a shared background document.

Do not put their real private material into the experimental service until the relevant real-data release checks are satisfied. A more polished interface should not substitute for clear answers to these questions.

## Suggested order and outputs

| Work block | Approximate effort | Output |
| --- | --- | --- |
| Product contract and state model | 1–2 days | Rules, sharing/update semantics, clickable critical flow |
| Integration feasibility | 2–3 days, timeboxed | Evidence for input and output paths; supported/unsupported/unknown matrix |
| Controlled memory-network demonstration | Remaining sprint time | Runnable narrow path with persistent memory, sharing and updates |
| Boundary checks and synthesis | Throughout, with final review | Test results, observed costs/latency, unresolved blockers and next decision |
| Pair interviews | Scheduled throughout | Notes and changes supported by observed behavior |

These blocks may overlap. If a difficult input/integration dependency consumes the timebox, report it and adjust the next scope; do not present a partial happy-path demo as proof of the complete loop.

## Exit decision

Proceed to an MVP build when:

1. At least one practical context-input path is demonstrated and its effort is understood.
2. Separate personal memory, approved cross-person use, updates and withdrawal work in the controlled demonstration.
3. The defined authorization/lifecycle tests pass for the demonstrated scope.
4. Independent people understand the controls and identify a credible repeat use case.
5. The team has explicitly chosen its first delivery path: controlled application first or a verified external-client route.
6. Remaining platform, retention, cost and usability dependencies are documented.

Passing these checks supports building the next experiment; it does not establish production security or paid demand.

If input effort is unacceptable, prioritize capture/import. If people resist connecting, revisit the workflow or initial segment. If updates make consent confusing, revise the sharing model. If only external-client access is blocked, evaluate the app-first experience against the original convenience goal. If no recurring value appears, change the entry use case before expanding the platform.

The intended result of this phase is an evidence-backed decision and a working demonstration of **living, permission-controlled context between two people**.

