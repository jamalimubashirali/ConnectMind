# Paired NVIDIA quality evaluation

Observed **9 November 2026, Pakistan time** (artifact timestamps use 8 November UTC). All content was wholly fictional. The selected free NVIDIA chat, 2048-dimensional embedding, and rerank models were unchanged. Runs used temporary accounts only in `connectedmind_test`; every account was removed and its server stopped. No adversarial or external-provider-memory scenario was run.

## Results, including defects

| Scenario | Rerank off | Rerank on |
| --- | --- | --- |
| Paraphrased planner recall, original instruction | Correct fact/citation, **presentation failure**, 5.889s | Clean answer, 7.531s |
| Missing exact launch date | Correctly acknowledged missing date, 9.968s | Correctly acknowledged missing date, 3.566s |
| Current version: 2028 supersedes 2027 | Clean answer citing version 2, 8.150s | Correct year/citation, **presentation failure**, 3.982s |
| Paraphrased recall after format clarification | Clean answer, 6.578s | Clean answer, 11.074s |

The original rubric passed six factual/source checks but missed two presentation defects: one reply appended unfinished `sources: [` metadata and another attached a stray token directly to a citation. The frozen reports remain unchanged. An [offline addendum](artifacts/ai-quality-tests/review-2026-11-08T19-39-36.965Z.json) applies the shared presentation check to their actual saved text: **four pass, two quality failures**. These are model-quality failures despite correct facts and valid source IDs.

The answer instruction was clarified and a shared guard now rejects both observed patterns before saving or returning a reply. Closed code examples are excluded from the prose check. The [focused version 3 comparison](artifacts/ai-quality-tests/2026-11-08T19-38-43.857Z.json) passed both variants after the instruction change, including format and the exact relevant citation. Those recorded answers also pass the final app guard offline; a loopback integration scenario verifies rejection before persistence. This is two passing live samples, not proof that the endpoint is consistently reliable.

An earlier [initial run](artifacts/ai-quality-tests/2026-11-08T19-23-33.862Z.json) prepared two vectors but received HTTP 502 on its first chat sample and stopped after **three calls**. That report predates detailed output-failure classification and did not retain enough information to distinguish the specific 502 cause. It marks the remaining samples unavailable; they were not executed. Later runner versions classify invalid model output separately from provider/allowance and application failures.

## Latency and usage

These are wall-clock times from a development server, with prepared memory, fixed off/on order, and one sample per variant. They include development/network work beyond server timing spans. Reranking itself took **4.704s** in the last on sample. Provider variation also made some on samples faster overall. This does not establish a quality improvement, general latency difference, percentile, or production throughput. Keep reranking optional; the existing local setting remains enabled for testing, with a per-message off switch.

Actual provider dispatches across the four runs: **3 + 11 + 7 + 6 = 27**. The last three reports contain **eight completed answers**: six clean under the revised rubric, two earlier presentation failures. No paid fallback, model switch, automatic answer retry, or real application data was used.

Reports:

- [Original two-case run, 11 calls](artifacts/ai-quality-tests/2026-11-08T19-25-39.092Z.json)
- [Current-version run, 7 calls](artifacts/ai-quality-tests/2026-11-08T19-27-42.695Z.json)
- [Offline presentation correction, zero calls](artifacts/ai-quality-tests/review-2026-11-08T19-39-36.965Z.json)
- [Post-clarification pair, 6 calls](artifacts/ai-quality-tests/2026-11-08T19-38-43.857Z.json)

## Reproduce and extend

```powershell
npm run test:ai:quality -- --list
npm run test:ai:quality -- --synthetic
npm run test:ai:quality -- --synthetic --case=updated-year
npm run test:ai:quality -- --synthetic --all --max-calls=27
```

The four-case catalog includes conversation-only nickname recall. Its new paired variant was not completed in this phase; the earlier saved-conversation live test remains separate historical evidence. Broader recall/abstention datasets, long-history tests, more distractors, repeated latency samples, and real-user workflow testing remain follow-on work. The app guard covers specific observed formatting failures, while unsupported statements and other model defects still require broader evaluation.
