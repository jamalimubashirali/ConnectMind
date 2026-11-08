import "server-only";
import { aiSettings, dailyLimit } from "../ai/openrouter.ts";
import { verifiedSession } from "./auth.ts";
import type { SessionUser } from "./auth.ts";
import { userTransaction } from "./db.ts";
import { HttpError } from "./http.ts";
export async function stillSignedIn(request: Request, user: SessionUser) {
  if ((await verifiedSession(request.headers))?.user.id !== user.id) throw new HttpError(401, "Your session ended. Please sign in again.");
}
export function assertAiClaim(result: string) {
  if (result === "duplicate") throw new HttpError(409, "This AI request has already been processed. Review the existing result before trying again.");
  if (result === "busy") throw new HttpError(429, "An AI request is already running. Please wait for it to finish.");
  if (result !== "accepted") throw new HttpError(429, "The workspace's daily AI request allowance is used up. Try again tomorrow or adjust AI_DAILY_REQUEST_LIMIT on the server.");
}
export async function claim(user: SessionUser, id: string, kind: string, inputHash: string | null) {
  if (!aiSettings().enabled) throw new HttpError(503, "Configure OPENROUTER_API_KEY and OPENROUTER_MODEL on the server to enable AI.");
  assertAiClaim(await userTransaction(user, async db => (await db.query("SELECT app.claim_ai_request($1,$2,$3,$4) AS result", [id, kind, inputHash, dailyLimit()])).rows[0].result));
}
export async function finish(user: SessionUser, id: string, success: boolean) { await userTransaction(user, db => db.query("SELECT app.finish_ai_request($1,$2)", [id, success])); }
export async function reserveProviderCall(user: SessionUser, id: string) {
  const accepted = await userTransaction(user, async db => (await db.query("SELECT app.take_ai_provider_call($1,$2) AS accepted", [id, dailyLimit()])).rows[0].accepted);
  if (!accepted) throw new HttpError(429, "The daily AI call allowance is used up. Try again tomorrow or adjust AI_DAILY_REQUEST_LIMIT on the server.");
}
