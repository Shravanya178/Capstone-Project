"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ClinicalDocument, ExtractedFinding, PatientStore } from "../../../services/patientStore";
import { CdssApi } from "../../../services/api";
import { evaluateCase, findingsFromBundle, locate, usePatients, withMissing } from "../../../lib/clinical";
import ReportText, { cleanText, Mark } from "../../../components/ReportText";
import CaseHeader from "../../../components/CaseHeader";
import { CATEGORIES } from "../../../lib/categories";
import { Loading, Notice, Tag } from "../../../components/ui";

const SAMPLE = `SURGICAL PATHOLOGY REPORT (synthetic)
Specimen: core needle biopsy, left breast.
Histology: Invasive ductal carcinoma, Nottingham grade 2.
Tumour size: 2.5 cm.
Estrogen Receptor (ER): 85% positive.
Progesterone Receptor (PR): 40% positive.
HER2 IHC: Score 2+ (equivocal).
Ki-67 index: 25%.
Surgical margins are negative. No evidence of axillary lymphadenopathy.
Clinical stage: cT2 cN0 cM0.`;

export default function Records() {
  const router = useRouter();
  const { patient, refresh } = usePatients();
  const [docId, setDocId] = useState("");
  const [findings, setFindings] = useState<ExtractedFinding[]>([]);
  const [selected, setSelected] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<"" | "extract" | "evaluate">("");
  const [error, setError] = useState("");
  const [draft, setDraft] = useState({ name: "", category: CATEGORIES[0], text: "" });

  // Reset local edits only when the case or its stored findings change.
  const stamp = patient ? `${patient.id}:${JSON.stringify(patient.extractedFindings)}` : "";
  useEffect(() => {
    if (!patient) return;
    setFindings(patient.extractedFindings.length ? withMissing(patient.extractedFindings.filter((f) => f.status !== "missing")) : []);
    setDocId((d) => (patient.documents.some((x) => x.id === d) ? d : patient.documents[0]?.id || ""));
    setError("");
  }, [stamp]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!patient) return <Loading />;
  const doc = patient.documents.find((d) => d.id === docId);
  const text = cleanText(doc?.rawText || "");
  const marks: Mark[] = findings.flatMap((f) => {
    const at = locate(text, f);
    return at ? [{ id: f.id, start: at[0], end: at[1], label: f.label }] : [];
  });
  const patch = (id: string, v: Partial<ExtractedFinding>) => setFindings((all) => all.map((f) => (f.id === id ? { ...f, ...v } : f)));

  const addDocument = (e: React.FormEvent) => {
    e.preventDefault();
    const d = PatientStore.addDocument(patient.id, {
      name: draft.name.trim() || `${draft.category}.txt`, category: draft.category, fileType: "text/plain",
      fileSize: `${Math.max(1, Math.round(draft.text.length / 1024))} KB`, rawText: draft.text.trim(),
    });
    setDraft({ name: "", category: CATEGORIES[0], text: "" });
    setAdding(false);
    setDocId(d.id);
    refresh();
  };

  const extract = async () => {
    if (!doc) return;
    setBusy("extract"); setError("");
    try {
      const bundle = await CdssApi.assessText(doc.rawText, patient.id);
      const found = findingsFromBundle(bundle, doc.name);
      if (!found.length) setError("The engine read the report and recognised no findings. You can type values into the rows below.");
      const next = withMissing(found);
      setFindings(next);
      PatientStore.updateFindings(patient.id, found);
      refresh();
      setSelected(found[0]?.id || "");
    } catch (e: any) {
      setError(`${e.message} Nothing was extracted and no sample values were filled in.`);
    } finally {
      setBusy("");
    }
  };

  const confirm = async () => {
    setBusy("evaluate");
    const kept = findings.map((f) => (f.status === "missing" && String(f.verifiedValue).trim() ? { ...f, status: "edited" as const } : f));
    PatientStore.confirmAndMapRecord(patient.id, kept);
    CdssApi.logAction("verified findings", patient.id).catch(() => {});
    await evaluateCase(patient.id);
    setBusy("");
    router.push("/clinical-assessment");
  };

  const showForm = adding || !patient.documents.length;

  return (
    <>
      <CaseHeader patient={patient} />
      <main className="wrap py-8">
        <div className="flex flex-wrap items-center gap-2">
          {patient.documents.map((d) => (
            <button key={d.id} onClick={() => { setDocId(d.id); setAdding(false); }}
              className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${d.id === docId && !adding ? "border-ink bg-ink text-white" : "border-line bg-sheet text-quiet"}`}>
              {d.category}
            </button>
          ))}
          {patient.documents.length > 0 && <button className="btn-line py-1.5" onClick={() => setAdding(!adding)}>{adding ? "Cancel" : "Add a report"}</button>}
        </div>

        {showForm ? (
          <form onSubmit={addDocument} className="panel mt-5 grid max-w-3xl gap-4 p-6">
            <h2 className="h-sec">Add a report</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <label><span className="label">File name</span><input className="field" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="biopsy.txt" /></label>
              <label><span className="label">Type</span><select className="field" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as ClinicalDocument["category"] })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
            </div>
            <label><span className="label">Report text</span><textarea required rows={10} className="field font-mono text-[13px]" value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} placeholder="Paste the report here. PDF and scanned pages are not supported." /></label>
            <div className="flex flex-wrap gap-3">
              <button className="btn-solid">Attach report</button>
              <button type="button" className="btn-line" onClick={() => setDraft({ ...draft, name: "synthetic_biopsy.txt", text: SAMPLE })}>Fill with a sample</button>
              <label className="btn-line cursor-pointer">Open a .txt file
                <input type="file" accept=".txt" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setDraft({ ...draft, name: f.name, text: await f.text() }); }} />
              </label>
            </div>
          </form>
        ) : (
          <div className="mt-5 grid gap-6 lg:grid-cols-[1.15fr_1fr]">
            <section className="self-start lg:sticky lg:top-20">
              <div className="panel max-h-[72vh] overflow-auto p-6">
                <ReportText text={text} marks={marks} selected={selected} onSelect={(id) => { setSelected(id); document.getElementById(`row-${id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }); }} />
              </div>
              <p className="mt-2 text-xs text-quiet">{doc?.name}. Pink marks what was read; select one to find its row.</p>
              <button onClick={extract} disabled={!!busy} className="btn-solid mt-3">{busy === "extract" ? "Reading…" : findings.length ? "Read the report again" : "Extract findings"}</button>
            </section>

            <section>
              {error && <div className="mb-3"><Notice>{error}</Notice></div>}
              {!findings.length ? (
                <p className="missing rounded-2xl p-8 text-sm">Nothing extracted yet. Extraction looks for tumour size, ER, PR, HER2, Ki-67, grade, lymph nodes and margins, with negation and uncertainty.</p>
              ) : (
                <ul className="space-y-2.5">
                  {findings.map((f) => (
                    <li key={f.id} id={`row-${f.id}`} onClick={() => setSelected(f.id)}
                      className={`rounded-xl p-4 ${f.status === "missing" ? "missing" : `border bg-sheet ${selected === f.id ? "border-eosin" : "border-line"}`} ${f.status === "rejected" ? "opacity-50" : ""}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-bold text-ink">{f.label}</p>
                        <span className="flex gap-1.5">
                          {f.status === "missing" && <Tag tone="missing">not found</Tag>}
                          {f.negation && <Tag tone="plain">negated or negative</Tag>}
                          {f.uncertainty && <Tag tone="hold">hedged in report</Tag>}
                          {f.confidence > 0 && <Tag tone="eosin">confidence {Math.round(f.confidence * 100)}%</Tag>}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <input aria-label={f.label} className="field w-44 py-1.5 text-ink" value={String(f.verifiedValue)} placeholder="Leave empty"
                          onChange={(e) => patch(f.id, { verifiedValue: e.target.value, status: e.target.value || !f.id.startsWith("MISSING") ? "edited" : "missing" })} />
                        {f.unit && <span className="text-sm text-quiet">{f.unit}</span>}
                        {f.status !== "missing" && (
                          <span className="ml-auto flex gap-1" role="group" aria-label={`Verdict for ${f.label}`}>
                            {(["confirmed", "uncertain", "rejected"] as const).map((s) => (
                              <button key={s} onClick={() => patch(f.id, { status: s })} aria-pressed={f.status === s}
                                className={`rounded-full px-3 py-1 text-xs font-semibold ${f.status === s ? "bg-ink text-white" : "bg-ink/5 text-quiet hover:text-ink"}`}>
                                {s === "confirmed" ? "Correct" : s === "uncertain" ? "Unsure" : "Reject"}
                              </button>
                            ))}
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {findings.length > 0 && (
                <button onClick={confirm} disabled={!!busy} className="btn-solid mt-5 w-full py-3">{busy === "evaluate" ? "Evaluating…" : "Confirm and evaluate the case"}</button>
              )}
            </section>
          </div>
        )}
      </main>
    </>
  );
}
