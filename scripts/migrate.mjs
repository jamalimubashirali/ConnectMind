import { Pool } from "pg";
import { getMigrations } from "better-auth/db/migration";
import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { authOptions } from "../src/lib/auth-config.ts";
import "./environment.mjs";
const testMode = process.argv.includes("--test");
const target = new URL(process.env.DATABASE_ADMIN_URL);
if (target.pathname !== "/connectedmind") throw new Error("This migration script is restricted to the ConnectedMind database.");
const administrative = new Pool({ connectionString: target.toString(), max: 1 });
let database = administrative;
try {
  if (testMode) {
    const exists = await administrative.query("SELECT 1 FROM pg_database WHERE datname = 'connectedmind_test'");
    if (!exists.rowCount) await administrative.query("CREATE DATABASE connectedmind_test");
    target.pathname = "/connectedmind_test";
    database = new Pool({ connectionString: target.toString(), max: 1 });
  }
  for (const [name, key] of [["connectedmind_app", "APP_DATABASE_PASSWORD"], ["connectedmind_auth", "AUTH_DATABASE_PASSWORD"]]) {
    const password = process.env[key];
    if (!password || !/^[a-f0-9]{64}$/.test(password)) throw new Error("Missing generated password for " + name);
    const exists = await database.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [name]);
    if (!exists.rowCount) {
      const command = await database.query("SELECT format('CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS', $1::text, $2::text) AS sql", [name, password]);
      await database.query(command.rows[0].sql);
    }
  }
  const options = authOptions(database);
  const plan = await getMigrations(options);
  if (plan.unsafeChanges.length || plan.schemaProblems.length) throw new Error("Authentication migration needs a manual schema review.");
  const generated = await plan.compileMigrations();
  if (generated.trim()) await database.query(generated);
  await database.query("CREATE TABLE IF NOT EXISTS public.connectedmind_migrations (version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())");
  const directory = new URL("../database/migrations/", import.meta.url);
  for (const file of (await readdir(directory)).filter(f => /^\d+_[a-z_]+\.sql$/.test(f)).sort()) {
    const sql = await readFile(new URL(file, directory), "utf8");
    const checksum = createHash("sha256").update(sql).digest("hex");
    const version = file.slice(0, -4);
    const prior = await database.query("SELECT checksum FROM public.connectedmind_migrations WHERE version = $1", [version]);
    if (prior.rowCount && prior.rows[0].checksum !== checksum) throw new Error("An applied migration changed. Add a new migration instead.");
    if (!prior.rowCount) {
      const client = await database.connect();
      try { await client.query("BEGIN"); await client.query(sql); await client.query("INSERT INTO public.connectedmind_migrations(version,checksum) VALUES($1,$2)", [version, checksum]); await client.query("COMMIT"); }
      catch (error) { await client.query("ROLLBACK"); throw error; }
      finally { client.release(); }
    }
  }
  await database.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
  await database.query('GRANT USAGE ON SCHEMA identity TO connectedmind_auth');
  await database.query('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA identity TO connectedmind_auth');
  await database.query('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA identity TO connectedmind_auth');
  console.log("Migrations applied to " + (testMode ? "connectedmind_test" : "connectedmind") + ". Runtime roles are separated; credentials were not printed.");
} catch (error) {
  console.error("Migration failed:", error instanceof Error ? error.message : "Unknown error");
  process.exitCode = 1;
} finally {
  if (database !== administrative) await database.end();
  await administrative.end();
}

