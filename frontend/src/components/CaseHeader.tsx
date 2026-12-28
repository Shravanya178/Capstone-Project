"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PatientStore, type PatientRecord } from "../services/patientStore";
import { usePatients } from "../lib/clinical";

type State = "done" | "check" | "open";

/** The report's pipeline, as the route through one case. */
function chapters(p: PatientRecord): Array<{ name: string; href: string; steps: Array<[string, State]> }> {
  const has = p.documents.length > 0;
  const extracted = p.extractedFindings.length > 0;
  const b = p.biomarkers;
  const ran = p.treatmentOptions.length > 0;
  const bio: State = b.erStatus === "unknown" || b.her2Status === "unknown" || b.her2Status === "equivocal" ? (p.verified ? "check" : "open") : "done";
  return [
    { name: "Record", href: "/clinical-records", steps: [["Ingest", has ? "done" : "open"], ["Extract", extracted ? "done" : "open"], ["Verify", p.verified ? "done" : extracted ? "check" : "open"]] },
    { name: "Interpret", href: "/clinical-assessment", steps: [["Biomarkers", bio], ["Subtype", bio], ["Stage", p.clinicalStaging.isIncomplete ? (p.verified ? "check" : "open") : "done"]] },
    { name: "Decide", href: "/decision-support", steps: [
      ["Guidelines", p.guidelinesTriggered.length ? "done" : "open"],
      ["Safety", !ran ? "open" : ["safe"].includes(p.safetyStatus.overallStatus) ? "done" : "check"],
      ["Options", ran ? "done" : "open"],
    ] },
    { name: "Report", href: "/reports", steps: [["Decision record", ran ? "done" : "open"], ["Sign-off", p.signOff ? "done" : "open"]] },
  ];
}

const DOT: Record<State, string> = {
  done: "bg-haem border-haem",
  check: "bg-hold-soft border-hold",
  open: "bg-transparent border-dashed border-quiet/60",
};
const WORD: Record<State, string> = { done: "done", check: "needs attention", open: "not done" };

export default function CaseHeader({ patient: p }: { patient: PatientRecord }) {
  const path = usePathname();
  const { patients } = usePatients();
  return (
    <div className="no-print border-b border-line bg-sheet">
      <div className="wrap pt-5">
        {/* The top bar has no room for the case switcher on a phone. */}
        <select aria-label="Open case" className="field mb-3 font-semibold md:hidden" value={p.id} onChange={(e) => PatientStore.setActivePatientId(e.target.value)}>
          {patients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <p className="text-xl font-bold tracking-tight wide">{p.name}</p>
          <p className="font-mono text-xs text-quiet">{p.id}</p>
          <p className="text-sm text-quiet">{p.age} years, {p.sex.toLowerCase()}, {p.menopausalStatus === "unknown" ? "menopausal status unknown" : p.menopausalStatus}</p>
          <p className="ml-auto text-xs text-quiet">Synthetic demonstration record</p>
        </div>
        <nav aria-label="Case pipeline" className="mt-4 grid grid-cols-2 gap-x-6 md:grid-cols-4">
          {chapters(p).map((c) => {
            const on = path === c.href;
            return (
              <Link key={c.href} href={c.href} aria-current={on ? "step" : undefined}
                className={`border-b-[3px] pb-3 pt-1 transition-colors ${on ? "border-haem" : "border-transparent hover:border-line"}`}>
                <span className={`block text-sm font-bold ${on ? "text-ink" : "text-quiet"}`}>{c.name}</span>
                <span className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
                  {c.steps.map(([label, s]) => (
                    <span key={label} className="flex items-center gap-1.5 text-xs text-quiet">
                      <span className={`h-2 w-2 rounded-full border ${DOT[s]}`} aria-hidden="true" />
                      {label}<span className="sr-only">: {WORD[s]}</span>
                    </span>
                  ))}
                </span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
