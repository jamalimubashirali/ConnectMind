import { existsSync } from "node:fs";

// Match Next's local-before-base precedence without printing configuration.
for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) process.loadEnvFile(file);
}
