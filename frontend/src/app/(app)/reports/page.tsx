"use client";

import { useState } from "react";
import { PatientRecord, PatientStore } from "../../../services/patientStore";
import { CdssApi } from "../../../services/api";
import { readSession } from "../../../lib/session";
import { OPTION_GROUPS, SAFETY_WORDS, fmtDate, loadInstitution, optionState, toProfile, usePatients, words } from "../../../lib/clinical";
import CaseHeader from "../../../components/CaseHeader";
import { Loading, Notice } from "../../../components/ui";

const record = (p: PatientRecord) => ({
  ...(p.decisionRecord ?? { patient_profile: toProfile(p), note: "Engine not yet run for this case." }),
  clinician_decisions: p.treatmentOptions.filter((o) => o.doctorFeedback).map((o) => ({ option_id: o.id, option: o.title, ...o.doctorFeedback })),
  sign_off: p.signOff ?? null,
});

const Row = ({ k, v }: { k: string; v?: React.ReactNode }) => (
  <tr className="border-b border-line">
    <th className="w-44 py-1.5 pr-4 text-left align-top font-normal text-quiet">{k}</th>
    <td className="py-1.5 font-semibold">{v ?? <span className="font-normal italic text-quiet">not recorded</span>}</td>
  </tr>
);

const H = ({ children }: { children: React.ReactNode }) => <h2 className="keep mb-2 mt-8 border-b-2 border-ink pb-1 text-sm font-bold">{children}</h2>;

