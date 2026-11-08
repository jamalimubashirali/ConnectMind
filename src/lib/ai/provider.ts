export type AiEnvironment = Record<string, string | undefined>;
export type BeforeRequest = () => Promise<void>;
export class ProviderError extends Error {
  readonly status: number;
  constructor(message: string, status = 502) { super(message); this.status = status; }
}
export function validModel(model: string) {
  return /^[a-zA-Z0-9][a-zA-Z0-9_~./:@-]{1,159}$/.test(model) && !model.startsWith("sk-");
}
export function syntheticDevelopment(env: AiEnvironment = process.env) {
  if (env.CONNECTEDMIND_SYNTHETIC_DATA !== "true" || env.NODE_ENV !== "development") return false;
  try {
    const origin = new URL(env.APP_ORIGIN ?? "");
    return origin.origin === env.APP_ORIGIN && ["http:", "https:"].includes(origin.protocol) && ["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname);
  } catch { return false; }
}
export function providerPolicy(env: AiEnvironment = process.env) {
  return { data_collection: syntheticDevelopment(env) ? "allow" as const : "deny" as const };
}
function endpoint(role: string, env: AiEnvironment) {
  if (!env.CONNECTEDMIND_MOCK_OPENROUTER_URL) return "https://openrouter.ai/api/v1/" + role;
  // An override must never receive the developer's real provider key.
  try {
    const url = new URL(env.CONNECTEDMIND_MOCK_OPENROUTER_URL);
    if (env.CONNECTEDMIND_TEST_MODE !== "true" || new URL(env.DATABASE_URL ?? "").pathname !== "/connectedmind_test" || env.OPENROUTER_API_KEY !== "synthetic-test-key" || url.protocol !== "http:" || url.hostname !== "127.0.0.1" || url.username || url.password || url.search || url.hash) throw new Error();
    return new URL("/api/v1/" + role, url).toString();
  } catch { throw new ProviderError("The test provider configuration is invalid.", 503); }
}
function providerFailure(status: number): ProviderError {
  if (status === 401) return new ProviderError("OpenRouter rejected the API key. Check the server's OPENROUTER_API_KEY.", 503);
  if (status === 402) return new ProviderError("OpenRouter needs available credits or a higher key spending allowance.", 503);
  if (status === 429) return new ProviderError("OpenRouter's request limit was reached. Please try again later.", 429);
  if ([403, 404, 503].includes(status)) return new ProviderError("The configured model has no available provider matching the required privacy and request settings. Check the model and OpenRouter settings.", 503);
  return new ProviderError("OpenRouter could not complete this request. Please try again later.");
}
export async function requestJson(role: "chat/completions" | "embeddings" | "rerank", payload: Record<string, unknown>, env: AiEnvironment, fetcher: typeof fetch = fetch, beforeRequest?: BeforeRequest, maximum = 131072, deadline = 45000): Promise<any> {
  if (!env.OPENROUTER_API_KEY?.trim() || typeof payload.model !== "string" || !validModel(payload.model)) throw new ProviderError("Configure the OpenRouter key and a valid model on the server.", 503);
  const url = endpoint(role, env);
  const provider = role === "chat/completions" ? { ...providerPolicy(env), require_parameters: true } : { ...providerPolicy(env), allow_fallbacks: false };
  // Permission/session/quota failures must propagate without becoming timeouts.
  await beforeRequest?.();
  const timeout = env.CONNECTEDMIND_TEST_MODE === "true" && env.OPENROUTER_API_KEY === "synthetic-test-key" ? 3000 : deadline;
  let response: Response;
  try {
    response = await fetcher(url, { method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(timeout),
      headers: { Authorization: "Bearer " + env.OPENROUTER_API_KEY.trim(), "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, provider }),
    });
  } catch { throw new ProviderError("The AI request timed out or could not reach OpenRouter. Please try again later.", 504); }
  if (!response.ok) { await response.body?.cancel(); throw providerFailure(response.status); }
  const reader = response.body?.getReader();
  if (!reader) throw new ProviderError("The model returned an empty response.");
  let size = 0; const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const part = await reader.read(); if (part.done) break;
      size += part.value.length;
      if (size > maximum) { await reader.cancel(); throw new ProviderError("The model response exceeded the allowed size."); }
      chunks.push(part.value);
    }
  } catch (e) { if (e instanceof ProviderError) throw e; throw new ProviderError("The AI response was interrupted. Please try again later.", 504); }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!value || typeof value !== "object") throw new Error();
    if (value.error) throw providerFailure(Number(value.error.code));
    return value;
  } catch (e) { if (e instanceof ProviderError) throw e; throw new ProviderError("The model returned an invalid structured response. Nothing was saved."); }
}
