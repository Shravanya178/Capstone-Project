"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PatientStore } from "../../../../services/patientStore";
import { PageHead } from "../../../../components/ui";
import rules from "../../../../lib/rules.json";

const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

export default function Register() {
  const router = useRouter();
  const [f, setF] = useState({
    name: "", dob: "", sex: "Female", diagnosisDate: new Date().toISOString().split("T")[0],
    menopausalStatus: "unknown", pregnancyStatus: "untested",
    medicalHistory: "", comorbidities: "", currentMedications: "", knownAllergies: "",
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const active = [
    { i: 4, on: f.menopausalStatus === "premenopausal", why: "Premenopausal" },
    { i: 2, on: /dvt|thrombo|embol/i.test(f.comorbidities), why: "Clot history" },
    { i: 3, on: /fluoxetine|paroxetine|bupropion/i.test(f.currentMedications), why: "Strong CYP2D6 inhibitor" },
    { i: 8, on: /lupus|crohn|colitis|autoimmune/i.test(f.comorbidities), why: "Autoimmune condition (confirm it is active)" },
    { i: 10, on: f.pregnancyStatus === "positive", why: "Pregnant" },
  ].filter((a) => a.on);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const born = new Date(f.dob);
    const age = Math.floor((Date.now() - born.getTime()) / 31_557_600_000);
    PatientStore.registerPatient({
      name: f.name.trim(), dob: f.dob, age, sex: f.sex as "Female" | "Male", diagnosisDate: f.diagnosisDate,
      medicalHistory: f.medicalHistory.trim() || "Not documented.",
      comorbidities: list(f.comorbidities), currentMedications: list(f.currentMedications), knownAllergies: list(f.knownAllergies),
      menopausalStatus: f.menopausalStatus as any, pregnancyStatus: f.pregnancyStatus as any,
    });
    router.push("/clinical-records");
  };

  const input = (k: keyof typeof f, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label><span className="label">{label}</span><input className="field" value={f[k]} onChange={set(k)} {...extra} /></label>
  );

  return (
    <main className="wrap py-10">
      <PageHead title="Register a patient" lead="Every field here is read by a rule or printed on the report. Leave unknown things unknown." />
      <form onSubmit={submit} className="mt-8 grid gap-8 lg:grid-cols-[1fr_360px]">
        <div className="panel grid gap-5 p-6 sm:grid-cols-2">
          {input("name", "Full name", { required: true })}
          {input("dob", "Date of birth", { type: "date", required: true, max: new Date().toISOString().split("T")[0] })}
          <label><span className="label">Sex</span><select className="field" value={f.sex} onChange={set("sex")}><option>Female</option><option>Male</option></select></label>
          {input("diagnosisDate", "Date of diagnosis", { type: "date" })}
          <label><span className="label">Menopausal status</span>
            <select className="field" value={f.menopausalStatus} onChange={set("menopausalStatus")}>
              <option value="unknown">Not documented</option><option value="premenopausal">Premenopausal</option><option value="perimenopausal">Perimenopausal</option><option value="postmenopausal">Postmenopausal</option>
            </select></label>
          <label><span className="label">Pregnancy</span>
            <select className="field" value={f.pregnancyStatus} onChange={set("pregnancyStatus")}>
              <option value="untested">Not tested</option><option value="negative">Test negative</option><option value="positive">Pregnant</option><option value="not_applicable">Not applicable</option>
            </select></label>
          {input("comorbidities", "Other conditions (comma separated)", { placeholder: "Hypertension, past DVT" })}
          {input("currentMedications", "Current medicines", { placeholder: "Amlodipine, fluoxetine" })}
          {input("knownAllergies", "Allergies", { placeholder: "Penicillin" })}
          <label className="sm:col-span-2"><span className="label">History</span><textarea rows={3} className="field" value={f.medicalHistory} onChange={set("medicalHistory")} /></label>
          <div className="sm:col-span-2"><button className="btn-solid">Register and add a report</button></div>
        </div>
        <aside className="self-start lg:sticky lg:top-24" aria-live="polite">
          <h2 className="h-sec">Safety rules your answers switch on</h2>
          {!active.length && <p className="missing mt-3 rounded-xl p-4 text-sm">None yet. Laboratory rules are checked once results are entered.</p>}
          <ul className="mt-3 space-y-3">
            {active.map((a) => (
              <li key={a.i} className="rise rounded-xl border border-hold/40 bg-hold-soft p-4 text-sm text-hold">
                <p className="font-bold">{a.why}: {rules.safety[a.i].drug}</p>
                <p className="mt-1">{rules.safety[a.i].then}</p>
                <p className="mt-2 font-mono text-[11px]">{rules.safety[a.i].id}</p>
              </li>
            ))}
          </ul>
        </aside>
      </form>
    </main>
  );
}
