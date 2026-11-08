import "server-only";
import { betterAuth } from "better-auth";
import { Pool } from "pg";
import { authOptions, requiredEnv } from "../auth-config.ts";

const identityPool = () => globalThis.__connectedmindIdentityPool ??= new Pool({
  connectionString: requiredEnv("AUTH_DATABASE_URL"), max: 5,
  connectionTimeoutMillis: 5000, idleTimeoutMillis: 30000,
});
const makeAuth = () => betterAuth(authOptions(identityPool()));
declare global { var __connectedmindAuth: ReturnType<typeof makeAuth> | undefined; }
declare global { var __connectedmindIdentityPool: Pool | undefined; }
export function getAuth() { return globalThis.__connectedmindAuth ??= makeAuth(); }
export async function verifiedSession(headers: Headers) {
  const session = await getAuth().api.getSession({ headers, query: { disableCookieCache: true } });
  return session?.user.emailVerified ? session : null;
}
export type SessionUser = { id: string; email: string; name: string };
export async function eraseIdentity(userId:string,sessionId:string) {
  const db=await identityPool().connect();
  try {
    await db.query("BEGIN");await db.query("SET LOCAL statement_timeout='10s'");
    if(!(await db.query('SELECT id FROM identity."user" WHERE id=$1 FOR UPDATE',[userId])).rowCount){await db.query("ROLLBACK");return false;}
    const session=await db.query('SELECT id FROM identity.session WHERE id=$1 AND "userId"=$2 AND "expiresAt">now() FOR KEY SHARE',[sessionId,userId]);
    if(!session.rowCount){await db.query("ROLLBACK");return false;}
    const result=await db.query('DELETE FROM identity."user" WHERE id=$1 RETURNING id',[userId]);
    await db.query("COMMIT");return result.rowCount===1;
  }catch(error){await db.query("ROLLBACK");throw error;}finally{db.release();}
}

