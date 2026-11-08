import "./environment.mjs";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// Only hardcoded fictional fixtures are accepted. Never reads the app database,
// user messages, workspace documents, or custom text/file arguments.
const embeddingModel = process.env.OPENROUTER_EMBEDDING_MODEL?.trim();
const rerankModel = process.env.OPENROUTER_RERANK_MODEL?.trim();
assert.equal(embeddingModel, "nvidia/nemotron-3-embed-1b:free", "Select the free NVIDIA text embedding profile first.");
assert.equal(rerankModel, "nvidia/nemotron-3.5-rerank-8b:free", "Select the free NVIDIA reranker profile first.");
const syntheticLogging = process.argv.includes("--synthetic");
const provider = { data_collection: syntheticLogging ? "allow" : "deny", allow_fallbacks: false };
const caseNames = ["embedding-query-document-retrieval", "rerank-relevance"];
const caseIndex = process.argv.indexOf("--case");
const selectedCases = caseIndex < 0 ? caseNames : process.argv[caseIndex + 1]?.split(",");
assert(selectedCases?.length && selectedCases.every(name => caseNames.includes(name)), "Choose an existing retrieval case using --case.");
const maxCalls = (selectedCases.includes(caseNames[0]) ? 2 : 0) + (selectedCases.includes(caseNames[1]) ? 1 : 0);
const query = "What software is Alex building to help plan a garden?";
// Place the relevant document last, so a default first-index ranking cannot pass.
const documents = [
  "Rowan Test is considering a master's degree in robotics for 2028.",
  "Morgan Test collects imaginary moon rocks and paints miniature spacecraft.",
  "Alex Test is learning TypeScript and building a gardening planner for small vegetable plots.",
];
const expectedIndex = 2;
if (process.argv.includes("--list")) {
  console.log(JSON.stringify({ embeddingModel, rerankModel, syntheticOnly: true, providerPolicy: provider,
    cases: selectedCases, fixtures: { query, documents }, inferenceRequests: 0 }));
  process.exit(0);
}
assert(syntheticLogging, "Live fixture checks require --synthetic to explicitly permit logging of invented examples.");
const key = process.env.OPENROUTER_API_KEY?.trim();
assert(key, "Missing saved OpenRouter key.");
assert(!process.env.CONNECTEDMIND_MOCK_OPENROUTER_URL, "Disable the mock override before a live check.");
const report = { startedAt: new Date().toISOString(), syntheticOnly: true, syntheticProviderLoggingAllowed: true,
  applicationDataCollection: "deny", providerPolicy: provider, embeddingModel, rerankModel,
  fixture: { query, documents, expectedIndex }, selectedCases, preflight: [], requests: [], cases: [], status: "running" };
