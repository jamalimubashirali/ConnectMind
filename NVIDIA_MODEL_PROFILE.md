# Selected NVIDIA model profile

Selected **8 November 2026** after the founder requested NVIDIA models for every AI role. This supersedes the earlier BGE/Voyage shortlist as the selected development profile.

| Role | OpenRouter model ID | Integration state |
| --- | --- | --- |
| Chat answers and memory suggestions from our user's messages | `nvidia/nemotron-3.5-super-vl:free` | Saved as the active chat configuration; uses the existing OpenRouter adapter |
| Memory/query embeddings | `nvidia/nemotron-3-embed-1b:free` | Integrated: on-demand version/grant-specific PostgreSQL cache and hybrid semantic/keyword retrieval |
| Optional relevance reranking | `nvidia/nemotron-3.5-rerank-8b:free` | Integrated with bounded candidates and fallback; enabled locally for synthetic testing |

All three IDs were verified against OpenRouter's public endpoint API and subsequently responded to live fictional-fixture checks. Chat grounding, missing-information behavior, memory suggestions, embedding relevance, and rerank relevance passed across the recorded runs. These small checks do not establish production readiness. See [the synthetic evaluation](NVIDIA_MODEL_TESTING.md).

Nemotron 3 Embed 1B is the text embedding choice for our initial memory facts. The newer Nemotron 3.5 Embed 1B endpoint reported poor availability during selection (status `-5`, approximately 2.2% reported daily uptime), while Nemotron 3 Embed 1B reported status `0` and 100%. These are time-specific observations, not an uptime guarantee. Evaluate vector dimensions and query/document formatting when implementing the client.

## Saved configuration

The existing `.env` now contains these model settings; the saved key and all unrelated settings were preserved:

```dotenv
OPENROUTER_MODEL=nvidia/nemotron-3.5-super-vl:free
OPENROUTER_EMBEDDING_MODEL=nvidia/nemotron-3-embed-1b:free
OPENROUTER_RERANK_MODEL=nvidia/nemotron-3.5-rerank-8b:free
```

All three model variables are consumed by the app. Reranking requires `AI_RERANK_ENABLED=true`; this workspace enables it for testing. Native embeddings use 2048 dimensions and separate passage/query modes. See [retrieval integration](RETRIEVAL_INTEGRATION.md) for caching, limits, failure handling, and configuration.

Restart an already-running app to pick up changed model configuration. The model selection does not move or replace ConnectedMind's own stored memories.

## Endpoint restrictions

These NVIDIA **free** endpoints explicitly prohibit personal/confidential inputs and state that usage is logged for security and product improvement. Their selection is for development with synthetic fixtures, not approval to send real personal memory to those endpoints. The families may suit the technical roles, but the free hosted terms do not fit a real-person memory deployment.

On 8 November, the founder explicitly authorized sharing wholly fictional examples during building/testing. The fixture-only CLI runners accept `--synthetic`. The integrated app also supports a visible local synthetic-development mode, enabled in this workspace with `CONNECTEDMIND_SYNTHETIC_DATA=true`.

The application defaults to `provider.data_collection: deny`. The synthetic flag allows collection only in `next dev` with an exact loopback origin; production and other origins retain deny. This lets the founder exercise the free models with fictional in-app messages and memories. Use appropriate hosting terms before a real-data pilot.

## Evaluation commands

```powershell
# Show the selected chat model and ordinary cases without making provider requests:
npm run test:ai:model -- --list

# Explicit live checks using only the runners' hardcoded fictional fixtures:
npm run test:ai:model -- --synthetic
npm run test:ai:retrieval -- --synthetic
# One real-provider answer through the app, fixed fictional fixture in the test DB:
npm run test:ai:integration -- --synthetic
```

The model evaluator defaults to the configured chat model and four ordinary conversation/memory cases. The adversarial instruction fixture is not in its default selection. Without `--synthetic`, the chat evaluator retains the application's deny policy. `check:ai` also retains that policy and can report the free route as unavailable.

The original standalone embedding check verified native **2048-dimensional** output with separate `passage` and `query` inputs. The reranker found the relevant fixture, but its single request took approximately 11 seconds; keep it optional while evaluating its added value. Application retrieval is now integrated separately; the live app runner verifies that path rather than only calling the APIs directly.

Sources: [chat model](https://openrouter.ai/nvidia/nemotron-3.5-super-vl:free), [text embedding model and endpoint terms](https://openrouter.ai/nvidia/nemotron-3-embed-1b:free), [reranker and endpoint terms](https://openrouter.ai/nvidia/nemotron-3.5-rerank-8b:free).
