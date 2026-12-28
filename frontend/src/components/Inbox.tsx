"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CdssApi, type IncomingReport } from "../services/api";
import { PatientStore, type ClinicalDocument, type PatientRecord } from "../services/patientStore";
import { Notice, Tag } from "./ui";

/** Reports the diagnostics team has sent, waiting to be filed to a case. */
export default function Inbox({ patients }: { patients: PatientRecord[] }) {
  const router = useRouter();
  const [items, setItems] = useState<IncomingReport[]>([]);
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [error, setError] = useState("");

  const load = useCallback(() => {
    CdssApi.incomingReports().then((r) => { setItems(r); setError(""); }).catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [load]);

  const file = async (item: IncomingReport, patientId: string) => {
    PatientStore.addDocument(patientId, {
      name: item.name, category: item.category as ClinicalDocument["category"], fileType: "text/plain",
      fileSize: `${Math.max(1, Math.round(item.text.length / 1024))} KB`, rawText: item.text,
    });
    await CdssApi.clearReport(item.id, patientId).catch((e) => setError(e.message));
    PatientStore.setActivePatientId(patientId);
    router.push("/clinical-records");
  };

  if (error) return <div className="mt-8"><Notice>Incoming reports could not be checked. {error}</Notice></div>;
  if (!items.length) return null;

  return (
    <section className="mt-8 rounded-2xl border-2 border-eosin/40 bg-sheet p-5">
      <h2 className="h-sec">{items.length === 1 ? "A report has arrived" : `${items.length} reports have arrived`}</h2>
      <ul className="mt-2 divide-y divide-line">
        {items.map((item) => {
          // Two identifiers must agree before a case is suggested.
          const match = patients.find((p) => p.id.toUpperCase() === item.case_id && p.dob === item.date_of_birth);
          const target = match?.id ?? chosen[item.id] ?? "";
          return (
            <li key={item.id} className="py-4">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="min-w-[220px] flex-1">
                  <p className="font-bold">{item.category}</p>
                  <p className="text-sm text-quiet">From {item.sent_by}, {new Date(item.received_at).toLocaleString()}. Sent for <span className="font-mono">{item.case_id}</span>, born {item.date_of_birth}.</p>
                </div>
                {match ? <Tag tone="haem">Matches {match.name}</Tag> : (
                  <label className="flex items-center gap-2 text-sm">
                    <Tag tone="hold">ID and birth date match no case</Tag>
                    <select aria-label="Choose a case" className="field w-52 py-1.5" value={target} onChange={(e) => setChosen({ ...chosen, [item.id]: e.target.value })}>
                      <option value="">Choose a case</option>
                      {patients.map((p) => <option key={p.id} value={p.id}>{p.name}, born {p.dob}</option>)}
                    </select>
                  </label>
                )}
                <button className="btn-solid py-1.5" disabled={!target} onClick={() => file(item, target)}>File to case</button>
                <button className="text-sm font-semibold text-quiet underline" onClick={() => window.confirm("Dismiss this report? It cannot be recovered.") && CdssApi.clearReport(item.id).then(load)}>Dismiss</button>
              </div>
              <details className="mt-2"><summary className="cursor-pointer text-sm font-semibold text-haem">Read it</summary>
                <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-xl bg-paper p-3 font-mono text-xs leading-6">{item.text}</pre>
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
