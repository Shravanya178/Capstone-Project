"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CdssApi } from "../../services/api";
import { homeFor, saveSession } from "../../lib/session";
import { Mark } from "../../components/AppBar";

const ROLES = [
  {
    username: "oncologist", title: "Oncologist", line: "Full access",
    can: ["Open every case and report", "Check what was read, run the rules", "Decide on options and sign"],
  },
  {
    username: "diagnostics", title: "Diagnostics", line: "Send only",
    can: ["Send pathology, imaging and lab reports", "Get a receipt for each one", "No patient data can be viewed"],
  },
];

export default function SignIn() {
  const router = useRouter();
  const [username, setUsername] = useState("oncologist");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");

  // Contacting the server early also wakes a free host that has gone to sleep.
  useEffect(() => {
    const slow = setTimeout(() => setHint("The server is waking up. This can take a minute."), 3000);
    CdssApi.health()
      .then((h) => setHint(h.default_password ? "Demonstration accounts. Password for both: demo-2026" : "Demonstration accounts. Ask the project team for the password."))
      .catch(() => setHint("The server cannot be reached right now, so sign-in will not work."))
      .finally(() => clearTimeout(slow));
    return () => clearTimeout(slow);
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const session = await CdssApi.signIn(username, password);
      saveSession(session);
      router.push(homeFor(session.user.role));
    } catch (err: any) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <main className="wrap flex min-h-screen flex-col py-6">
      <Link href="/" aria-label="OncoSupport home" className="self-start"><Mark /></Link>
      <form onSubmit={submit} className="rise m-auto w-full max-w-3xl py-10">
        <h1 className="h-page text-center">Who is signing in?</h1>
        <div role="radiogroup" aria-label="Role" className="mt-8 grid gap-4 sm:grid-cols-2">
          {ROLES.map((r) => {
            const on = r.username === username;
            return (
              <button type="button" role="radio" aria-checked={on} key={r.username} onClick={() => setUsername(r.username)}
                className={`rounded-3xl border-2 p-6 text-left transition-colors ${on ? "border-haem bg-sheet" : "border-line bg-transparent hover:border-haem-mid"}`}>
                <span className="flex items-baseline justify-between gap-3">
                  <span className="text-2xl font-bold tracking-tight wide">{r.title}</span>
                  <span className={`text-sm font-semibold ${on ? "text-haem" : "text-quiet"}`}>{r.line}</span>
                </span>
                <span className="mt-4 block space-y-1.5 text-sm text-quiet">{r.can.map((c) => <span key={c} className="block">{c}</span>)}</span>
              </button>
            );
          })}
        </div>
        <div className="mx-auto mt-6 max-w-sm">
          <label><span className="label">Password</span>
            <input type="password" required autoComplete="current-password" className="field" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <button className="btn-solid mt-3 w-full py-3" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
          {error && <p role="alert" className="mt-3 text-sm text-stop">{error}</p>}
          <p role="status" className="mt-4 min-h-4 text-center text-xs text-quiet">{hint}</p>
        </div>
      </form>
    </main>
  );
}
