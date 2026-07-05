"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await authClient.signIn.email({ email, password });
    setBusy(false);
    if (error) {
      setError(error.message ?? "Sign-in failed");
      return;
    }
    router.push("/quotes");
    router.refresh();
  }

  return (
    <div className="mx-auto mt-[8vh] max-w-sm">
      <div className="reveal text-center">
        <p className="m-0 font-mono text-[11px] uppercase tracking-[0.28em] text-gauge-400">
          Dealer Management
        </p>
        <p className="m-0 font-display text-5xl font-bold uppercase tracking-wide">
          Next<span className="text-gauge-400">lane</span>
        </p>
      </div>
      <div className="card reveal mt-6 p-6 [animation-delay:120ms]">
        <h1 className="mt-0 text-2xl">Sign in</h1>
        <p className="muted mt-0 text-sm">
          Dealership staff access. Accounts are provisioned by the seed — see the
          README for the demo credentials.
        </p>
        <form onSubmit={submit}>
          <p>
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full"
            />
          </p>
          <p>
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full"
            />
          </p>
          {error && <p className="error">{error}</p>}
          <p className="mb-0 mt-5">
            <button className="primary w-full" type="submit" disabled={busy}>
              {busy && <span className="spinner" aria-hidden />}
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </p>
        </form>
      </div>
    </div>
  );
}
