export type TimingStage = "prepare" | "summary" | "retrieval" | "queryEmbedding" | "vectorSearch" | "rerank" | "chat";
export type AnswerTimings = { totalMs: number; stages: Partial<Record<TimingStage, number>>; providerCalls: number };
export class AnswerClock {
  private started = performance.now();
  private stages: AnswerTimings["stages"] = {};
  providerCalls = 0;
  async measure<T>(stage: TimingStage, work: () => Promise<T>): Promise<T> {
    const start = performance.now();
    try { return await work(); }
    finally { this.stages[stage] = (this.stages[stage] ?? 0) + Math.max(0, Math.round(performance.now() - start)); }
  }
  snapshot(): AnswerTimings { return { totalMs: Math.max(0, Math.round(performance.now() - this.started)), stages: { ...this.stages }, providerCalls: this.providerCalls }; }
}
