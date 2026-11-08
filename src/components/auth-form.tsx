"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Layers3, Mail, Network, ShieldCheck } from "lucide-react";
import { authClient } from "@/lib/auth-client";
export type AuthMode =
  | "sign-in"
  | "sign-up"
  | "forgot-password"
  | "reset-password";
export default function AuthForm({
  mode,
  next,
  token,
  localEmail,
}: {
  mode: AuthMode;
  next: string;
  token?: string;
  localEmail: boolean;
}) {
  const [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const heading =
    mode === "sign-up"
      ? "A space that starts with you."
      : mode === "forgot-password"
      ? "Find your way back."
      : mode === "reset-password"
      ? "A fresh start."
      : "Your world, remembered.";
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result =
        mode === "sign-up"
          ? await authClient.signUp.email({
              name: name.trim(),
              email,
              password,
              callbackURL: next,
            })
          : mode === "sign-in"
          ? await authClient.signIn.email({
              email,
              password,
              callbackURL: next,
            })
          : mode === "forgot-password"
          ? await authClient.requestPasswordReset({
              email,
              redirectTo: "/reset-password",
            })
          : await authClient.resetPassword({
              newPassword: password,
              token: token ?? "",
            });
      if (result.error) {
        setError(
          result.error.message ?? "Please check your details and try again."
        );
        return;
      }
      if (mode === "sign-in") {
        window.location.assign(next);
        return;
      }
      if (mode === "sign-up")
        setNotice(
          "Check your email to verify your address and open your workspace."
        );
      if (mode === "forgot-password")
        setNotice(
          "If an account uses that address, a password reset link has been sent."
        );
      if (mode === "reset-password") {
        setPassword("");
        setNotice(
          "Your password was updated and earlier sessions were signed out. You can sign in again."
        );
      }
    } catch {
      setError("We couldn’t reach the account service. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function resend() {
    if (!email || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await authClient.sendVerificationEmail({
        email,
        callbackURL: next,
      });
      if (result.error) setError(result.error.message ?? "Please try again.");
      else
        setNotice(
          "If this address needs verification, a new link has been sent."
        );
    } catch {
      setError("We couldn’t send the email. Check the local email service.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-shell">
      <section className="auth-story">
        <Link className="auth-brand" href="/sign-in">
          <Network size={32} />
          connected<span>mind</span>
        </Link>
        <div>
          <span className="eyebrow">YOUR WORLD, IN CONTEXT</span>
          <h1>
            A little less
            <br />
            <em>explaining.</em>
          </h1>
          <p>Your plans, your people, and the context that makes you, you.</p>
          <div className="auth-principles">
            <span>
              <Layers3 size={18} />A private space for your memories
            </span>
            <span>
              <ShieldCheck size={18} />A clear choice for every share
            </span>
            <span>
              <Network size={18} />
              Connections built on permission
            </span>
          </div>
        </div>
        <small>Thoughtfully connected.</small>
      </section>
      <section className="auth-panel">
        <div className="auth-card">
          <span className="eyebrow">
            {mode === "sign-up"
              ? "MAKE YOURSELF AT HOME"
              : "YOUR PERSONAL WORKSPACE"}
          </span>
          <h2>{heading}</h2>
          <p className="auth-intro">
            {mode === "sign-up"
              ? "Create your account. Your first memories start private."
              : mode === "sign-in"
              ? "Sign in to pick up where you left off."
              : mode === "forgot-password"
              ? "We’ll send a link to the email on your account."
              : "Choose a password with at least 12 characters."}
          </p>
          <form onSubmit={submit}>
            <fieldset disabled={busy} className="dialog-fields">
              {mode === "sign-up" && (
                <>
                  <label className="form-label" htmlFor="name">
                    Your name
                  </label>
                  <input
                    className="form-input"
                    id="name"
                    autoComplete="name"
                    required
                    minLength={2}
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </>
              )}
              {mode !== "reset-password" && (
                <>
                  <label className="form-label" htmlFor="email">
                    Email address
                  </label>
                  <input
                    className="form-input"
                    id="email"
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={254}
                    value={email}
                    onChange={(e) => setEmail(e.target.value.trim())}
                  />
                </>
              )}
              {mode !== "forgot-password" && (
                <>
                  <label className="form-label" htmlFor="password">
                    {mode === "reset-password" ? "New password" : "Password"}
                  </label>
                  <input
                    className="form-input"
                    id="password"
                    type="password"
                    autoComplete={
                      mode === "sign-in" ? "current-password" : "new-password"
                    }
                    required
                    minLength={mode === "sign-in" ? 1 : 12}
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  {mode !== "sign-in" && (
                    <p className="field-hint">At least 12 characters.</p>
                  )}
                </>
              )}
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              {notice && (
                <p className="form-success" role="status">
                  {notice}
                </p>
              )}
              <button
                className="button primary full-width auth-submit"
                disabled={busy || (mode === "reset-password" && !token)}
              >
                {busy
                  ? "One moment…"
                  : mode === "sign-up"
                  ? "Create your account"
                  : mode === "sign-in"
                  ? "Sign in"
                  : mode === "forgot-password"
                  ? "Send reset link"
                  : "Save new password"}
                <ArrowRight size={16} />
              </button>
            </fieldset>
          </form>
          {mode === "sign-in" && (
            <div className="auth-links">
              <Link href="/forgot-password">Forgot your password?</Link>
              <button
                className="text-button"
                disabled={!email || busy}
                onClick={resend}
              >
                Resend verification email
              </button>
            </div>
          )}
          <p className="auth-switch">
            {mode === "sign-in" ? (
              <>
                New here?{" "}
                <Link href={"/sign-up?next=" + encodeURIComponent(next)}>
                  Create an account
                </Link>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <Link href={"/sign-in?next=" + encodeURIComponent(next)}>
                  Sign in
                </Link>
              </>
            )}
          </p>
          {localEmail && (
            <div className="info-box">
              <Mail size={18} />
              <p>
                Local development: verification, invitation, and reset emails
                arrive in{" "}
                <a
                  href="http://127.0.0.1:18025"
                  target="_blank"
                  rel="noreferrer"
                >
                  your local inbox ↗
                </a>
                . Messages stay on this computer.
              </p>
            </div>
          )}
          <Link className="auth-preview-link" href="/preview">
            Explore the sample design <ArrowRight size={13} />
          </Link>
        </div>
      </section>
    </main>
  );
}
