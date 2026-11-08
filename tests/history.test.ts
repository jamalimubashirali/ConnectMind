import test from "node:test";
import assert from "node:assert/strict";
import { conversationHistory, dependencyKey, HISTORY_CHARACTERS, retrievalQuestion } from "../src/lib/ai/history.ts";
import { generateAnswer, ProviderError } from "../src/lib/ai/openrouter.ts";
import type { HistoryTurn, SourceDependency } from "../src/lib/conversation-types.ts";
const source: SourceDependency = { memoryId: "memory-id", ownerId: "owner-id", version: 2, contentHash: "a".repeat(64), grantId: "grant-id", expiresAt: "2026-12-01T00:00:00.000Z" };
const turn = (question: string, answer: string, dependencies: SourceDependency[] = []): HistoryTurn => ({ question, answer, dependencies, scope: "all", state: "completed" });
test("conversation context preserves turn order and removes obsolete source numbers", () => {
  const result = conversationHistory([turn("I am building a garden planner.", "Try a small planting calendar. [S7]", [source])], "all", new Set([dependencyKey(source)]));
  assert.deepEqual(result.messages, [{ role: "user", content: "I am building a garden planner." }, { role: "assistant", content: "Try a small planting calendar." }]);
  assert.equal(result.omitted, false); assert.deepEqual(result.dependencies, [source]);
});
test("withdrawn dependencies exclude derived replies, including uncited ancestors, while independent later turns recover", () => {
  const old = turn("What was shared?", "A fictional robotics plan.", [source]);
  const derived = turn("Expand on that.", "An explanation without citations.", [source]);
  const result = conversationHistory([old, derived, turn("New topic: gardening.", "Try a small vegetable plot.")], "all", new Set());
  assert.equal(result.omitted, true); assert.equal(result.messages.length, 2);
  assert(!JSON.stringify(result.messages).includes("robotics") && !JSON.stringify(result.messages).includes("Expand on that"));
  assert.deepEqual(result.dependencies, []);
  for (const changed of [{ ...source, version: 3 }, { ...source, grantId: "new-grant" }, { ...source, contentHash: "b".repeat(64) }, { ...source, expiresAt: "2026-12-02T00:00:00.000Z" }]) {
    assert.equal(conversationHistory([old], "all", new Set([dependencyKey(changed)])).messages.length, 0);
  }
});
test("history obeys scope, complete-pair, count, character, and dependency limits", () => {
  const scope = { ...turn("Another person's topic", "Private discussion."), scope: "other-person" };
  const failed = { ...turn("Unanswered", ""), state: "failed" };
  const result = conversationHistory([scope, failed, ...Array.from({ length: 20 }, (_, i) => turn("Question " + i, "x".repeat(2100)))], "all", new Set());
  assert(result.messages.length <= 12); assert(result.messages.reduce((n, message) => n + message.content.length, 0) <= HISTORY_CHARACTERS);
  assert(!JSON.stringify(result.messages).includes("Private discussion")); assert(result.omitted);
  const many = Array.from({ length: 513 }, (_, i) => ({ ...source, memoryId: String(i) }));
  assert.equal(conversationHistory([turn("Q", "A", many)], "all", new Set(many.map(dependencyKey))).messages.length, 0);
});
test("follow-up retrieval uses a bounded previous user question without copying prior assistant text", () => {
  const query = retrievalQuestion("Expand on that", [{ role: "user", content: "My gardening project" }, { role: "assistant", content: "A prior response" }]);
  assert(query.includes("gardening") && !query.includes("A prior response"));
  assert(retrievalQuestion("q".repeat(2000), [{ role: "user", content: "x".repeat(2000) }]).length <= 2000);
});
test("chat sends only server-assembled bounded history and keeps source IDs scoped to the current request", async () => {
  const history = [{ role: "user" as const, content: "I am learning TypeScript." }, { role: "assistant" as const, content: "Try a gardening planner." }];
  let calls = 0;
  const fetcher = (async (_url, options) => {
    calls++; const payload = JSON.parse(options!.body as string);
    assert.deepEqual(payload.messages.slice(1, -1), history);
    assert.deepEqual(JSON.parse(payload.messages.at(-1).content), { question: "Expand on that.", context: [] });
    assert.deepEqual(payload.provider, { data_collection: "deny", require_parameters: true });
    return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ answer: "Build a simple planting calendar.", citations: [] }) } }] });
  }) as typeof fetch;
  await generateAnswer("Expand on that.", [], {}, { OPENROUTER_API_KEY: "unit-only", OPENROUTER_MODEL: "test/model" }, fetcher, undefined, history);
  await assert.rejects(generateAnswer("Question", [], {}, { OPENROUTER_API_KEY: "unit-only", OPENROUTER_MODEL: "test/model" }, fetcher, undefined, [{ role: "user", content: "x".repeat(12001) }]), ProviderError);
  assert.equal(calls, 1);
});