const directory = new URL("../artifacts/ai-retrieval-tests/", import.meta.url);
const path = new URL(report.startedAt.replaceAll(":", "-") + ".json", directory);
const safeNumber = value => typeof value === "number" && Number.isFinite(value) ? value : null;
const safeWord = value => typeof value === "string" && /^[a-zA-Z0-9 _.\/-]{1,90}$/.test(value) ? value : null;
class EndpointError extends Error {
  constructor(status) { super("OpenRouter endpoint did not complete (HTTP/provider code " + status + ")."); this.status = status; }
}
async function readJson(response) {
  const reader = response.body?.getReader();
  assert(reader, "The endpoint returned an empty response.");
  const chunks = []; let size = 0;
  while (true) {
    const part = await reader.read(); if (part.done) break;
    size += part.value.length;
    if (size > 1048576) { await reader.cancel(); throw new Error("The endpoint response exceeded the fixture size limit."); }
    chunks.push(part.value);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new Error("The endpoint returned invalid JSON."); }
}
async function preflight(model) {
  const response = await fetch("https://openrouter.ai/api/v1/models/" + model + "/endpoints", {
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) { await response.body?.cancel(); throw new EndpointError(response.status); }
  const value = await readJson(response);
  const free = (value.data?.endpoints ?? []).filter(e => Number(e.pricing?.prompt) === 0 && Number(e.pricing?.completion) === 0);
  assert(free.length > 0, "No zero-priced endpoint is currently advertised for the selected model.");
  report.preflight.push({ model, zeroPricedEndpoints: free.map(e => ({ provider: safeWord(e.provider_name), status: safeNumber(e.status) })) });
}
async function request(endpoint, payload) {
  assert(["embeddings", "rerank"].includes(endpoint));
  assert.equal(payload.model, endpoint === "embeddings" ? embeddingModel : rerankModel);
  const observation = { endpoint, model: payload.model, inputType: payload.input_type ?? null, httpStatus: null, elapsedMs: null };
  report.requests.push(observation);
  const start = Date.now();
  try {
    const response = await fetch("https://openrouter.ai/api/v1/" + endpoint, {
      method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, provider }), redirect: "error", cache: "no-store", signal: AbortSignal.timeout(45000),
    });
    observation.httpStatus = response.status;
    const value = await readJson(response);
    observation.provider = safeWord(value?.provider ?? value?.error?.metadata?.provider_name);
    if (value?.usage) observation.usage = { promptTokens: safeNumber(value.usage.prompt_tokens),
      totalTokens: safeNumber(value.usage.total_tokens), searchUnits: safeNumber(value.usage.search_units), costUsd: safeNumber(value.usage.cost) };
    if (!response.ok || value?.error) {
      observation.errorCode = safeNumber(value?.error?.code);
      // Never persist raw error bodies, request headers, or credentials.
      throw new EndpointError(observation.errorCode ?? response.status);
    }
    // The free embedding route reports private/openrouter/<canonical model>.
    observation.responseModel = safeWord(value.model);
    assert.equal(value.model?.replace(/^private\/openrouter\//, "").replace(/:free$/, ""), payload.model.replace(/:free$/, ""), "The endpoint returned a different model ID.");
    return value;
  } finally { observation.elapsedMs = Date.now() - start; }
}
function vectors(value, count) {
  assert.equal(value.data?.length, count, "The embedding count differs from the fixture count.");
  const sorted = [...value.data].sort((a, b) => a.index - b.index);
  return sorted.map((item, index) => {
    assert.equal(item.index, index, "The response contains a missing or duplicate embedding index.");
    assert.equal(item.embedding?.length, 2048, "The selected model did not return its native 2048 dimensions.");
    assert(item.embedding.every(x => typeof x === "number" && Number.isFinite(x)), "The embedding contains invalid numbers.");
    assert(Math.hypot(...item.embedding) > 0, "The embedding is a zero vector.");
    return item.embedding;
  });
}
function cosine(a, b) { return a.reduce((sum, x, i) => sum + x * b[i], 0) / (Math.hypot(...a) * Math.hypot(...b)); }
async function run(name, work) {
  try {
    const result = await work(); report.cases.push({ name, status: "passed", result }); console.log("PASS " + name);
  } catch (error) {
    const blocked = error instanceof EndpointError || error?.name === "TimeoutError" || error?.name === "TypeError";
    const message = error?.code === "ERR_ASSERTION" || error instanceof EndpointError ? error.message : "The fixture request could not complete.";
    report.cases.push({ name, status: blocked ? "blocked" : "failed", message });
    console.log((blocked ? "BLOCKED " : "FAIL ") + name + ": " + message);
  }
}
try {
  console.log("Testing NVIDIA retrieval with fictional fixtures; at most " + maxCalls + " inference calls, no automatic retries.");
  if (selectedCases.includes(caseNames[0])) await run(caseNames[0], async () => {
    await preflight(embeddingModel);
    // NVIDIA requires passage for indexed text and query for search inputs.
    const passages = vectors(await request("embeddings", { model: embeddingModel, input: documents, input_type: "passage", encoding_format: "float" }), documents.length);
    const [queryVector] = vectors(await request("embeddings", { model: embeddingModel, input: query, input_type: "query", encoding_format: "float" }), 1);
    const ranking = passages.map((vector, index) => ({ index, cosine: cosine(queryVector, vector) })).sort((a, b) => b.cosine - a.cosine);
    assert.equal(ranking[0].index, expectedIndex, "The relevant gardening memory was not ranked first by embedding similarity.");
    return { dimensions: queryVector.length, ranking };
  });
  const credentialOrQuotaBlocked = report.requests.some(r => [401, 402, 429].includes(r.errorCode ?? r.httpStatus));
  if (selectedCases.includes(caseNames[1]) && credentialOrQuotaBlocked) report.cases.push({ name: caseNames[1], status: "not-run", reason: "Credentials or quota prevented further calls." });
  else if (selectedCases.includes(caseNames[1])) await run(caseNames[1], async () => {
    await preflight(rerankModel);
    const value = await request("rerank", { model: rerankModel, query, documents, top_n: 2 });
    assert.equal(value.results?.length, 2, "The reranker did not return the requested number of results.");
    const seen = new Set();
    for (const item of value.results) {
      assert(Number.isInteger(item.index) && item.index >= 0 && item.index < documents.length && !seen.has(item.index), "The reranker returned an invalid or duplicate document index.");
      assert(Number.isFinite(item.relevance_score), "The reranker returned an invalid score."); seen.add(item.index);
    }
    assert.equal(value.results[0].index, expectedIndex, "The relevant gardening memory was not reranked first.");
    assert(value.results[0].relevance_score >= value.results[1].relevance_score, "The reranker results are not sorted by relevance.");
    return { ranking: value.results.map(item => ({ index: item.index, relevanceScore: item.relevance_score })) };
  });
  report.status = report.cases.some(c => c.status === "blocked" || c.status === "not-run") ? "blocked" : report.cases.every(c => c.status === "passed") ? "passed" : "failed";
} finally {
  report.finishedAt = new Date().toISOString();
  await mkdir(directory, { recursive: true });
  await writeFile(path, JSON.stringify(report, null, 2).replaceAll(key, "[REDACTED]") + "\n", { flag: "wx" });
  console.log("Saved sanitized report: " + fileURLToPath(path));
  console.log(JSON.stringify({ status: report.status, inferenceRequests: report.requests.length }));
  if (report.status !== "passed") process.exitCode = 1;
}
