"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import PetTurn from "../components/PetTurn";
import { Mark } from "../components/AppBar";
import ReportText from "../components/ReportText";
import { NucleiField, Membranes } from "../components/Stain";
import rules from "../lib/rules.json";
import model from "../lib/classifier.json";

/* The worked example from section 4.3.12 of the project report. */
const REPORT = `SURGICAL PATHOLOGY (synthetic example)
Tumour size: 2.5 cm.
ER: 85% positive.
PR: 40% positive.
HER2: IHC 2+.
Ki-67: 25%.
Nottingham grade 2.
Clinical stage: cT2 N0 M0.`;

const span = (s: string) => ({ start: REPORT.indexOf(s), end: REPORT.indexOf(s) + s.length });
const FOUND = [
  ["2.5 cm", "Tumour size"], ["ER: 85% positive", "Estrogen receptor"], ["PR: 40% positive", "Progesterone receptor"],
  ["HER2: IHC 2+", "HER2"], ["Ki-67: 25%", "Ki-67"], ["Nottingham grade 2", "Grade"], ["cT2 N0 M0", "Stage descriptors"],
].map(([s, label]) => ({ id: s, label, ...span(s) }));

const STEPS = [
  { title: "Read the report", body: "Patterns pick out eight kinds of finding. Each keeps its exact position, so you can check it against the sentence it came from.", on: FOUND.map((f) => f.id) },
  { title: "Interpret the markers", body: "ER and PR are positive at 1% or more. Ki-67 is high at 20% or more. HER2 at 2+ is equivocal, so it is not called either way.", on: ["ER: 85% positive", "PR: 40% positive", "HER2: IHC 2+", "Ki-67: 25%"] },
  { title: "Group the stage", body: "cT2, N0 and M0 give anatomical stage IIA under AJCC 8th edition. If any of the three were missing, the answer would be Unknown.", on: ["2.5 cm", "cT2 N0 M0"] },
  { title: "Ask the guidelines", body: "Five codified rules run against the findings. Here the HER2 reflex rule fires: order ISH or FISH before anyone considers anti-HER2 therapy.", on: ["HER2: IHC 2+"] },
  { title: "Write the record", body: "Everything lands in one JSON record with rule identifiers, evidence and what is still missing, ready for a clinician to accept or reject.", on: [] },
];

function Visual({ step }: { step: number }) {
  if (step === 1)
    return (
      <div className="flex flex-wrap items-center justify-center gap-6">
        {([["ER", 85], ["PR", 40], ["Ki-67", 25]] as const).map(([l, p]) => (
          <figure key={l} className="text-center"><NucleiField pct={p} label={l} size={128} /><figcaption className="mt-2 text-sm font-semibold">{l} {p}%</figcaption></figure>
        ))}
        <figure className="text-center"><Membranes score="2+" size={128} /><figcaption className="mt-2 text-sm font-semibold text-hold">HER2 2+ equivocal</figcaption></figure>
      </div>
    );
  if (step === 2)
    return (
      <div className="text-center">
        <p className="font-mono text-sm text-quiet">cT2 + cN0 + cM0</p>
        <p className="mt-2 text-7xl font-extrabold tracking-tighter wide text-haem">IIA</p>
        <p className="mt-2 text-sm text-quiet">AJCC 8th edition anatomical stage</p>
      </div>
    );
  if (step === 3)
    return (
      <div className="max-w-md rounded-2xl border border-hold/40 bg-hold-soft p-5 text-hold">
        <p className="font-mono text-xs">{rules.guidelines[4].id}</p>
        <p className="mt-2 text-lg font-bold">{rules.guidelines[4].name}</p>
        <p className="mt-2 text-sm">{rules.guidelines[4].action}</p>
      </div>
    );
  if (step === 4)
    return (
      <pre className="w-full max-w-md rounded-2xl bg-ink p-5 font-mono text-xs leading-6 text-[#D9D4F5]">{`{
  "er_status": "positive",
  "her2_status": "equivocal",
  "stage_group": "Stage IIA",
  "molecular_subtype": "unknown",
  "guideline": "ASCO-CAP-2018-HER2-REFLEX-005",
  "manual_review_required": true
}`}</pre>
    );
  return (
    <ul className="w-full max-w-md divide-y divide-line">
      {FOUND.map((f) => (
        <li key={f.id} className="flex justify-between gap-4 py-2.5 text-sm"><span className="text-quiet">{f.label}</span><span className="font-mono font-semibold">{f.id}</span></li>
      ))}
    </ul>
  );
}

