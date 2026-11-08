import type { AnswerTimings } from "@/lib/ai/metrics";
const seconds = (value: number) => (value / 1000).toFixed(1) + "s";
export function ResponseDetails({ timings }: { timings: AnswerTimings }) {
  return <details className="response-details"><summary>Response details · {seconds(timings.totalMs)}</summary><dl>
    <div><dt>Preparing the conversation</dt><dd>{seconds(timings.stages.prepare ?? 0)}</dd></div>
    {timings.stages.summary!==undefined&&<div><dt>Earlier-message summary within preparation</dt><dd>{seconds(timings.stages.summary)}</dd></div>}
    <div><dt>Memory search, including relevance check</dt><dd>{seconds(timings.stages.retrieval ?? 0)}</dd></div>
    {timings.stages.rerank !== undefined && <div><dt>Relevance check within memory search</dt><dd>{seconds(timings.stages.rerank)}</dd></div>}
    <div><dt>Writing the answer</dt><dd>{seconds(timings.stages.chat ?? 0)}</dd></div>
    <div><dt>Model requests</dt><dd>{timings.providerCalls}</dd></div>
  </dl><p>Server generation time. Memory-search details are included in its total.</p></details>;
}
