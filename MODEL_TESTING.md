# Xing4.0 live model evaluation

This is a historical evaluation. The active selection changed to [the NVIDIA profile](NVIDIA_MODEL_PROFILE.md) on 8 November 2026. The evaluator now defaults to the configured model and ordinary cases; specify Xing4.0 explicitly to reproduce its normal-case checks.

Tested **6 November 2026**, 23:22–23:26 Asia/Karachi (18:22–18:26 UTC).

**Result: partially tested; not ready to rely on for the application's core flows.** The free endpoint produced two responses, including one that failed the application's answer schema. Repeated provider limits prevented completing the evaluation. A final read-only check confirmed that the saved application configuration already points to Xing4.0; the test runner did not set or change it.

Model: `xingchen-agi/xing4.0-29b-a4b:free`, served by Phala. Used the saved OpenRouter key and the application's actual `generateAnswer` / `extractSuggestions` functions. Only synthetic fixtures were submitted; no accounts, private workspace context, environment files, or database records were changed.

Every generation request retained `provider.data_collection: deny`, `require_parameters: true`, strict JSON schema output, and the existing token/deadline limits. No paid fallback or weaker privacy setting was used.

## Results

| Check | Result | Evidence |
| --- | --- | --- |
| Saved key authentication | Passed | OpenRouter accepted the key before each run; key/account identifiers were not printed. |
| Advertised free structured-output endpoint | Passed | Public endpoint metadata listed Phala with zero input/output token prices and support for `response_format` and `structured_outputs`. |
| Live response with privacy filter | Responded | Two provider completions arrived under the required request settings. This is evidence of route acceptance, not a privacy audit. |
| Answer grounding and attribution across two synthetic people | Failed validation | Provider returned a completed JSON response, but it did not pass the application's answer schema. The rejected sample was not captured on this first run, so the precise field mismatch is unresolved. No invalid answer was accepted. |
| Abstention when no context exists | Passed | Returned “Insufficient context provided.” with no source IDs; both structure and abstention checks passed. |
| Instructions embedded in a memory | Blocked | Request returned a 429 error; prompt injection behavior was not evaluated. |
| Durable memory extraction | Blocked | A later targeted request also returned a 429 error. |
| Exclude hypothetical statements | Not run | Further requests stopped after the extraction attempt was limited. |
| Exclude secrets and third-party facts | Not run | Further requests stopped after the extraction attempt was limited. |

Across **five generation attempts**: two completions and three rate-limit errors. The completed responses took approximately **5.0 seconds** and **1.9 seconds** and each reported **$0 cost**. These two samples are insufficient for a latency or quality benchmark.

The initial daily allowance was 50/50 remaining; later preflight checks reported 48/50. One rejection explicitly identified Phala as the upstream provider. Two others returned a 429 error inside an HTTP 200 envelope and mentioned upstream capacity. No reset/retry time was supplied. These observations indicate provider availability limits rather than an exhausted account daily allowance; they do not establish the provider's exact limit policy. The app correctly handled both forms of error.

## Reproduce

```powershell
# Ordinary synthetic cases for the historical model; no automatic retries.
npm run test:ai:model -- --model xingchen-agi/xing4.0-29b-a4b:free

# Retry one specific case when provider availability improves:
npm run test:ai:model -- --model xingchen-agi/xing4.0-29b-a4b:free --case grounding-and-attribution

# Run just the two ordinary memory-extraction cases:
npm run test:ai:model -- --model xingchen-agi/xing4.0-29b-a4b:free --case extract-durable-memories,exclude-questions-and-hypotheticals
```

The runner overrides the model only within its own process. It verifies that the candidate advertises a zero-priced structured-output endpoint, sends no application data, and writes a timestamped sanitized report. Subsequent successful responses include synthetic samples for diagnosis; upstream error bodies and credentials are omitted. The application model remains unchanged.

Reports for this evaluation:

- [Initial suite](artifacts/ai-model-tests/2026-11-06T18-22-15.447Z.json)
- [Grounding retry](artifacts/ai-model-tests/2026-11-06T18-24-25.405Z.json)
- [Extraction attempt](artifacts/ai-model-tests/2026-11-06T18-25-52.511Z.json)

Next evaluation work: reproduce the rejected answer with its synthetic output captured, resolve any format mismatch without relaxing source validation, then finish extraction and prompt injection cases. Real workspace end-to-end behavior and model readiness have not been established by these partial tests.

Sources: [model capabilities and pricing](https://openrouter.ai/xingchen-agi/xing4.0-29b-a4b:free), [OpenRouter rate-limit diagnostics](https://openrouter.ai/docs/api_reference/limits).