function Walkthrough() {
  const [step, setStep] = useState(0);
  const refs = useRef<Array<HTMLLIElement | null>>([]);
  useEffect(() => {
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => e.isIntersecting && setStep(Number((e.target as HTMLElement).dataset.i))),
      { rootMargin: "-48% 0px -48% 0px" }
    );
    refs.current.forEach((r) => r && io.observe(r));
    return () => io.disconnect();
  }, []);
  return (
    <section id="how" className="border-y border-line bg-sheet py-20">
      <div className="wrap">
        <h2 className="max-w-3xl text-4xl font-bold leading-[1.05] tracking-tight wide sm:text-5xl">One report, followed all the way through</h2>
        <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-[1fr_1.15fr]">
          <ol>
            {STEPS.map((s, i) => (
              <li key={s.title} data-i={i} ref={(el) => { refs.current[i] = el; }}
                className={`flex min-h-[42vh] flex-col justify-center border-l-2 pl-6 transition-colors lg:min-h-[62vh] ${step === i ? "border-haem" : "border-line"}`}>
                <h3 className={`text-2xl font-bold tracking-tight ${step === i ? "" : "text-quiet"}`}>{s.title}</h3>
                <p className="mt-3 max-w-md leading-relaxed text-quiet">{s.body}</p>
                <div className="mt-6 lg:hidden"><Visual step={i} /></div>
              </li>
            ))}
          </ol>
          <div className="hidden lg:block">
            <div className="sticky top-10 flex h-[calc(100vh-5rem)] flex-col gap-4">
              <div className="rounded-2xl border border-line bg-paper p-6">
                <ReportText text={REPORT} marks={FOUND.filter((f) => STEPS[step].on.includes(f.id))} />
              </div>
              <div key={step} className="rise flex min-h-0 flex-1 items-center justify-center overflow-auto rounded-2xl border border-line p-6"><Visual step={step} /></div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function SafetyDemo() {
  const [lvef, setLvef] = useState(62);
  const [dvt, setDvt] = useState(false);
  const [pre, setPre] = useState(false);
  const drugs = [
    { name: "Trastuzumab and pertuzumab", rule: lvef < 50 ? rules.safety[0].id : null },
    { name: "Anthracyclines", rule: lvef < 50 ? rules.safety[1].id : null },
    { name: "Tamoxifen", rule: dvt ? rules.safety[2].id : null },
    { name: "Aromatase inhibitor alone", rule: pre ? rules.safety[4].id : null },
  ];
  return (
    <section className="wrap py-24">
      <div className="grid gap-10 lg:grid-cols-2">
        <div>
          <h2 className="text-4xl font-bold leading-[1.05] tracking-tight wide sm:text-5xl">Safety outranks the guideline</h2>
          <p className="mt-4 max-w-md leading-relaxed text-quiet">Change the patient and watch the rules react. A blocked option is struck through and kept, with the rule that blocked it.</p>
          <div className="mt-8 max-w-md space-y-5">
            <label className="block">
              <span className="flex justify-between text-sm font-semibold"><span>Heart function (LVEF)</span><span className={lvef < 50 ? "text-stop" : ""}>{lvef}%</span></span>
              <input type="range" min={30} max={70} value={lvef} onChange={(e) => setLvef(+e.target.value)} className="mt-2 w-full accent-haem" />
            </label>
            <label className="flex items-center gap-3 text-sm font-semibold"><input type="checkbox" checked={dvt} onChange={(e) => setDvt(e.target.checked)} className="h-4 w-4 accent-haem" />Past deep vein thrombosis</label>
            <label className="flex items-center gap-3 text-sm font-semibold"><input type="checkbox" checked={pre} onChange={(e) => setPre(e.target.checked)} className="h-4 w-4 accent-haem" />Premenopausal, no ovarian suppression</label>
          </div>
        </div>
        <ul className="self-center" aria-live="polite">
          {drugs.map((d) => (
            <li key={d.name} className={`border-b border-line py-5 transition-colors ${d.rule ? "text-stop" : ""}`}>
              <p className={`text-2xl font-bold tracking-tight ${d.rule ? "line-through decoration-2" : ""}`}>{d.name}</p>
              <p className="mt-1 font-mono text-xs">{d.rule ? `Blocked by ${d.rule}` : <span className="text-quiet">No rule fired for these inputs</span>}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export default function Landing() {
  return (
    <div>
      <header className="wrap flex h-20 items-center justify-between">
        <Mark />
        <nav className="flex items-center gap-5 text-sm font-semibold">
          <a href="#how" className="hidden text-quiet hover:text-ink sm:block">How it works</a>
          <Link href="/evidence" className="hidden text-quiet hover:text-ink sm:block">Method</Link>
          <Link href="/login" className="btn-solid">Sign in</Link>
        </nav>
      </header>

      <section className="wrap grid min-h-[calc(100svh-5rem)] items-center gap-6 pb-10 lg:grid-cols-[1.1fr_1fr]">
        <div className="rise">
          <h1 className="text-[2.9rem] font-extrabold leading-[0.98] tracking-[-0.035em] wide sm:text-7xl xl:text-[5rem]">
            It reads the report.<span className="block text-haem">It shows why.</span>
          </h1>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-quiet">
            Explainable, rule-based decision support for breast cancer. From pathology text to stage, guideline checks, safety flags and options, with the evidence attached to every step.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/login" className="btn-solid px-6 py-3">Try it on a report</Link>
            <a href="#how" className="btn-line px-6 py-3">See one case end to end</a>
          </div>
        </div>
        <figure className="relative">
          <PetTurn className="lg:h-[78vh]" />
          <figcaption className="text-center text-xs leading-relaxed text-quiet">
            Anonymised research PET from ACRIN-FLT-Breast (TCIA, CC BY 3.0). Drag to turn. The system reads reports, not images.
          </figcaption>
        </figure>
      </section>

      <Walkthrough />
      <SafetyDemo />

      <section className="wrap grid gap-10 pb-24 md:grid-cols-[1.6fr_1fr]">
        <div className="border-t-4 border-haem pt-5">
          <h2 className="text-3xl font-bold tracking-tight wide">Built for the oncologist</h2>
          <p className="mt-3 max-w-xl leading-relaxed text-quiet">Every case, every finding and every rule in one place. The oncologist checks what was read, records a decision on each option and signs the report.</p>
        </div>
        <div className="border-t-4 border-line pt-5">
          <h2 className="text-xl font-bold tracking-tight">Diagnostics send, and see nothing</h2>
          <p className="mt-3 leading-relaxed text-quiet">Pathology, radiology and lab staff submit reports and get a receipt. No patient data is shown to them.</p>
        </div>
      </section>

      <section className="relative isolate overflow-hidden bg-ink text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/img/nuclei.webp" alt="" className="absolute inset-0 -z-10 h-full w-full object-cover opacity-55" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-ink via-ink/75 to-transparent" />
        <div className="wrap py-32">
          <h2 className="max-w-2xl text-4xl font-bold leading-[1.05] tracking-tight wide sm:text-6xl">What it refuses to do</h2>
          <dl className="mt-10 grid max-w-2xl gap-8">
            {[
              ["Assume a missing value is normal", "No LVEF on record means insufficient information, not a healthy heart."],
              ["Rank treatments by a score", "Options are listed with their reasons. Priority stays with the clinical team."],
              ["Decide on its own", "Every output is for review. A clinician accepts, modifies or rejects it."],
            ].map(([t, d]) => (
              <div key={t}><dt className="text-xl font-bold">{t}</dt><dd className="mt-1 text-white/70">{d}</dd></div>
            ))}
          </dl>
        </div>
      </section>

      <section className="wrap grid items-center gap-10 py-24 lg:grid-cols-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/img/microscope.webp" alt="A researcher examining a slide under a microscope" className="h-full max-h-[520px] w-full rounded-3xl object-cover" />
        <div>
          <h2 className="text-4xl font-bold leading-[1.05] tracking-tight wide">Built on real research data, and honest about its limits</h2>
          <dl className="mt-8 divide-y divide-line">
            {[
              ["1,034", "TCGA-BRCA pathology reports processed"],
              ["4", "retrospective datasets through ingestion"],
              ["5 / 11 / 8", "guideline rules, safety rules, treatment templates"],
              [`${(model.accuracy * 100).toFixed(2)}%`, "Bio_ClinicalBERT agreement with rule-generated labels, not with pathologists"],
            ].map(([n, t]) => (
              <div key={t} className="flex items-baseline gap-6 py-4">
                <dt className="w-32 shrink-0 text-2xl font-extrabold tracking-tight wide text-haem">{n}</dt>
                <dd className="text-sm text-quiet">{t}</dd>
              </div>
            ))}
          </dl>
          <Link href="/evidence" className="btn-line mt-6">Read the method and limitations</Link>
        </div>
      </section>

      <footer className="relative isolate overflow-hidden bg-ink text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/img/lab.webp" alt="" className="absolute inset-0 -z-10 h-full w-full object-cover opacity-25" />
        <div className="wrap py-24">
          <p className="max-w-2xl text-3xl font-bold leading-tight tracking-tight wide sm:text-5xl">Open a case and follow the evidence.</p>
          <Link href="/login" className="btn mt-8 bg-white px-6 py-3 text-ink">Sign in</Link>
          <p className="mt-16 max-w-3xl text-sm leading-relaxed text-white/70">
            Shravanya Andhale, Nikhil Kadam, Sanket Patil and Khushi Shukla. Guided by Dr. Asma Parveen I. Siddavatam, Department of Information Technology, VESIT, Mumbai.
          </p>
          <p className="mt-3 text-xs text-white/50">Research prototype. Not for clinical use. Photographs from Unsplash.</p>
        </div>
      </footer>
    </div>
  );
}
