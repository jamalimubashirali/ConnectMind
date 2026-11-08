# ConnectedMind design specification — first interactive version

Prepared 4 November 2026; backend update 6 November 2026. Working product name: ConnectedMind. The workspace remains named ConnectMing.

## Current implementation

The founder-confirmed target is a ChatGPT-like chat application with ConnectedMind's own persistent memory and an OpenRouter model behind it. Memory capture is from conversations in this app. External providers' saved memory is optional future work. See [product scope](PRODUCT_SCOPE.md).

The original visual direction and four destinations now serve two modes. `/` requires a verified account and uses PostgreSQL-backed memories, connections, grants, and activity. `/preview` retains the sample-data design exercise. The account switch and localStorage exist only in preview mode.

Account and recovery screens continue the forest/ivory palette. Invitations require explicit acceptance using the invited verified email. Replies distinguish context retrieval from AI answers and show the model and sources. The composer explains saved private conversations and follow-ups. The sidebar lists chats with rename/delete controls. Failed replies expose retry, and source-linked memory review can reopen the original message. Sharing review still freezes displayed versions/revision so refresh cannot silently change consent.

The OpenRouter phase adds **Find memories in this message** below the user's own message. It creates private suggestions; a separate review queue exposes their verbatim evidence and editable text/category. Confirmation makes a memory usable privately. Sharing still requires a separate publication. No automatic extraction call runs after every answer. Provider configuration status is distinguished from successful live generation. The founder's NVIDIA chat, embedding, and optional reranking models are now integrated. Answers identify semantic/keyword matching, successful reranking, and coverage/fallback notices. A visible synthetic-development banner explains the local fictional-data mode; production retains the default deny policy. The full live retrieval/answer path passed a fictional-fixture check. Earlier desktop/mobile browser checks used a synthetic provider; this update additionally verifies the rendered banner and key boundary through HTTP, without claiming a new visual browser review.

The following original sections describe the design and preview. Current setup and implementation boundaries are in [README](README.md), with evidence in [verification](VERIFICATION.md).

## Product experience

A person builds persistent context with a personal assistant. Trusted people connect their accounts, approve the facts their assistants can use, and keep that context current through reviewed updates.

The interface organizes this experience around four destinations:

| Destination | Purpose | Implemented preview behavior |
| --- | --- | --- |
| Your assistant | Ask with personal and authorized connected context | Scoped sample conversations, available-source panel, account-specific conversation state, fresh source construction |
| Memory | Inspect and correct remembered context | Private facts, review suggestions, categories/search, add/edit/remove, incoming shared facts, version indicators |
| People | Understand connections and control access | Directional sharing counts, exact version selection, visible expiry, explicit publication, withdrawal explanation, local sample invitations |
| Activity | Understand changes and context use | Owner-specific memory/sharing/access events, filtered timeline, no disclosure of a recipient’s private question |

The desktop right panel explains what context is available. On smaller screens, that information remains accessible through Memory and People. Navigation becomes a mobile drawer.

## Visual direction

Use warm, quiet surfaces and a deep forest sidebar. The product should feel personal, composed, and understandable. The assistant and the information being used receive more emphasis than metrics or a large graph.

- Canvas: warm off-white, #f8f9f5.
- Sidebar: deep forest, #203c32.
- Primary action: muted forest green.
- Secondary accents: pale sage, warm sand and soft lilac.
- Typography: locally available system sans for interface/body; restrained serif emphasis in the welcome illustration area.
- Icons: consistent Lucide outline icons.
- Shapes: 7–14px corner radii; clear borders; light shadows limited to floating UI.
- Motion: subtle state transitions, with reduced-motion support.
- No remote fonts or image services are required.

Readability refinements increase body/support text sizes and darken faint copy from the initial visual pass. Keyboard focus, form labels, native modal focus handling, text state labels and responsive spacing are included. Production accessibility still requires a broader audit.

The small connection illustration conveys accepted relationships and permission boundaries. It is secondary to actual conversational and sharing controls.

