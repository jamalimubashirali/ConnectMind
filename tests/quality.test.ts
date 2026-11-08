import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AssistantMarkdown, safeMarkdownUrl } from "../src/components/assistant-markdown.ts";
import { relatedMemories } from "../src/lib/memory-review.ts";
import type { Memory } from "../src/lib/preview-model.ts";
import { AnswerClock } from "../src/lib/ai/metrics.ts";
const memory = (id: string, text: string, ownerId = "owner", status: Memory["status"] = "confirmed"): Memory => ({ id, ownerId, status, category: "Goals", source: "Fixture", versions: [{ number: 2, text, createdAt: "2026-11-09T00:00:00.000Z" }] });
test("review hints distinguish normalized duplicates and changed details without selecting a resolution", () => {
  const facts = [memory("date", "I plan to graduate in 2027."), memory("tea", "I enjoy lavender tea.")];
  assert.equal(relatedMemories("I plan to graduate in 2028.", "Goals", facts, "owner")[0].kind, "details");
  assert.equal(relatedMemories("I PLAN to graduate in 2027!", "Goals", facts, "owner")[0].kind, "duplicate");
  assert.equal(relatedMemories("I do not enjoy lavender tea.", "Goals", facts, "owner")[0].kind, "details");
  assert.equal(facts[0].versions.length, 1); assert.equal(facts[0].status, "confirmed");
});
test("related-memory hints exclude received, unconfirmed, archived, and unrelated facts", () => {
  const facts = [memory("foreign", "I enjoy gardening.", "other"), memory("pending", "I enjoy gardening.", "owner", "suggested"), memory("old", "I enjoy gardening.", "owner", "archived"), memory("different", "I study imaginary moon rocks.")];
  assert.deepEqual(relatedMemories("I enjoy gardening.", "Goals", facts, "owner"), []);
});
test("assistant Markdown renders lists, tables, and code without executable HTML, unsafe links, or remote images", () => {
  const text = "## Plan\n\n- **Plant** a seed.\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\n```js\nconst count = 2;\n```\n\n<script>bad()</script>\n\n[unsafe](javascript:bad())\n\n![tracking](https://example.test/pixel.png)";
  const html = renderToStaticMarkup(createElement(AssistantMarkdown, { text }));
  assert(html.includes("<h2>Plan</h2>") && html.includes("<table>") && html.includes("Copy code") && html.includes("const count = 2;"));
  assert(!html.includes("<script") && !html.includes("javascript:") && !html.includes("<img") && !html.includes('src="https://example.test'));
  for (const url of ["javascript:bad()", "data:text/html,bad", "vbscript:bad()", "file:///private"]) assert.equal(safeMarkdownUrl(url), "");
  assert.equal(safeMarkdownUrl("https://example.test/page"), "https://example.test/page");
});
test("stage timing records failed work and exposes only bounded numerical metadata", async () => {
  const clock = new AnswerClock();
  await clock.measure("prepare", async () => 1); clock.providerCalls++;
  const failure = new Error("fixture failure");
  await assert.rejects(clock.measure("chat", async () => { throw failure; }), error => error === failure);
  const metrics = clock.snapshot();
  assert.equal(metrics.providerCalls, 1); assert(Number.isFinite(metrics.totalMs) && metrics.totalMs >= 0);
  assert(Object.values(metrics.stages).every(value => Number.isInteger(value) && value >= 0));
  assert(!JSON.stringify(metrics).includes("fixture failure"));
});
