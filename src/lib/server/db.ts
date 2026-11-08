import "server-only";
import { Pool } from "pg";
import type { PoolClient } from "pg";
import { requiredEnv } from "../auth-config.ts";
import type { SessionUser } from "./auth.ts";

declare global { var __connectedmindPool: Pool | undefined; }
function appPool() {
  return globalThis.__connectedmindPool ??= new Pool({ connectionString: requiredEnv("DATABASE_URL"), max: 8, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30000 });
}
export async function userTransaction<T>(user: SessionUser, run: (db: PoolClient) => Promise<T>, readOnly = false): Promise<T> {
  const db = await appPool().connect();
  try {
    await db.query(readOnly ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" : "BEGIN");
    await db.query("SELECT set_config('app.actor_id', $1, true), set_config('app.actor_email', $2, true)", [user.id, user.email.trim().toLowerCase()]);
    await db.query("SET LOCAL statement_timeout = '5s'");
    const result = await run(db);
    await db.query("COMMIT");
    return result;
  } catch (error) { await db.query("ROLLBACK"); throw error; }
  finally { db.release(); }
}

