import { PageHead, Tag } from "../../../components/ui";
import model from "../../../lib/classifier.json";
import rules from "../../../lib/rules.json";

const PIPELINE = [
  ["Ingest", "CSV, XLSX, text and DICOM SR"], ["Validate and normalise", "JSON Schema 2020-12, eight missing-data states, temporal class"],
  ["Extract", "Eight categories, negation, uncertainty, provenance"], ["Interpret", "ER, PR, HER2, Ki-67, grade, subtype"],
  ["Stage", "AJCC 8th anatomical groups"], ["Guidelines", "5 forward-chaining rules"], ["Safety", "11 contraindication rules"],
  ["Options", "8 templates with safety overrides"], ["Record", "One explainable JSON"],
];
const CLASSES = ["ER positive", "ER negative", "ER low", "HER2 positive", "HER2 negative", "HER2 equivocal", "Grade 1", "Grade 2", "Grade 3", "Invasive ductal", "Invasive lobular", "Normal or benign"];
const pct = (n: number) => `${(n * 100).toFixed(2)}%`;
const DATA = [
  ["TCGA-BRCA", "1,034 pathology reports"], ["TCIA Breast Diagnosis", "51 patients"], ["I-SPY-1 (ACRIN 6657)", "221 records"],
  ["BreastPathQ", "54 patients, 96 specimens"], ["ACRIN-FLT-Breast", "PET files, used to test DICOM rejection of non-SR input"],
];
const LIMITS = [
  "No independent clinical validation. Evaluation used retrospective data and test scenarios.",
  "Extraction relies on patterns and will miss unfamiliar wording.",
  "Bio_ClinicalBERT scores measure agreement with rule-generated labels. Its weights are not packaged.",
  "No PDF, OCR or image interpretation.",
  "Five guideline rules and eight treatment templates do not cover every pathway.",
  "Hepatic number thresholds are documented but not connected to a rule.",
  "DICOM SR parsing was tested on synthetic fixtures only.",
  "Sign-in uses two demonstration accounts. There is no encryption at rest, and cases live in the oncologist's browser.",
];

export default function Method() {
  return (
    <main className="wrap py-10">
      <PageHead title="Method and limits" lead="A deterministic, forward-chaining pipeline. Every conclusion can be traced to a rule and a piece of text." />

      <ol className="mt-10 grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-3 lg:grid-cols-9">
        {PIPELINE.map(([t, d], i) => (
          <li key={t} className="bg-sheet p-4">
            <p className="text-2xl font-extrabold text-haem-mid">{i + 1}</p>
            <p className="mt-2 text-sm font-bold leading-tight">{t}</p>
            <p className="mt-1 text-xs leading-snug text-quiet">{d}</p>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm text-quiet">Bio_ClinicalBERT sits beside this pipeline as an auxiliary 12-class sentence classifier. It does not make any decision.</p>

      <section className="mt-14 grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2">
        <div className="bg-sheet p-6"><h2 className="h-sec">Oncologist</h2><p className="mt-2 text-sm leading-relaxed text-quiet">The main user. Opens cases, checks findings, runs the rules, records decisions, signs reports and reads the activity log.</p></div>
        <div className="bg-sheet p-6"><h2 className="h-sec">Diagnostics</h2><p className="mt-2 text-sm leading-relaxed text-quiet">Pathology, radiology and lab staff. They send reports with a case ID and birth date, and can view nothing. The backend refuses every request for patient data.</p></div>
      </section>

      <section className="mt-14">
        <h2 className="text-2xl font-bold tracking-tight wide">Rule register</h2>
        <p className="mt-1 text-sm text-quiet">Generated from the backend registries.</p>
        {[
          { title: `${rules.safety.length} safety rules`, rows: rules.safety.map((r) => ({ id: r.id, main: r.drug, detail: r.when, tag: r.severity })) },
          { title: `${rules.guidelines.length} guideline rules`, rows: rules.guidelines.map((r) => ({ id: r.id, main: r.name, detail: r.action, tag: "" })) },
          { title: `${rules.templates.length} treatment templates`, rows: rules.templates.map((r) => ({ id: r.id, main: r.name, detail: "", tag: "" })) },
        ].map((g, i) => (
          <details key={g.title} open={i === 0} className="panel mt-4">
            <summary className="cursor-pointer px-5 py-4 font-bold">{g.title}</summary>
            <ul className="divide-y divide-line border-t border-line">
              {g.rows.map((r) => (
                <li key={r.id} className="grid gap-1 px-5 py-3 text-sm md:grid-cols-[300px_1fr_auto] md:gap-4">
                  <span className="font-mono text-xs text-quiet">{r.id}</span>
                  <span><strong>{r.main}</strong>{r.detail && <span className="block text-quiet">{r.detail}</span>}</span>
                  {r.tag && <span><Tag tone={r.tag === "critical" ? "stop" : "hold"}>{r.tag}</Tag></span>}
                </li>
              ))}
            </ul>
          </details>
        ))}
      </section>

      <section className="mt-14 grid gap-10 md:grid-cols-2">
        <div>
          <h2 className="h-sec">Datasets</h2>
          <dl className="mt-3 divide-y divide-line">{DATA.map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-2.5 text-sm"><dt className="font-semibold">{k}</dt><dd className="text-right text-quiet">{v}</dd></div>)}</dl>
          <h2 className="h-sec mt-10">Bio_ClinicalBERT classes</h2>
          <p className="mt-2 flex flex-wrap gap-2">{CLASSES.map((c) => <Tag key={c}>{c}</Tag>)}</p>
          <p className="mt-3 text-sm text-quiet">
            {model.examples.toLocaleString("en-US")} sentences from {model.patients.toLocaleString("en-US")} patients, split by patient ({model.split.train} / {model.split.validation} / {model.split.test}).
            Test accuracy {pct(model.accuracy)}, macro F1 {model.macroF1.toFixed(4)}. On the {model.unseen.examples} test sentences whose wording was not in training, accuracy was {pct(model.unseen.accuracy)}.
          </p>
          <dl className="mt-3 divide-y divide-line">
            {(model.sources as { name: string; accuracy: number; examples: number }[]).map((r) => <div key={r.name} className="flex justify-between gap-4 py-2 text-sm"><dt>{r.name}</dt><dd className="text-right text-quiet">{pct(r.accuracy)} on {r.examples} test {r.examples === 1 ? "sentence" : "sentences"}</dd></div>)}
          </dl>
          <p className="mt-3 text-sm text-quiet">TCGA labels come from the rule extractor, so this is agreement with the rules, not with a pathologist. ACRIN-FLT has no reports: its sentences were written from coded case forms.</p>
        </div>
        <div>
          <h2 className="h-sec">Limitations</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed">{LIMITS.map((l) => <li key={l}>{l}</li>)}</ul>
          <h2 className="h-sec mt-10">Team</h2>
          <p className="mt-2 text-sm leading-relaxed text-quiet">Shravanya Andhale, Nikhil Kadam, Sanket Patil, Khushi Shukla. Guide: Dr. Asma Parveen I. Siddavatam, Department of Information Technology, VESIT Mumbai.</p>
          <h2 className="h-sec mt-10">Image credit</h2>
          <p className="mt-2 text-sm leading-relaxed text-quiet">PET frames: Kinahan P, et al. Data from ACRIN-FLT-Breast, The Cancer Imaging Archive (2017), doi 10.7937/K9/TCIA.2017.ol20zmxg, CC BY 3.0. Projected and recoloured.</p>
        </div>
      </section>
    </main>
  );
}
