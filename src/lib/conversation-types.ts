import type { ContextFact } from "./preview-model.ts";
import type { RetrievalInfo } from "./ai/retrieval.ts";
import type { AnswerTimings } from "./ai/metrics.ts";

export type SourceDependency = {
  memoryId: string; ownerId: string; version: number; contentHash: string;
  grantId: string | null; expiresAt: string | null;
};
export type HistoryMessage = { role: "user" | "assistant"; content: string };
export type SavedReply = {
  text: string; facts: ContextFact[]; sourceIds?: string[]; model?: string;
  mode: "ai" | "context-only"; retrieval?: RetrievalInfo;
  history?: { turnsUsed: number; omitted: boolean; summaryUsed?:boolean; summarizedTurns?:number; summaryThrough?:number; notice?:string };
  timings?: AnswerTimings;
};
export type ConversationSummary = {
  id: string; title: string; createdAt: string; updatedAt: string;
  turnCount: number; processing: boolean; lastTurnId: string | null;
  matchPreview?: string;
};
export type ConversationTurn = {
  id: string; assistantId: string; sequence: number; question: string; scope: string;
  state: "processing" | "completed" | "failed"; attemptId: string; createdAt: string;
  reply: SavedReply | null; error: string | null; extractionComplete: boolean;
  historyAllowed: boolean;
  progressStage?: "preparing" | "searching" | "ranking" | "answering" | "saving";
  rerankEnabled?: boolean;
};
export type ConversationPage = { conversation: ConversationSummary; turns: ConversationTurn[]; beforeSequence: number | null };
export type ConversationList = { conversations: ConversationSummary[]; nextCursor: string | null };
export type SendTurn = { turnId: string; attemptId: string; question: string; scope: string; afterTurnId: string | null; rerank?: boolean };
export type HistoryTurn = { question: string; answer: string | null; scope: string; state: string; dependencies: SourceDependency[] };
