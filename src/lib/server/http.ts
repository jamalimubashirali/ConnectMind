import "server-only";
import { applicationOrigin } from "../auth-config.ts";
import { verifiedSession } from "./auth.ts";
import { userTransaction } from "./db.ts";

export class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }
export function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
export async function guard(request: Request, kind: "read" | "mutation" | "query" | "invite" = "read") {
  if (request.method !== "GET" && request.headers.get("origin") !== applicationOrigin()) throw new HttpError(403, "This request must come from your workspace.");
  const session = await verifiedSession(request.headers);
  if (!session) throw new HttpError(401, "Sign in with a verified email to continue.");
  const allowed = await userTransaction(session.user, async db => (await db.query("SELECT app.take_budget($1) AS allowed", [kind])).rows[0].allowed);
  if (!allowed) throw new HttpError(429, "Please wait before trying again.");
  return session.user;
}
export async function body(request: Request, maximum = 16384): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") throw new HttpError(415, "Send a JSON request.");
  if (Number(request.headers.get("content-length") ?? 0) > maximum) throw new HttpError(413, "This request is too large.");
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "Missing request body.");
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    while (true) { const part = await reader.read(); if (part.done) break; size += part.value.length; if (size > maximum) { await reader.cancel(); throw new HttpError(413, "This request is too large."); } chunks.push(part.value); }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch (error) { if (error instanceof HttpError) throw error; throw new HttpError(400, "Invalid JSON request."); }
}
export async function endpoint(run: () => Promise<Response>) {
  try { return await run(); }
  catch (error) {
    if (error instanceof HttpError) return json({ error: error.message }, error.status);
    // Never put SQL, credentials, tokens, or memory text in application logs.
    console.error("Workspace request failed; request contents were not logged.");
    return json({ error: "The workspace could not complete this request. Please try again." }, 500);
  }
}
