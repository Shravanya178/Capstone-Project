"use client";

import { useEffect, useState } from "react";
import { CdssApi } from "../../../services/api";
import type { AssessmentBundle, SampleCaseMeta } from "../../../types/cdss";
import { findingsFromBundle, words } from "../../../lib/clinical";
import ReportText, { cleanText, Mark } from "../../../components/ReportText";
import { Notice, PageHead, Tag } from "../../../components/ui";

const DEFAULT = `Invasive ductal carcinoma, Nottingham grade 2.
Tumour size: 2.5 cm.
ER: 85% positive.
PR: 40% positive.
HER2 IHC 2+.
Ki-67: 25%.
Surgical margins negative.
cT2 cN0 cM0.`;

/** Optional check by the auxiliary transformer; it changes nothing in the assessment. */
function SecondOpinion({ text }: { text: string }) {
  const [state, setState] = useState<{ rows?: Awaited<ReturnType<typeof CdssApi.classify>>["findings"]; error?: string; busy?: boolean }>({});
  const ask = async () => {
    setState({ busy: true });
    try {
      setState({ rows: (await CdssApi.classify(text)).findings });
    } catch (e: any) {
      setState({ error: e.message });
    }
  };
  if (state.error) return <p className="mt-3 text-sm text-hold">{state.error}</p>;
  if (!state.rows) return <button className="btn-line mt-3" disabled={state.busy} onClick={ask}>{state.busy ? "Loading the model…" : "Compare with Bio_ClinicalBERT"}</button>;
  return (
    <div className="panel mt-3 p-4">
      <p className="text-xs text-quiet">Auxiliary classifier, trained on labels the rules generated. Agreement is not clinical validation.</p>
      <table className="mt-2 w-full text-left text-sm">
        <thead className="text-xs text-quiet"><tr><th className="py-1 font-semibold">Text read</th><th className="font-semibold">Rules</th><th className="font-semibold">Classifier</th><th /></tr></thead>
        <tbody className="divide-y divide-line">
          {state.rows.map((r, i) => (
            <tr key={i}>
              <td className="break-all py-1.5 font-mono text-xs">{r.raw_value}</td>
              <td>{words(r.value)}</td>
              <td className="font-mono text-xs">{r.label} {Math.round(r.confidence * 100)}%</td>
              <td className="text-right"><Tag tone={r.agrees ? "haem" : "hold"}>{r.agrees ? "Agrees" : "Differs"}</Tag></td>
            </tr>
          ))}
          {!state.rows.length && <tr><td colSpan={4} className="py-2 text-quiet">None of the findings here is a kind the classifier was trained on.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function Stage({ n, title, summary, children }: { n: number; title: string; summary: string; children: React.ReactNode }) {
  return (
    <li className="rise relative border-l-2 border-haem pb-8 pl-7 last:pb-0" style={{ animationDelay: `${n * 70}ms` }}>
      <span className="absolute -left-[13px] top-0 flex h-6 w-6 items-center justify-center rounded-full bg-haem text-xs font-bold text-white">{n}</span>
      <h3 className="h-sec">{title}</h3>
      <p className="text-sm text-quiet">{summary}</p>
      <div className="mt-3">{children}</div>
    </li>
  );
}

export default function Engine() {
  const [mode, setMode] = useState<"text" | "file" | "sample">("text");
  const [text, setText] = useState(DEFAULT);
  const [file, setFile] = useState<File | null>(null);
  const [record, setRecord] = useState("");
  const [samples, setSamples] = useState<SampleCaseMeta[]>([]);
  const [result, setResult] = useState<{ bundle: AssessmentBundle; source: string; ms: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { CdssApi.listSampleCases().then(setSamples).catch(() => setSamples([])); }, [mode]);

  const run = async (job: () => Promise<AssessmentBundle>, source: string) => {
    setBusy(true); setError("");
    const t = performance.now();
    try {
      const bundle = await job();
      setResult({ bundle, source, ms: Math.round(performance.now() - t) });
    } catch (e: any) {
      setResult(null);
      setError(e.message.replace(/File \S+\.dcm /, "This file "));
    } finally {
      setBusy(false);
    }
  };

  const b = result?.bundle;
  const found = b ? findingsFromBundle(b, "input") : [];
  const clean = result ? cleanText(b?.ingestion?.source_text ?? result.source) : "";
  const marks: Mark[] = found.flatMap((f) => (f.span && clean.slice(...f.span) === f.originalText ? [{ id: f.id, start: f.span[0], end: f.span[1], label: f.label }] : []));
  const bio = b?.patient_profile.pathology_biomarkers as any;

  return (
    <main className="wrap py-10">
      <PageHead title="Engine console" lead="Send input to the running backend and see what each stage of the pipeline returns. Nothing here is mocked." />

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[420px_minmax(0,1fr)]">
        <section className="min-w-0 self-start lg:sticky lg:top-24">
          <div role="tablist" className="flex gap-1 rounded-full bg-ink/5 p-1">
            {([["text", "Report text"], ["file", "File"], ["sample", "Sample cases"]] as const).map(([k, l]) => (
              <button key={k} role="tab" aria-selected={mode === k} onClick={() => setMode(k)} className={`flex-1 rounded-full py-1.5 text-sm font-semibold ${mode === k ? "bg-ink text-white" : "text-quiet"}`}>{l}</button>
            ))}
          </div>
          <div className="panel mt-3 p-5">
            {mode === "text" && (
              <>
                <textarea aria-label="Report text" rows={12} className="field font-mono text-[13px]" value={text} onChange={(e) => setText(e.target.value)} />
                <button className="btn-solid mt-3 w-full" disabled={busy || !text.trim()} onClick={() => run(() => CdssApi.assessText(text), text)}>{busy ? "Running…" : "Run the pipeline"}</button>
              </>
            )}
            {mode === "file" && (
              <>
                <p className="text-sm text-quiet">A .txt report, a DICOM Structured Report (.dcm), a TCGA report CSV, or the TCIA, I-SPY-1 or BreastPathQ workbook. Image DICOM files are rejected.</p>
                <input type="file" aria-label="Clinical file" accept=".txt,.csv,.xlsx,.dcm" className="mt-3 w-full text-sm" onChange={(e) => { setFile(e.target.files?.[0] || null); setRecord(""); setResult(null); }} />
                {b?.ingestion && (
                  <label className="mt-4 block">
                    <span className="label">Record ({b.ingestion.record_ids.length.toLocaleString()} in this file)</span>
                    <input className="field font-mono" list="records" placeholder={b.ingestion.record_id} value={record} onChange={(e) => setRecord(e.target.value)} />
                    <datalist id="records">{b.ingestion.record_ids.map((id) => <option key={id} value={id} />)}</datalist>
                  </label>
                )}
                <button className="btn-solid mt-4 w-full" disabled={busy || !file}
                  onClick={async () => file && run(() => CdssApi.uploadFile(file, record.trim()), file.name.toLowerCase().endsWith(".txt") ? await file.text() : "")}>
                  {busy ? "Running…" : record.trim() ? "Run this record" : "Ingest and run"}
                </button>
              </>
            )}
            {mode === "sample" && (
              <ul className="space-y-2">
                {samples.map((s) => (
                  <li key={s.case_id}>
                    <button disabled={busy} onClick={() => run(() => CdssApi.getSampleAssessment(s.case_id), "")} className="w-full rounded-xl border border-line p-3 text-left hover:border-haem">
                      <span className="block text-sm font-bold">{s.title}</span><span className="block text-xs text-quiet">{s.description}</span>
                    </button>
                  </li>
                ))}
                {!samples.length && <li className="text-sm text-quiet">The engine is not reachable.</li>}
              </ul>
            )}
          </div>
        </section>

        <section aria-live="polite" className="min-w-0">
          {error && <Notice tone="stop">{error}</Notice>}
          {!b && !error && <p className="missing rounded-2xl p-10 text-sm">{busy ? "Waiting for the engine…" : "No run yet. The stages will appear here."}</p>}
          {b && result && (
            <ol>
              <Stage n={1} title="Ingest and validate" summary={`Canonical profile validated against JSON Schema. Returned in ${result.ms} ms.`}>
                <p className="font-mono text-xs">{b.patient_profile.patient_id} ({b.ingestion?.dataset ?? b.patient_profile.source_dataset})</p>
                {!!b.patient_profile.clinical_timepoints?.length && (
                  <div className="mt-3">
                    <p className="text-xs text-quiet">Observations by time point. Only baseline and pre-treatment values describe the untreated tumour.</p>
                    <p className="mt-1.5 flex flex-wrap gap-2">
                      {b.patient_profile.clinical_timepoints.map((t) => (
                        <Tag key={t.timepoint} tone={t.timepoint === "baseline" || t.timepoint === "pre_treatment" ? "haem" : "hold"}>{words(t.timepoint)}: {t.observations.length}</Tag>
                      ))}
                    </p>
                  </div>
                )}
              </Stage>
              <Stage n={2} title="Extract" summary={found.length ? `${found.length} findings with position and confidence.` : "This input was already structured, or nothing was recognised."}>
                {marks.length > 0 && <div className="panel mb-3 p-4"><ReportText text={clean} marks={marks} /></div>}
                <div className="flex flex-wrap gap-2">{found.map((f) => <Tag key={f.id} tone="eosin">{f.label}: {String(f.verifiedValue)}</Tag>)}</div>
                {clean && found.length > 0 && <SecondOpinion key={clean} text={clean} />}
              </Stage>
              <Stage n={3} title="Interpret biomarkers" summary={`Surrogate subtype: ${words(bio.molecular_subtype)}`}>
                <div className="flex flex-wrap gap-2">
                  {(["er_status", "pr_status", "her2_status"] as const).map((k) => <Tag key={k} tone={bio[k] === "positive" ? "dab" : bio[k] === "not_reported" ? "missing" : "plain"}>{k.split("_")[0].toUpperCase()}: {words(bio[k])}</Tag>)}
                  <Tag tone={bio.ki67_index == null ? "missing" : "plain"}>Ki-67: {bio.ki67_index == null ? "not reported" : `${bio.ki67_index}%`}</Tag>
                </div>
              </Stage>
              <Stage n={4} title="Stage" summary={b.staging?.rationale || ""}>
                <p className="text-3xl font-extrabold tracking-tight wide text-haem">{b.staging?.stage_group}</p>
              </Stage>
              <Stage n={5} title="Check guidelines" summary={`${b.guideline_check.checks.length} rules evaluated.`}>
                <ul className="space-y-1">{b.guideline_check.checks.map((c) => (
                  <li key={c.rule_id} className="flex flex-wrap justify-between gap-2 text-sm"><span className="font-mono text-xs">{c.rule_id}</span><Tag tone={c.result === "applicable" ? "haem" : c.result === "not_applicable" ? "plain" : "hold"}>{words(c.result)}</Tag></li>
                ))}</ul>
              </Stage>
              <Stage n={6} title="Check safety" summary={words(b.safety_assessment.overall_safety_status)}>
                <ul className="space-y-1 text-sm">{b.safety_assessment.safety_findings.map((f) => <li key={f.finding_id} className="text-stop">{f.medication_or_class}: {f.triggering_condition}</li>)}</ul>
                {b.safety_assessment.missing_safety_information.length > 0 && <p className="missing mt-2 rounded-lg p-3 text-xs">Missing: {b.safety_assessment.missing_safety_information.join("; ")}</p>}
              </Stage>
              <Stage n={7} title="Generate options" summary={`${b.treatment_plan.treatment_options.length} templates evaluated, in catalogue order, unranked.`}>
                <ul className="divide-y divide-line">{b.treatment_plan.treatment_options.map((o) => (
                  <li key={o.treatment_option_id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><span className="max-w-md">{o.regimen_or_modality}</span><Tag tone={o.eligibility_status === "supported_for_consideration" ? "haem" : o.eligibility_status === "contraindication_flagged" ? "stop" : o.eligibility_status === "not_supported_by_available_information" ? "plain" : "hold"}>{words(o.eligibility_status)}</Tag></li>
                ))}</ul>
              </Stage>
              <Stage n={8} title="Decision record" summary="The complete JSON a downstream system would receive.">
                <details><summary className="cursor-pointer text-sm font-semibold text-haem">Show JSON</summary>
                  <pre className="mt-3 max-h-[60vh] overflow-y-auto rounded-xl bg-ink p-4 font-mono text-xs leading-6 text-[#D9D4F5]">{JSON.stringify(b, null, 2)}</pre>
                </details>
              </Stage>
            </ol>
          )}
        </section>
      </div>
    </main>
  );
}
