import "./environment.mjs";
import { aiSettings, extractSuggestions, generateAnswer, ProviderError } from "../src/lib/ai/openrouter.ts";
// Explicit smoke test: two small external requests using synthetic information only.
const env = { ...process.env, CONNECTEDMIND_SYNTHETIC_DATA: "false" };
try {
  const settings = aiSettings(env);
  if (!settings.enabled) throw new Error("Set OPENROUTER_API_KEY and a valid OPENROUTER_MODEL in .env.local or .env.");
  const keyCheck = await fetch("https://openrouter.ai/api/v1/key", { headers: { Authorization: "Bearer " + process.env.OPENROUTER_API_KEY.trim() }, redirect: "error", signal: AbortSignal.timeout(15000) });
  await keyCheck.body?.cancel();
  if (!keyCheck.ok) throw new ProviderError("OpenRouter key verification failed (HTTP " + keyCheck.status + "). Check the server's provider settings.", 503);
  console.log("PASS OpenRouter accepted the configured API key. Account metadata was not printed.");
  if (process.argv.includes("--key-only")) process.exit(0);
  console.log("Checking configured OpenRouter model: " + settings.model + ". Only synthetic test context is sent.");
  const text = "I am learning TypeScript and building a small gardening planner.";
  const result = await generateAnswer("Suggest one small next step for my project, using this approved fact.", [{ id: "synthetic", ownerId: "synthetic-user", version: 1, text, category: "Projects", shared: false, source: "Synthetic smoke test" }], { "synthetic-user": "Test User" }, env);
  if (!result.facts.length) throw new Error("The model returned an answer without citing the synthetic context. Choose a compatible model and try again.");
  console.log("PASS live AI answer and source validation.");
  const suggestions = await extractSuggestions(text, env);
  if (!suggestions.length) throw new Error("The model found no memories in the synthetic fixture. Choose a compatible model and try again.");
  console.log("PASS live memory suggestions and verbatim evidence validation. No application data was changed; no key or model response was printed.");
} catch (error) {
  console.error(error instanceof ProviderError || error instanceof Error ? error.message : "AI connectivity check failed.");
  process.exitCode = 1;
}
