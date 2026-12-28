"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CdssApi } from "../../services/api";
import { saveSession, useSession } from "../../lib/session";
import { Mark } from "../../components/AppBar";
import { CATEGORIES } from "../../lib/categories";

interface Receipt { receipt: string; caseId: string; category: string; at: string }

/** The diagnostics team's whole app: send a report, get a receipt. Nothing is shown back. */
export default function SendReport() {
  const router = useRouter();
  const session = useSession();
  const [caseId, setCaseId] = useState("");
  const [dob, setDob] = useState("");
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [sent, setSent] = useState<Receipt[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => { if (session === null) router.replace("/login"); }, [session, router]);
  if (!session) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file && !text.trim()) { setError("Paste the report or choose a file."); return; }
    setBusy(true); setError("");
    const body = new FormData();
    body.append("case_id", caseId);
    body.append("date_of_birth", dob);
    body.append("category", category);
    if (file) body.append("file", file);
    else body.append("text", text);
    try {
      const r = await CdssApi.sendReport(body);
      setSent((s) => [{ receipt: r.receipt, caseId: caseId.toUpperCase(), category, at: new Date(r.received_at).toLocaleTimeString() }, ...s]);
      setText(""); setFile(null);
      if (picker.current) picker.current.value = "";
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="border-b border-line">
        <div className="wrap flex h-16 items-center justify-between gap-4">
          <Mark compact />
          <p className="ml-auto text-sm text-quiet">{session.user.name}</p>
          <button className="btn-line py-1.5" onClick={() => { saveSession(null); router.push("/login"); }}>Sign out</button>
        </div>
      </header>
      <main className="wrap grid gap-10 py-10 lg:grid-cols-[1fr_300px]">
        <form onSubmit={submit} className="max-w-2xl">
          <h1 className="h-page">Send a report</h1>
          <p className="mt-2 text-quiet">It goes to the oncologist. This account cannot open cases or see what was sent before.</p>
          <div className="panel mt-6 grid gap-5 p-6 sm:grid-cols-2">
            <label><span className="label">Case ID</span><input required className="field font-mono uppercase" placeholder="BC-2026-0000" value={caseId} onChange={(e) => setCaseId(e.target.value)} /></label>
            <label><span className="label">Patient&apos;s date of birth</span><input required type="date" className="field" value={dob} onChange={(e) => setDob(e.target.value)} /></label>
            <label className="sm:col-span-2"><span className="label">Type of report</span><select className="field" value={category} onChange={(e) => setCategory(e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
            <label className="sm:col-span-2"><span className="label">Report text</span><textarea rows={8} className="field font-mono text-[13px]" disabled={!!file} value={text} onChange={(e) => setText(e.target.value)} placeholder={file ? "Sending the chosen file." : "Paste the report here"} /></label>
            <label className="sm:col-span-2"><span className="label">Or a file: .txt, or a DICOM Structured Report (.dcm)</span>
              <input ref={picker} type="file" accept=".txt,.dcm" className="w-full text-sm" onChange={(e) => setFile(e.target.files?.[0] || null)} /></label>
            <div className="sm:col-span-2"><button className="btn-solid" disabled={busy}>{busy ? "Sending…" : "Send to the oncologist"}</button>
              {error && <p role="alert" className="mt-3 text-sm text-stop">{error}</p>}
            </div>
          </div>
        </form>
        <aside aria-live="polite">
          <h2 className="h-sec">Receipts, this visit</h2>
          {!sent.length && <p className="missing mt-3 rounded-xl p-4 text-sm">Nothing sent yet.</p>}
          <ul className="mt-3 divide-y divide-line">
            {sent.map((r) => (
              <li key={r.receipt} className="rise py-3 text-sm">
                <p className="font-mono font-semibold">{r.receipt}</p>
                <p className="text-quiet">{r.category} for {r.caseId}, {r.at}</p>
              </li>
            ))}
          </ul>
        </aside>
      </main>
    </>
  );
}
