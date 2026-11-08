import type { HistoryMessage, HistoryTurn, SourceDependency } from "../conversation-types.ts";

export const HISTORY_PAIRS = 6;
export const HISTORY_CHARACTERS = 12000;
export const HISTORY_DEPENDENCIES = 512;
export const dependencyKey = (source: SourceDependency) => JSON.stringify([source.ownerId, source.memoryId, source.version, source.contentHash, source.grantId, source.expiresAt]);
export function uniqueDependencies(sources: SourceDependency[]) {
  return [...new Map(sources.map(source => [dependencyKey(source), source])).values()];
}
export function dependenciesAllowed(sources: SourceDependency[], allowed: Set<string>) {
  return sources.every(source => source && allowed.has(dependencyKey(source)));
}
export function conversationHistory(turns: HistoryTurn[], scope: string, allowed: Set<string>) {
  let selected: HistoryTurn[] = [], omitted = false;
  for (const turn of turns) {
    if (turn.state !== "completed" || !turn.answer || turn.scope !== scope || !dependenciesAllowed(turn.dependencies, allowed) || turn.dependencies.length > HISTORY_DEPENDENCIES) {
      // Later independent replies can start a new usable suffix. Descendants of
      // a withdrawn reply carry its dependencies and are excluded as well.
      selected = []; omitted = true; continue;
    }
    selected.push(turn);
    const size = () => selected.reduce((n, item) => n + item.question.length + item.answer!.length, 0);
    while (selected.length > HISTORY_PAIRS || size() > HISTORY_CHARACTERS || uniqueDependencies(selected.flatMap(item => item.dependencies)).length > HISTORY_DEPENDENCIES) {
      selected.shift(); omitted = true;
    }
  }
  const messages: HistoryMessage[] = selected.flatMap(turn => [
    { role: "user" as const, content: turn.question },
    // Source numbers belonged to an earlier request. They must never be confused
    // with the freshly numbered facts in this request.
    { role: "assistant" as const, content: turn.answer!.replace(/\[S[0-9]+\]/g, "").trim() },
  ]);
  return { messages, dependencies: uniqueDependencies(selected.flatMap(turn => turn.dependencies)), omitted };
}
export function retrievalQuestion(question: string, history: HistoryMessage[]) {
  const previous = history.findLast(message => message.role === "user");
  return previous ? (question + "\nPrevious question: " + previous.content).slice(0, 2000) : question;
}
