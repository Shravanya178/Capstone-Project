"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PatientStore, PatientRecord } from "../../../services/patientStore";
import { nextStep, usePatients } from "../../../lib/clinical";
import { Loading, PageHead, Tag } from "../../../components/ui";

/** A receptor cell: brown depth follows the recorded percentage. */
function Receptor({ status, pct }: { status: string; pct?: number }) {
  if (status === "unknown") return <span className="missing rounded-md px-2 py-1 text-xs">not recorded</span>;
  const neg = status === "negative";
  return (
    <span className="inline-flex items-center gap-2">
      <span className="h-4 w-4 rounded-full" style={{ background: neg ? "#D5D0EA" : `rgba(138,79,29,${0.35 + 0.65 * ((pct ?? 60) / 100)})` }} />
      <span className="text-sm">{pct !== undefined ? `${pct}%` : neg ? "neg" : "pos"}</span>
    </span>
  );
}

const her2 = (p: PatientRecord) => {
  const b = p.biomarkers;
  if (b.her2Status === "unknown") return <span className="missing rounded-md px-2 py-1 text-xs">not recorded</span>;
  return <Tag tone={b.her2Status === "positive" ? "dab" : b.her2Status === "equivocal" ? "hold" : "plain"}>{b.her2Ihc === "not_reported" ? b.her2Status : b.her2Ihc}</Tag>;
};

export default function Cases() {
  const router = useRouter();
  const { patients } = usePatients();
  const [q, setQ] = useState("");
  if (!patients.length) return <Loading />;
  const list = patients.filter((p) => `${p.name} ${p.id} ${p.biomarkers.surrogateSubtype}`.toLowerCase().includes(q.toLowerCase()));
  const open = (p: PatientRecord) => { PatientStore.setActivePatientId(p.id); router.push(nextStep(p).href); };

  return (
    <main className="wrap py-10">
      <PageHead title="Cases" lead="Markers line up in columns so cases can be compared at a glance. A dashed cell was never recorded.">
        <input className="field w-64" placeholder="Search name, ID or subtype" aria-label="Search cases" value={q} onChange={(e) => setQ(e.target.value)} />
        <Link href="/patients/new" className="btn-solid">Register a patient</Link>
      </PageHead>
      <div className="panel mt-8">
        <table className="stack w-full text-left">
          <thead className="border-b border-line text-[13px] text-quiet">
            <tr>{["Patient", "ER", "PR", "HER2", "Ki-67", "Size", "Stage", "Next"].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-line">
            {list.map((p) => (
              <tr key={p.id} className="cursor-pointer hover:bg-haem-soft/50" onClick={() => open(p)}>
                <td className="stack-full px-4 py-4">
                  <button className="text-left font-bold hover:underline">{p.name}</button>
                  <p className="text-xs text-quiet">{p.biomarkers.surrogateSubtype}</p>
                </td>
                <td data-label="ER" className="px-4"><Receptor status={p.biomarkers.erStatus} pct={p.biomarkers.erPercent} /></td>
                <td data-label="PR" className="px-4"><Receptor status={p.biomarkers.prStatus} pct={p.biomarkers.prPercent} /></td>
                <td data-label="HER2" className="px-4">{her2(p)}</td>
                <td data-label="Ki-67" className="px-4 text-sm">{p.biomarkers.ki67Percent !== undefined ? `${p.biomarkers.ki67Percent}%` : <span className="missing rounded-md px-2 py-1 text-xs">not recorded</span>}</td>
                <td data-label="Size" className="px-4 text-sm">{p.clinicalStaging.tumorSizeMm ? `${p.clinicalStaging.tumorSizeMm} mm` : <span className="missing rounded-md px-2 py-1 text-xs">not recorded</span>}</td>
                <td data-label="Stage" className="px-4 text-sm font-semibold">{p.clinicalStaging.stageGroup.replace("Incomplete staging information", "Unknown")}</td>
                <td data-label="Next" className="px-4 text-sm text-haem">{nextStep(p).verb}</td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={8} className="px-4 py-10 text-center text-sm text-quiet">No case matches that search.</td></tr>}
          </tbody>
        </table>
      </div>
    </main>
  );
}