export default function Report() {
  const { patient: p } = usePatients();
  const [view, setView] = useState<"paper" | "json">("paper");
  const [lic, setLic] = useState("");
  if (!p) return <Loading />;
  const b = p.biomarkers;
  const s = p.clinicalStaging;
  const inst = loadInstitution();
  const json = JSON.stringify(record(p), null, 2);
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    a.download = `${p.id}-decision-record.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <>
      <CaseHeader patient={p} />
      <main className="wrap py-8">
        <div className="no-print mx-auto mb-5 flex max-w-[820px] flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label="View" className="flex gap-1 rounded-full bg-ink/5 p-1">
            {(["paper", "json"] as const).map((v) => (
              <button key={v} aria-pressed={view === v} onClick={() => setView(v)} className={`rounded-full px-4 py-1.5 text-sm font-semibold ${view === v ? "bg-ink text-white" : "text-quiet"}`}>{v === "paper" ? "Report" : "JSON record"}</button>
            ))}
          </div>
          <div className="flex gap-2">
            <button className="btn-line" onClick={download}>Download JSON</button>
            <button className="btn-solid" onClick={() => { setView("paper"); setTimeout(() => window.print(), 50); }}>Print or save PDF</button>
          </div>
        </div>

        {view === "json" ? (
          <pre className="mx-auto max-h-[70vh] max-w-[820px] overflow-y-auto rounded-2xl bg-ink p-6 font-mono text-xs leading-6 text-[#D9D4F5]">{json}</pre>
        ) : (
          <article className="print-flat mx-auto max-w-[820px] border border-line bg-white p-8 text-[13px] leading-relaxed shadow-[0_24px_60px_-30px_rgba(23,17,46,.35)] sm:p-14">
            <header className="flex flex-wrap justify-between gap-4 border-b-4 border-ink pb-4">
              <div>
                <p className="text-2xl font-extrabold tracking-tight wide">Breast cancer assessment</p>
                <p className="text-quiet">{inst.institution || "Decision support summary for tumour board review"}</p>
              </div>
              <div className="text-right font-mono text-xs"><p>{p.id}</p><p>{fmtDate(new Date().toISOString())}</p></div>
            </header>
            <p className="mt-3 text-xs text-quiet">Synthetic demonstration record. Research prototype output; not a diagnosis or prescription.</p>
            {!p.verified && <div className="mt-4"><Notice>Findings on this case have not been verified against the source report.</Notice></div>}

            <H>Patient</H>
            <table className="w-full"><tbody>
              <Row k="Name" v={p.name} />
              <Row k="Age and sex" v={`${p.age} years, ${p.sex.toLowerCase()}`} />
              <Row k="Menopausal status" v={p.menopausalStatus === "unknown" ? undefined : p.menopausalStatus} />
              <Row k="History" v={p.medicalHistory} />
              <Row k="Other conditions" v={p.comorbidities.join(", ") || undefined} />
              <Row k="Medicines" v={p.currentMedications.join(", ") || undefined} />
              <Row k="Allergies" v={p.knownAllergies.join(", ") || undefined} />
              <Row k="Source reports" v={p.documents.map((d) => d.name).join(", ") || undefined} />
            </tbody></table>

            <H>Tumour and stage</H>
            <table className="w-full"><tbody>
              <Row k="Histology" v={/pending/i.test(b.histologicType) ? undefined : `${b.histologicType}, ${b.histologicGrade}`} />
              <Row k="ER" v={b.erStatus === "unknown" ? undefined : `${b.erPercent !== undefined ? b.erPercent + "%, " : ""}${words(b.erStatus)}`} />
              <Row k="PR" v={b.prStatus === "unknown" ? undefined : `${b.prPercent !== undefined ? b.prPercent + "%, " : ""}${words(b.prStatus)}`} />
              <Row k="HER2" v={b.her2Status === "unknown" ? undefined : (b.her2Ihc === "not_reported" ? words(b.her2Status) : `IHC ${b.her2Ihc}, ${b.her2Status}`)} />
              <Row k="Ki-67" v={b.ki67Percent !== undefined ? `${b.ki67Percent}%` : undefined} />
              <Row k="Surrogate subtype" v={b.surrogateSubtype} />
              <Row k="TNM" v={`${s.tCategory} ${s.nCategory} ${s.mCategory}`} />
              <Row k="AJCC 8th stage" v={s.stageGroup} />
            </tbody></table>

            <H>Safety: {SAFETY_WORDS[p.safetyStatus.overallStatus]}</H>
            {p.safetyStatus.warnings.map((w, i) => (
              <p key={i} className="keep mb-2"><strong>{w.title}.</strong> {w.description} Action: {w.clinicalAction}</p>
            ))}
            {!!p.missingSafety?.length && <p>Not on record: {p.missingSafety.join("; ")}.</p>}

            <H>Guideline rules matched</H>
            {p.guidelinesTriggered.map((g) => <p key={g.ruleId} className="keep mb-1"><span className="font-mono text-xs">{g.ruleId}</span> {g.ruleName} ({g.status === "applicable" ? "applicable" : p.decisionRecord?.guideline_check.checks.find((c) => c.rule_id === g.ruleId)?.result === "insufficient_information" ? "insufficient information" : "needs review"})</p>)}
            {!p.guidelinesTriggered.length && <p className="italic text-quiet">None recorded.</p>}

            <H>Treatment options and decisions</H>
            {OPTION_GROUPS.map((g) => {
              const list = p.treatmentOptions.filter((o) => optionState(o) === g.state);
              return list.length ? (
                <div key={g.state} className="keep mb-3">
                  <p className="font-bold">{g.title}</p>
                  <ul className="list-disc pl-5">
                    {list.map((o) => (
                      <li key={o.id}>{o.title}{o.doctorFeedback && <span className="block text-quiet">{words(o.doctorFeedback.action)} by {o.doctorFeedback.oncologistName}. {o.doctorFeedback.comment}</span>}</li>
                    ))}
                  </ul>
                </div>
              ) : null;
            })}
            {!p.treatmentOptions.length && <p className="italic text-quiet">No options generated.</p>}

            <div className="keep">
              <H>Sign-off</H>
              {p.signOff ? (
                <p>Signed by <strong>{p.signOff.name}</strong> ({p.signOff.license}) on {fmtDate(p.signOff.date)}.
                  <button className="no-print ml-3 text-haem underline" onClick={() => PatientStore.signReport(p.id, undefined)}>Withdraw</button></p>
              ) : (
                <>
                  <p className="print:block">I have checked the findings against the source report and reviewed the safety results.</p>
                  <div className="mt-8 hidden justify-between print:flex"><span>Signature ______________________</span><span>Date ____________</span></div>
                  <form className="no-print mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); PatientStore.signReport(p.id, { name: readSession()!.user.name, license: lic.trim(), date: new Date().toISOString() }); CdssApi.logAction("signed a report", p.id).catch(() => {}); }}>
                    <p className="self-center font-semibold">Signing as {readSession()?.user.name}</p>
                    <input className="field w-44" required aria-label="Registration number" placeholder={inst.license || "Registration number"} value={lic} onChange={(e) => setLic(e.target.value)} />
                    <button className="btn-solid" disabled={!p.verified}>Sign report</button>
                  </form>
                </>
              )}
            </div>
          </article>
        )}
      </main>
    </>
  );
}
