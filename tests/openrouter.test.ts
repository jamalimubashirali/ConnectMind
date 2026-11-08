import test from "node:test";
import assert from "node:assert/strict";
import {
  aiSettings,
  dailyLimit,
  extractSuggestions,
  generateAnswer,
  ProviderError,
  selectFacts,
} from "../src/lib/ai/openrouter.ts";
import type { ContextFact } from "../src/lib/preview-model.ts";
const env = {
  OPENROUTER_API_KEY: "unit-test-only",
  OPENROUTER_MODEL: "test/model",
};
const fact: ContextFact = {
  id: "private-database-id",
  ownerId: "owner-id",
  version: 4,
  text: "I am learning robotics.",
  category: "Goals",
  source: "A private note",
  shared: true,
};
const reply = (value: unknown, finish_reason = "stop") =>
  Response.json({
    choices: [{ finish_reason, message: { content: JSON.stringify(value) } }],
  });
const fake = (response: Response) => (async () => response) as typeof fetch;

test("provider settings expose model metadata only and reject malformed configuration", () => {
  assert.deepEqual(aiSettings(env), {
    enabled: true,
    provider: "OpenRouter",
    model: "test/model",
    syntheticData: false,
  });
  assert.equal(
    aiSettings({ ...env, OPENROUTER_MODEL: "sk-or-secret" }).model,
    null
  );
  assert.equal(aiSettings({ OPENROUTER_MODEL: "test/model" }).enabled, false);
  assert.equal(dailyLimit({ AI_DAILY_REQUEST_LIMIT: "1000000" }), 20);
  assert.equal(dailyLimit({ AI_DAILY_REQUEST_LIMIT: "5" }), 5);
});
test("answer request minimizes context, treats it as data and requires a non-training structured provider", async () => {
  let payload: Record<string, any> = {};
  const fetcher = (async (url, init) => {
    assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
    assert.equal(init?.redirect, "error");
    payload = JSON.parse(init!.body as string);
    return reply({
      answer: "Explore a small robotics project [S1].",
      citations: ["S1"],
    });
  }) as typeof fetch;
  const result = await generateAnswer(
    "What could I learn next?",
    [fact],
    { "owner-id": "Alex" },
    env,
    fetcher
  );
  assert.equal(result.mode, "ai");
  assert.deepEqual(result.sourceIds, ["S1"]);
  assert.equal(result.facts[0].version, 4);
  assert.deepEqual(payload.provider, {
    data_collection: "deny",
    require_parameters: true,
  });
  assert.equal(payload.response_format.json_schema.strict, true);
  const input = payload.messages[1].content;
  assert(
    !input.includes(fact.id) &&
      !input.includes(fact.ownerId) &&
      !input.includes(fact.source)
  );
  assert.deepEqual(JSON.parse(input).context, [
    { source: "S1", person: "Alex", category: "Goals", text: fact.text },
  ]);
});
test("invalid citations, truncated answers and malformed model envelopes are discarded", async () => {
  for (const response of [
    reply({ answer: "Invented [S2].", citations: ["S2"] }),
    reply({ answer: "Missing reference [S1].", citations: [] }),
    reply({ answer: "No matching inline citation.", citations: ["S1"] }),
    reply({ answer: "A gardening planner [S1]sources: [", citations: ["S1"] }),
    reply({ answer: "Your launch is 2028.[S1]s1-greeting-xai", citations: ["S1"] }),
    reply({ answer: "Partial", citations: [] }, "length"),
    Response.json({ choices: [] }),
    new Response("not json"),
    new Response("x".repeat(140000)),
  ]) {
    await assert.rejects(
      generateAnswer("Question", [fact], {}, env, fake(response)),
      ProviderError
    );
  }
});
test("memory extraction sees only the supplied message and requires verbatim evidence", async () => {
  const message = "I enjoy learning robotics on weekends.";
  const fetcher = (async (_url, init) => {
    const payload = JSON.parse(init!.body as string);
    assert.deepEqual(JSON.parse(payload.messages[1].content), { message });
    return reply({
      suggestions: [
        { text: message, category: "Skills", evidence: "learning robotics" },
      ],
    });
  }) as typeof fetch;
  assert.equal((await extractSuggestions(message, env, fetcher)).length, 1);
  await assert.rejects(
    extractSuggestions(
      message,
      env,
      fake(
        reply({
          suggestions: [
            {
              text: "I work in medicine.",
              category: "Career",
              evidence: "I work in medicine",
            },
          ],
        })
      )
    ),
    ProviderError
  );
  await assert.rejects(
    extractSuggestions(
      message,
      env,
      fake(
        reply({
          suggestions: [
            { text: message, category: "Unknown", evidence: "robotics" },
          ],
        })
      )
    ),
    ProviderError
  );
});
test("provider errors never impersonate session expiry or expose upstream error text", async () => {
  await assert.rejects(
    generateAnswer(
      "Question",
      [],
      {},
      env,
      fake(new Response("secret upstream credentials", { status: 401 }))
    ),
    (error: unknown) =>
      error instanceof ProviderError &&
      error.status === 503 &&
      !error.message.includes("secret upstream")
  );
  await assert.rejects(
    generateAnswer(
      "Question",
      [],
      {},
      env,
      fake(new Response("private details", { status: 402 }))
    ),
    (error: unknown) =>
      error instanceof ProviderError &&
      error.message.includes("credits") &&
      !error.message.includes("private details")
  );
});
test("a real API key cannot be sent to the local test override", async () => {
  let called = false;
  const fetcher = (async () => {
    called = true;
    return reply({ answer: "Hello", citations: [] });
  }) as typeof fetch;
  await assert.rejects(
    generateAnswer(
      "Question",
      [],
      {},
      {
        ...env,
        CONNECTEDMIND_TEST_MODE: "true",
        DATABASE_URL: "postgresql://test@localhost/connectedmind_test",
        CONNECTEDMIND_MOCK_OPENROUTER_URL: "http://127.0.0.1:1234",
      },
      fetcher
    ),
    ProviderError
  );
  assert.equal(called, false);
});
test("context selection prioritizes relevant facts and bounds total disclosure", () => {
  const facts = Array.from({ length: 40 }, (_, i) => ({
    ...fact,
    id: String(i),
    text: "x".repeat(1900),
  }));
  facts.push({ ...fact, id: "relevant", text: "My interest is robotics." });
  const selected = selectFacts(facts, "What robotics project should I try?");
  assert.equal(selected[0].id, "relevant");
  assert(selected.length <= 12);
  assert(selected.reduce((n, f) => n + f.text.length, 0) <= 12000);
});
