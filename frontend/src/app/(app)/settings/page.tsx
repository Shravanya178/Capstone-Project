"use client";

import { useEffect, useState } from "react";
import { PatientStore } from "../../../services/patientStore";
import { CdssApi, type Activity } from "../../../services/api";
import { Institution, loadInstitution, saveInstitution } from "../../../lib/clinical";
import { PageHead, Tag } from "../../../components/ui";

const THRESHOLDS = [
  ["ER / PR positive", "1% or more"], ["ER-low", "1 to 10%"], ["Ki-67 high", "20% or more"], ["HER2 ISH positive", "Ratio 2.0 or more, or 6 or more copies"],
  ["LVEF", "Below 50%"], ["Creatinine clearance", "Below 50 mL/min"], ["Neutrophils", "Below 1,500 /µL"], ["Platelets", "Below 100,000 /µL"], ["QTc", "Above 450 ms"], ["Neuropathy", "Grade 2 or higher"],
];

export default function Settings() {
  const [v, setV] = useState<Institution>({ institution: "", clinician: "", license: "", board: "" });
  const [saved, setSaved] = useState(false);
  const [api, setApi] = useState<"checking" | "up" | "down">("checking");
  const [log, setLog] = useState<Activity[]>([]);
  useEffect(() => {
    setV(loadInstitution());
    CdssApi.activity().then(setLog).catch(() => setLog([]));
    CdssApi.getCapabilities().then(() => setApi("up")).catch(() => setApi("down"));
  }, []);
  const field = (k: keyof Institution, label: string) => (
    <label><span className="label">{label}</span><input className="field" value={v[k]} onChange={(e) => { setV({ ...v, [k]: e.target.value }); setSaved(false); }} /></label>
  );

  return (
    <main className="wrap py-10">
      <PageHead title="Settings" lead="What can be changed here, and what is fixed in the engine." />
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <form className="panel grid gap-4 self-start p-6" onSubmit={(e) => { e.preventDefault(); saveInstitution(v); setSaved(true); }}>
          <h2 className="h-sec">Printed on reports</h2>
          {field("institution", "Centre name")}
          {field("license", "Registration number")}
          {field("board", "Tumour board schedule")}
          <div className="flex items-center gap-3"><button className="btn-solid">Save</button>{saved && <span role="status" className="text-sm text-haem">Saved in this browser.</span>}</div>
        </form>

        <div className="space-y-6">
          <div className="panel p-6">
            <div className="flex items-center justify-between"><h2 className="h-sec">Backend</h2><Tag tone={api === "up" ? "haem" : api === "down" ? "stop" : "plain"}>{api === "up" ? "Connected" : api === "down" ? "Not reachable" : "Checking"}</Tag></div>
            <p className="mt-2 font-mono text-xs text-quiet">{process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"}</p>
          </div>
          <div className="panel p-6">
            <h2 className="h-sec">Engine thresholds</h2>
            <p className="mt-1 text-sm text-quiet">Fixed in code so a result can be reproduced. They are not editable from the browser.</p>
            <dl className="mt-3 divide-y divide-line">{THRESHOLDS.map(([k, t]) => <div key={k} className="flex justify-between gap-4 py-2 text-sm"><dt className="text-quiet">{k}</dt><dd className="font-semibold">{t}</dd></div>)}</dl>
          </div>
          <div className="panel p-6">
            <h2 className="h-sec">Demo data</h2>
            <p className="mt-1 text-sm text-quiet">Removes your registered patients, decisions and signatures from this browser.</p>
            <button className="btn-line mt-3" onClick={() => window.confirm("Reset all demo cases? Your added patients and decisions will be removed.") && PatientStore.resetDemo()}>Reset demo cases</button>
          </div>
        </div>
      </div>

      <section className="mt-10">
        <h2 className="text-2xl font-bold tracking-tight wide">Access and activity</h2>
        <p className="mt-1 text-sm text-quiet">The oncologist has full access. The diagnostics account can send reports and view nothing. The backend enforces both.</p>
        <div className="panel mt-4 max-h-96 overflow-y-auto">
          <table className="stack w-full text-left text-sm">
            <thead className="sticky top-0 bg-sheet text-xs text-quiet"><tr>{["When", "Who", "What", "Case"].map((h) => <th key={h} className="px-4 py-2 font-semibold">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              {log.map((a, i) => (
                <tr key={i}><td data-label="When" className="px-4 py-2 text-quiet">{new Date(a.at).toLocaleString()}</td><td data-label="Who" className="px-4">{a.who}</td><td data-label="What" className="px-4">{a.action}</td><td data-label="Case" className="px-4 font-mono text-xs">{a.case_id}</td></tr>
              ))}
              {!log.length && <tr><td colSpan={4} className="px-4 py-6 text-center text-quiet">No activity recorded.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
