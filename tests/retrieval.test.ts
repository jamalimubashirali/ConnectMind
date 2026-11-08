import test from "node:test";
import assert from "node:assert/strict";
import { aiSettings, generateAnswer } from "../src/lib/ai/openrouter.ts";
import {
  ProviderError,
  providerPolicy,
  syntheticDevelopment,
} from "../src/lib/ai/provider.ts";
import {
  boundFacts,
  embed,
  hybridRank,
  rerank,
  retrievalSettings,
} from "../src/lib/ai/retrieval.ts";
import type { ContextFact } from "../src/lib/preview-model.ts";
const env = {
  OPENROUTER_API_KEY: "unit-test-only",
  OPENROUTER_MODEL: "test/model",
  OPENROUTER_EMBEDDING_MODEL: "nvidia/nemotron-3-embed-1b:free",
  OPENROUTER_RERANK_MODEL: "nvidia/nemotron-3.5-rerank-8b:free",
  AI_RERANK_ENABLED: "true",
};
const vector = (x = 1) => [x, ...Array<number>(2047).fill(0)];
const fact = (id: string, text: string): ContextFact => ({
  id,
  ownerId: "internal-owner",
  text,
  version: 2,
  category: "Projects",
  source: "Private evidence",
  shared: false,
});
const facts = [
  fact("internal-a", "A fictional spacecraft collection."),
  fact("internal-b", "A gardening planner for vegetable plots."),
];
const embeddingReply = (data: unknown) =>
  Response.json({
    model: "private/openrouter/nvidia/nemotron-3-embed-1b",
    data,
  });
const rankingReply = (results: unknown) =>
  Response.json({ model: env.OPENROUTER_RERANK_MODEL, results });
const fake = (response: Response) => (async () => response) as typeof fetch;

