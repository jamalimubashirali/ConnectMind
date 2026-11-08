# NVIDIA synthetic development checks

**Later integration, 8 November:** application retrieval and a guarded local synthetic mode are now implemented. See [integration behavior](RETRIEVAL_INTEGRATION.md) and [current verification](VERIFICATION.md). The standalone results below record the preceding model-selection checkpoint.

Tested **8 November 2026, 12:42–12:49 UTC** (17:42–17:49 Asia/Karachi), after the founder explicitly authorized sending wholly invented examples to the free providers during development.

**Result: all three selected endpoints responded, and the ordinary synthetic checks passed across the runs below.** These are small API smoke checks, not a production-readiness or general quality benchmark. Embedding and reranking are not yet integrated into application retrieval.

## Scope and routing

Only hardcoded fictional people, projects, questions, and memory facts were sent. The scripts did not read application accounts, memories, conversation history, or workspace documents. No adversarial instruction fixture was selected.

`--synthetic` permits `provider.data_collection: allow` inside the fixture-only CLI runners. The chat evaluator still uses the real `generateAnswer` and `extractSuggestions` functions, strict structured output, citation/evidence validation, and their normal time/token limits. The application adapter still requires `data_collection: deny`; this CLI exception does not enable a free NVIDIA route for ordinary application requests. The user's key, saved model settings, and databases were unchanged by testing.

## Results

| Role/check | Result | Evidence |
| --- | --- | --- |
| Chat: answer using two fictional people's facts | Passed | Gardening project and robotics plans/year attributed to the correct source IDs; application schema accepted the response. |
| Chat: missing information | Passed | Declined to invent a university and returned no citations. |
| Memory suggestions from our user's message | Passed | Retained TypeScript/gardening interests with exact evidence; excluded the temporary milk reminder. |
| Questions and hypotheticals | Passed | Returned no factual memory suggestions. |
| Embedding retrieval | Passed | `nvidia/nemotron-3-embed-1b:free` returned finite, nonzero **2048-dimensional** vectors. Separate `passage` and `query` requests ranked the relevant gardening fact first among three candidates (cosine approximately 0.496 versus 0.113 and 0.061). |
| Rerank relevance | Passed | `nvidia/nemotron-3.5-rerank-8b:free` returned valid indices/scores and put the relevant gardening fact first. The relevant candidate was last in the input list. |

Five chat/extraction calls and four embedding/rerank calls completed with HTTP 200; each reported **$0 cost**. Chat/extraction requests took approximately 1.7–6.1 seconds, the two fully validated embedding requests 0.6 and 0.5 seconds, and the rerank request 11.0 seconds. One rerank sample is insufficient for a latency benchmark, but this extra delay supports keeping reranking optional until its benefit is measured.

Two initial checker failures were corrected without weakening application validation:

- The missing-information assertion did not recognize “does not include information.” The answer itself correctly abstained. The assertion now recognizes that wording, and a targeted live check passed.
- The embedding response reports the internal alias `private/openrouter/nvidia/nemotron-3-embed-1b`. The checker now normalizes that specific prefix and the `:free` suffix while still checking the model identity. The two-call embedding check then passed.

Original failed reports remain intact so the corrections are visible:

- [Initial four chat cases](artifacts/ai-model-tests/2026-11-08T12-42-37.483Z.json)
- [Passing missing-information check](artifacts/ai-model-tests/2026-11-08T12-48-49.225Z.json)
- [Initial retrieval check, including passing rerank](artifacts/ai-retrieval-tests/2026-11-08T12-47-46.820Z.json)
- [Passing embedding retrieval check](artifacts/ai-retrieval-tests/2026-11-08T12-48-37.676Z.json)

## Reproduce with fictional fixtures

```powershell
# Dry runs: print the models, fixed fixtures/cases, and policy; no endpoint calls.
npm run test:ai:model -- --list --synthetic
npm run test:ai:retrieval -- --list --synthetic

# Live fixture-only checks; no automatic retries or paid-model fallback.
npm run test:ai:model -- --synthetic
npm run test:ai:retrieval -- --synthetic
```

The chat runner defaults to four ordinary cases. The retrieval runner makes at most three inference calls and supports `--case embedding-query-document-retrieval` or `--case rerank-relevance`. Both save sanitized reports. Full vectors and upstream error bodies are not saved by the retrieval runner.

Next product work remains persistent private conversations and multi-turn context, followed by version-aware semantic memory indexing/retrieval. Reranking should be enabled only after comparing relevance and latency against the simpler baseline.

Request formats: [OpenRouter embeddings](https://openrouter.ai/docs/api/api-reference/embeddings/create-embeddings), [NVIDIA query/passage input modes](https://docs.api.nvidia.com/nim/reference/nvidia-nemotron-3-embed-1b-infer), [OpenRouter reranking](https://openrouter.ai/docs/api/api-reference/rerank/create-rerank).
