"use client";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
export default function AcceptInvitation({
  token,
  name,
  email,
}: {
  token: string;
  name: string;
  email: string;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function accept() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/invitations/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error);
      window.location.assign("/");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
      setBusy(false);
    }
  }
  return (
    <div className="invitation-shell">
      <div className="auth-card">
        <span className="eyebrow">AN INVITATION TO CONNECT</span>
        <h1>{name} wants to connect.</h1>
        <p className="dialog-lead">
          You’re signed in as {email}. Accepting opens a connection. Your
          memories remain private until you review and publish a sharing choice.
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button
          className="button primary full-width"
          disabled={busy}
          onClick={accept}
        >
          {busy ? "Connecting…" : "Accept connection"}
        </button>
        <a className="auth-preview-link" href="/">
          Decide later
        </a>
        <button
          className="text-button"
          onClick={async () => {
            await authClient.signOut();
            window.location.reload();
          }}
        >
          Use another account
        </button>
      </div>
    </div>
  );
}