test("synthetic collection requires an explicit flag, development, and an exact loopback origin", () => {
  const local = {
    ...env,
    NODE_ENV: "development",
    APP_ORIGIN: "http://127.0.0.1:3000",
    CONNECTEDMIND_SYNTHETIC_DATA: "true",
  };
  assert.equal(syntheticDevelopment(local), true);
  assert.deepEqual(providerPolicy(local), { data_collection: "allow" });
  assert.equal(aiSettings(local).syntheticData, true);
  for (const settings of [
    { ...local, NODE_ENV: "production" },
    { ...local, NODE_ENV: undefined },
    { ...local, APP_ORIGIN: "https://public.example" },
    { ...local, APP_ORIGIN: "http://127.0.0.1:3000/path" },
    { ...local, CONNECTEDMIND_SYNTHETIC_DATA: "false" },
  ]) {
    assert.equal(syntheticDevelopment(settings), false);
    assert.deepEqual(providerPolicy(settings), { data_collection: "deny" });
  }
});
test("embedding requests use the selected model, passage/query modes, minimal text, and bounded transport", async () => {
  const received: any[] = [];
  const fetcher = (async (url, options) => {
    assert.equal(url, "https://openrouter.ai/api/v1/embeddings");
    assert.equal(options?.redirect, "error");
    assert.equal(options?.cache, "no-store");
    assert(options?.signal);
    const body = JSON.parse(options!.body as string);
    received.push(body);
    assert.deepEqual(body.provider, {
      data_collection: "deny",
      allow_fallbacks: false,
    });
    assert.equal(body.encoding_format, "float");
    assert(
      !JSON.stringify(body).includes("internal-") &&
        !JSON.stringify(body).includes("Private evidence")
    );
    return embeddingReply(
      body.input
        .map((_: unknown, index: number) => ({
          index,
          embedding: vector(index + 1),
        }))
        .reverse()
    );
  }) as typeof fetch;
  assert.equal(
    (
      await embed(
        facts.map((f) => f.text),
        "passage",
        env,
        fetcher
      )
    ).length,
    2
  );
  assert.equal(
    (await embed(["How can I plan a garden?"], "query", env, fetcher))[0]
      .length,
    2048
  );
  assert.deepEqual(
    received.map((body) => body.input_type),
    ["passage", "query"]
  );
  await assert.rejects(
    embed(Array<string>(17).fill("text"), "passage", env, fetcher),
    ProviderError
  );
  assert.equal(received.length, 2);
});
test("invalid dimensions, vectors, duplicate indices, malformed items, and mismatched models are rejected", async () => {
  for (const data of [
    [{ index: 0, embedding: [1, 2] }],
    [{ index: 1, embedding: vector() }],
    [{ index: 0, embedding: vector(0) }],
    [{ index: 0, embedding: vector(Number.MAX_VALUE) }],
    [{ index: 0, embedding: vector(NaN) }],
    [null],
  ]) {
    await assert.rejects(
      embed(["Fictional text"], "passage", env, fake(embeddingReply(data))),
      ProviderError
    );
  }
  await assert.rejects(
    embed(
      ["A", "B"],
      "passage",
      env,
      fake(
        embeddingReply([
          { index: 0, embedding: vector() },
          { index: 0, embedding: vector() },
        ])
      )
    ),
    ProviderError
  );
  await assert.rejects(
    embed(
      ["A"],
      "passage",
      env,
      fake(
        Response.json({
          model: "another/model",
          data: [{ index: 0, embedding: vector() }],
        })
      )
    ),
    ProviderError
  );
});
test("reranking reorders existing facts without sending identifiers or accepting invented results", async () => {
  const fetcher = (async (url, options) => {
    assert.equal(url, "https://openrouter.ai/api/v1/rerank");
    const body = JSON.parse(options!.body as string);
    assert.deepEqual(
      body.documents,
      facts.map((f) => f.text)
    );
    assert.equal(body.top_n, 2);
    assert(!JSON.stringify(body).includes("internal-"));
    return rankingReply([
      { index: 1, relevance_score: 0.9 },
      { index: 0, relevance_score: 0.1 },
    ]);
  }) as typeof fetch;
  assert.deepEqual(
    (await rerank("A garden", facts, env, fetcher)).map((f) => f.id),
    ["internal-b", "internal-a"]
  );
  for (const results of [
    [
      { index: 1, relevance_score: 1 },
      { index: 1, relevance_score: 0 },
    ],
    [
      { index: 3, relevance_score: 1 },
      { index: 0, relevance_score: 0 },
    ],
    [
      { index: 0, relevance_score: 0 },
      { index: 1, relevance_score: 1 },
    ],
    [
      { index: 0, relevance_score: null },
      { index: 1, relevance_score: 0 },
    ],
    [{ index: 0, relevance_score: 1 }],
    [null, null],
  ]) {
    await assert.rejects(
      rerank("A garden", facts, env, fake(rankingReply(results))),
      ProviderError
    );
  }
});
test("hybrid ranking recalls different wording and cannot add facts outside its permitted pool", () => {
  const candidates = [
    fact("irrelevant", "A fictional train collection."),
    fact("relevant", "I enjoy growing vegetables on a small plot."),
  ];
  const ranked = hybridRank(
    candidates,
    "What gardening hobby could I develop?",
    ["unshared-secret", "relevant"]
  );
  assert.equal(ranked[0].id, "relevant");
  assert.equal(ranked.length, candidates.length);
  assert(!ranked.some((f) => f.id === "unshared-secret"));
  const bounded = boundFacts(
    Array.from({ length: 40 }, (_, i) => fact(String(i), "x".repeat(1900)))
  );
  assert(bounded.length <= 12);
  assert(bounded.reduce((n, f) => n + f.text.length, 0) <= 12000);
});
test("provider collection policy applies consistently to chat, embeddings, and reranking", async () => {
  const local = {
    ...env,
    NODE_ENV: "development",
    APP_ORIGIN: "http://127.0.0.1:3000",
    CONNECTEDMIND_SYNTHETIC_DATA: "true",
  };
  const seen: string[] = [];
  const fetcher = (async (url, options) => {
    const body = JSON.parse(options!.body as string);
    seen.push(body.provider.data_collection);
    if (String(url).endsWith("embeddings"))
      return embeddingReply([{ index: 0, embedding: vector() }]);
    if (String(url).endsWith("rerank"))
      return rankingReply([
        { index: 0, relevance_score: 1 },
        { index: 1, relevance_score: 0 },
      ]);
    return Response.json({
      choices: [
        {
          finish_reason: "stop",
          message: {
            content: JSON.stringify({
              answer: "Missing context.",
              citations: [],
            }),
          },
        },
      ],
    });
  }) as typeof fetch;
  await generateAnswer("Question", [], {}, local, fetcher);
  await embed(["A fictional fact"], "passage", local, fetcher);
  await rerank("Question", facts, local, fetcher);
  assert.deepEqual(seen, ["allow", "allow", "allow"]);
});
test("all retrieval endpoints reject real keys for mock URLs and preserve pre-dispatch permission errors", async () => {
  let called = false;
  const fetcher = (async () => {
    called = true;
    return embeddingReply([]);
  }) as typeof fetch;
  const override = {
    ...env,
    CONNECTEDMIND_TEST_MODE: "true",
    DATABASE_URL: "postgresql://test@localhost/connectedmind_test",
    CONNECTEDMIND_MOCK_OPENROUTER_URL: "http://127.0.0.1:1234",
  };
  await assert.rejects(
    embed(["A"], "passage", override, fetcher),
    ProviderError
  );
  await assert.rejects(rerank("A", facts, override, fetcher), ProviderError);
  const revoked = new Error("Session revoked");
  await assert.rejects(
    embed(["A"], "passage", env, fetcher, async () => {
      throw revoked;
    }),
    (error) => error === revoked
  );
  assert.equal(called, false);
});
test("retrieval rejects HTTP-200 provider errors and oversized bodies without leaking upstream text", async () => {
  await assert.rejects(
    embed(
      ["A"],
      "passage",
      env,
      fake(
        Response.json({
          error: { code: 429, message: "private upstream text" },
        })
      )
    ),
    (error: unknown) =>
      error instanceof ProviderError &&
      error.status === 429 &&
      !error.message.includes("private upstream")
  );
  await assert.rejects(
    embed(["A"], "passage", env, fake(new Response("x".repeat(1048577)))),
    ProviderError
  );
  assert.equal(
    retrievalSettings({
      ...env,
      OPENROUTER_EMBEDDING_MODEL: "unsupported/model",
    }).embeddingModel,
    null
  );
  assert.equal(
    retrievalSettings({ ...env, AI_RERANK_ENABLED: "false" }).rerankModel,
    null
  );
});
