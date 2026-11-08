import { randomBytes } from "node:crypto";
import { writeFile, access } from "node:fs/promises";
const file = new URL("../.env.local", import.meta.url);
try { await access(file); console.log("Existing .env.local preserved. Add any missing settings using .env.example."); process.exit(0); } catch {}
const secret = () => randomBytes(32).toString("hex");
const admin = secret(), app = secret(), authentication = secret();
const content = [
  "# Generated locally. Do not commit or share this file.",
  "POSTGRES_DB=connectedmind", "POSTGRES_USER=connectedmind", "POSTGRES_PASSWORD=" + admin, "POSTGRES_PORT=15436",
  "DATABASE_ADMIN_URL=postgresql://connectedmind:" + admin + "@127.0.0.1:15436/connectedmind",
  "DATABASE_URL=postgresql://connectedmind_app:" + app + "@127.0.0.1:15436/connectedmind",
  "AUTH_DATABASE_URL=postgresql://connectedmind_auth:" + authentication + "@127.0.0.1:15436/connectedmind",
  "APP_DATABASE_PASSWORD=" + app, "AUTH_DATABASE_PASSWORD=" + authentication,
  "BETTER_AUTH_SECRET=" + secret(), "APP_ORIGIN=http://127.0.0.1:3000",
  "SMTP_HOST=127.0.0.1", "SMTP_PORT=11025", "MAILPIT_PORT=18025",
  "MAIL_FROM=ConnectedMind <hello@connectedmind.local>", "LOCAL_EMAIL=true", ""
].join("\n");
await writeFile(file, content, { flag: "wx", mode: 0o600 });
console.log("Created .env.local with generated database passwords and an authentication secret. Secret values were not printed.");