## Memory lifecycle

A suggested memory requires review. Confirmation keeps it private. A direct note is saved privately.

Editing creates a new version. Existing recipient grants retain the previously approved version. The UI marks unpublished changes in Memory and People.

Publishing a sharing update selects exact current versions and a named recipient. The recipient’s next question uses those versions. Newly added memories are not included automatically.

Archiving removes a memory from active context and deactivates its grants in both modes. Historical versions remain stored. A full deletion/retention process is not implemented.

## Connection and consent design

A connection creates the possibility of sharing. It does not itself grant memory access.

The sharing dialog shows:

- The named sample recipient and relationship label.
- The complete selected text, category, and version of each memory.
- A visible marker when an existing memory has changed.
- An access duration of 7, 30 or 90 days.
- A statement that original conversations/documents remain private.
- An explicit publish action.
- A separate stop-sharing action with an explanation of prior disclosure.

The preview starts with accepted sample connections and creates sample invitations without email. Authenticated workspaces start with no connections, send invitations to local Mailpit, and require explicit acceptance by the invited verified account. Relationship labels are user assertions, not verified family or professional authority.

## Conversation and disclosure behavior

The prototype constructs each sample response from the current permitted fact set. It never feeds previous replies back into the next question. Old visible replies remain prior disclosures.

The available-context panel and source labels distinguish a person’s own memory from facts shared by another account. When permission is withdrawn, a fresh question no longer retrieves the withdrawn facts.

Preview answers remain labelled “Sample response.” Authenticated chats are saved privately, reopen after reload/sign-in, and use bounded recent turns for follow-ups. Reply-source dependencies propagate through history so withdrawn context cannot re-enter inference through a later derived answer. Memory review links to the original saved user message. [The conversation implementation](CONVERSATIONS_IMPLEMENTATION.md) records behavior, tests, real-model evidence, and screenshots.

## Preview accounts and data

Mubashir, Ahmed and Sara are sample identities for the product flow. Ahmed and Sara’s names are illustrative and do not identify the user’s actual father or mentor. The seeded career/education material includes invented scenario details.

The visible account switch lets a reviewer inspect both sides of the same sharing decision. It is not an authentication control. Browser-local storage contains all sample data; no privacy or isolation guarantee applies to that storage.

## Implementation foundation

The app uses Next.js 16.4.5, React 19.3.1 and TypeScript. The preview model remains independently testable. The shared interface dispatches authenticated actions to validated server routes and refreshes authorized database projections. Pending controls, version/revision conflicts, and refresh sequencing prevent silent overwrites.

Docker Compose runs PostgreSQL 17/pgvector and local Mailpit, with loopback bindings and persistent volumes. The interface uses server routes; credentials stay server-side. PostgreSQL stores scoped versioned vectors and conversation history. Retrieval uses exact cosine search and keyword fusion.

Better Auth now provides email/password accounts and database-backed sessions. PostgreSQL runtime roles separate identity and application tables. The trusted server obtains a verified session and sets transaction-local actor settings for row-level policies. This is plain PostgreSQL with pgvector, not a Supabase installation; policies do not depend on auth.uid().

## Original engineering sequence — status updated

1. Implemented locally: account sessions, verified invitations, and password recovery.
2. Implemented locally: private note memories, immutable fact versions, published shared text, and grants. Original document storage remains future work.
3. Implemented locally: validated server operations, database constraints/policies, and verified requester identity.
4. Implemented for authenticated workspaces: validated backend operations. Preview remains isolated.
5. Implemented in the app: OpenRouter response generation and memory suggestions from the user's own messages; live model validation remains partial.
6. Implemented: saved private conversations, multi-turn context, safe retry/replay, and original-message links for memory review. Next evaluate broader quality, latency, and lifecycle work.
7. Recheck the critical-review release gates before a real-data pilot.

The preview establishes the visual foundation. The authenticated local backend now implements its manual memory and permission loop; it remains an early local implementation with the remaining release gates described in README.
