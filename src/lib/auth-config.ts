import { randomUUID } from "node:crypto";
import { PostgresDialect } from "kysely";
import nodemailer from "nodemailer";
import type { Pool } from "pg";
import type { BetterAuthOptions } from "better-auth";
import { APIError } from "better-auth/api";

export function requiredEnv(name: string, env: NodeJS.ProcessEnv = process.env): string {
  const value = env[name];
  if (!value) throw new Error("Missing configuration: " + name);
  return value;
}
export function applicationOrigin(env: NodeJS.ProcessEnv = process.env): string {
  const value = requiredEnv("APP_ORIGIN", env);
  const url = new URL(value);
  if (url.origin !== value || !["http:", "https:"].includes(url.protocol)) throw new Error("APP_ORIGIN must be an exact HTTP(S) origin.");
  if (url.protocol !== "https:" && !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) throw new Error("HTTP is only allowed for local development.");
  return value;
}
export async function sendLocalMail(to: string, subject: string, text: string, env: NodeJS.ProcessEnv = process.env) {
  if (env.LOCAL_EMAIL !== "true" || !["127.0.0.1", "localhost"].includes(env.SMTP_HOST ?? "")) {
    throw new Error("Local email capture must be configured. External delivery has not been enabled.");
  }
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST, port: Number(env.SMTP_PORT ?? "11025"), secure: false, ignoreTLS: true,
    connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 10000,
  });
  try { await transport.sendMail({ from: env.MAIL_FROM ?? "ConnectedMind <hello@connectedmind.local>", to, subject, text }); }
  finally { transport.close(); }
}
export function authOptions(pool: Pool, env: NodeJS.ProcessEnv = process.env): BetterAuthOptions {
  const origin = applicationOrigin(env), secret = requiredEnv("BETTER_AUTH_SECRET", env);
  if (secret.length < 32) throw new Error("BETTER_AUTH_SECRET must have at least 32 characters.");
  return {
    appName: "ConnectedMind", baseURL: origin, secret, trustedOrigins: [origin],
    database: { dialect: new PostgresDialect({ pool }), type: "postgres", schemaName: "identity", transaction: true },
    emailAndPassword: {
      enabled: true, requireEmailVerification: true, autoSignIn: false,
      minPasswordLength: 12, maxPasswordLength: 128, revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => sendLocalMail(user.email, "Reset your ConnectedMind password", "You requested a password reset.\n\n" + url + "\n\nIf this wasn't you, ignore this message.", env),
    },
    emailVerification: {
      sendOnSignUp: true, autoSignInAfterVerification: true, expiresIn: 3600,
      sendVerificationEmail: async ({ user, url }) => sendLocalMail(user.email, "Verify your ConnectedMind email", "Confirm your email address to open your private workspace.\n\n" + url, env),
    },
    session: { expiresIn: 60 * 60 * 24 * 7, disableSessionRefresh: true, cookieCache: { enabled: false } },
    rateLimit: {
      enabled: true, storage: "database", window: 60, max: 180,
      customRules: {
        "/sign-in/email": { window: 60, max: 12 }, "/sign-up/email": { window: 60, max: 10 },
        "/send-verification-email": { window: 60, max: 5 }, "/request-password-reset": { window: 60, max: 5 },
      },
    },
    advanced: {
      database: { generateId: () => randomUUID(), validateSchema: true },
      cookiePrefix: env.CONNECTEDMIND_TEST_MODE === "true" ? "connectedmind_test" : "connectedmind", useSecureCookies: origin.startsWith("https:"),
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax" },
      ipAddress: { ipAddressHeaders: ["x-connectedmind-client-ip"] },
    },
    databaseHooks: {
      user: { create: { before: async user => {
        const name = user.name.trim();
        if (name.length < 2 || name.length > 80 || /[<>\u0000-\u001f]/.test(name)) throw new APIError("BAD_REQUEST", { message: "Use a display name between 2 and 80 characters." });
        return { data: { ...user, name, email: user.email.trim().toLowerCase() } };
      } } },
    },
    logger: { level: "error", log: () => console.error("Authentication service error; request data was not logged.") },
  };
}

