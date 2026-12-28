"use client";

import { useState } from "react";
import Link from "next/link";
import { PatientStore } from "../../../services/patientStore";
import { CdssApi } from "../../../services/api";
import { readSession } from "../../../lib/session";
import { OPTION_GROUPS, Option, SAFETY_INPUTS, SAFETY_WORDS, evaluateCase, optionState, safetyValues, usePatients, words } from "../../../lib/clinical";
import CaseHeader from "../../../components/CaseHeader";
import { Loading, Notice, Tag } from "../../../components/ui";
import rules from "../../../lib/rules.json";

const ACTIONS = { accepted: "Accept", modified: "Modify", rejected: "Reject" } as const;

function Decision({ patientId, option }: { patientId: string; option: Option }) {
  const saved = option.doctorFeedback;
  const [open, setOpen] = useState(false);
  const [action, setAction] = useState<keyof typeof ACTIONS>("accepted");
  const [comment, setComment] = useState("");

  if (!open)
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {saved && <p><Tag tone="haem">{words(saved.action)}</Tag> <span className="text-quiet">{saved.comment || "No comment"} ({saved.oncologistName}, {saved.timestamp})</span></p>}
        <button className="font-semibold text-haem underline" onClick={() => {
          setAction(saved && saved.action !== "under_review" ? saved.action : "accepted");
          setComment(saved?.comment || ""); setOpen(true);
        }}>{saved ? "Change decision" : "Record a decision"}</button>
      </div>
    );
  return (
    <form className="grid gap-3 rounded-xl bg-paper p-4" onSubmit={(e) => {
      e.preventDefault();
      PatientStore.saveDoctorFeedback(patientId, option.id, { action, comment: comment.trim(), oncologistName: readSession()!.user.name });
      CdssApi.logAction(`${action} a treatment option`, patientId).catch(() => {});
      setOpen(false);
    }}>
      <div role="group" aria-label="Decision" className="flex gap-2">
        {(Object.keys(ACTIONS) as Array<keyof typeof ACTIONS>).map((a) => (
          <button type="button" key={a} aria-pressed={a === action} onClick={() => setAction(a)} className={`rounded-full px-4 py-1.5 text-sm font-semibold ${a === action ? "bg-ink text-white" : "bg-sheet text-quiet"}`}>{ACTIONS[a]}</button>
        ))}
      </div>
      <p className="text-xs text-quiet">Recorded under {readSession()?.user.name}.</p>
      <textarea className="field" rows={2} aria-label="Reason" required={action !== "accepted"} placeholder={action === "accepted" ? "Note (optional)" : "Reason"} value={comment} onChange={(e) => setComment(e.target.value)} />
      <div className="flex gap-2"><button className="btn-solid">Save decision</button><button type="button" className="btn-line" onClick={() => setOpen(false)}>Cancel</button></div>
    </form>
  );
}

export default function Decide() {
  const { patient: p } = usePatients();
  const [edits, setEdits] = useState<Record<string, Record<string, string>>>({});
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  if (!p) return <Loading />;

  const values = { ...safetyValues(p), ...edits[p.id] };
  const run = async () => {
    setBusy(true);
    const all = PatientStore.getPatients();
    const me = all.find((x) => x.id === p.id)!;
    me.safetyInputs = values;
    if (!values.lvef_percent) delete me.safetyStatus.lvefPercent;
    if (!values.creatinine_clearance_ml_min) delete me.safetyStatus.crclMlMin;
    if (!values.thromboembolic_history || values.thromboembolic_history === "negative")
      me.comorbidities = me.comorbidities.filter((c) => !/dvt|deep vein|pulmonary embol|thrombo/i.test(c));
    PatientStore.savePatients(all);
    setOffline(!(await evaluateCase(p.id)));
    setEdits({});
    setBusy(false);
  };

  const status = p.safetyStatus.overallStatus;
  const live = !!p.engineEvaluatedAt;
  const checks = p.decisionRecord?.guideline_check.checks as any[] | undefined;

  return (
    <>
      <CaseHeader patient={p} />
      <main className="wrap py-10">
        <h1 className="h-page">Guidelines, safety, options</h1>
        <p className="mt-2 max-w-2xl text-quiet">Safety is checked before anything is offered, and a safety rule always overrides a guideline match.</p>

        <div className="mt-6 space-y-3">
          {!live && p.treatmentOptions.length > 0 && <Notice tone="haem">What you see is illustrative data bundled with the demo, not engine output. Run the rules to replace it with a live evaluation.</Notice>}
          {(offline || p.optionsStale) && <Notice tone="stop">The engine could not be reached, so these results are older than the latest values. Start the API and run again.</Notice>}
        </div>

        <section className="mt-8 grid gap-6 lg:grid-cols-[380px_1fr]">
          <form className="panel self-start p-5" onSubmit={(e) => { e.preventDefault(); run(); }}>
            <h2 className="h-sec">Safety inputs</h2>
            <p className="mt-1 text-xs text-quiet">Leave a box empty if the test was not done. Empty is never treated as normal.</p>
            <div className="mt-4 space-y-3">
              {SAFETY_INPUTS.map((i) => {
                const v = values[i.concept] ?? "";
                const set = (x: string) => setEdits({ ...edits, [p.id]: { ...edits[p.id], [i.concept]: x } });
                return (
                  <label key={i.concept} className="grid grid-cols-[1fr_110px] items-center gap-3">
                    <span><span className="block text-sm font-semibold">{i.label}{i.unit ? ` (${i.unit})` : ""}</span><span className="block text-[11px] text-quiet">{i.rule}</span></span>
                    {i.options
                      ? <select className={`field py-1.5 ${v ? "" : "border-dashed"}`} value={v} onChange={(e) => set(e.target.value)}><option value="">not known</option>{i.options.map((o) => <option key={o}>{o}</option>)}</select>
                      : <input type="number" min={0} step="any" className={`field py-1.5 ${v ? "" : "border-dashed"}`} placeholder="not done" value={v} onChange={(e) => set(e.target.value)} />}
                  </label>
                );
              })}
            </div>
            <button disabled={busy} className="btn-solid mt-5 w-full">{busy ? "Running rules…" : "Run guidelines and safety rules"}</button>
          </form>

          <div className="space-y-6">
            <div className={`rounded-2xl border p-5 ${status === "absolute_contraindication" ? "border-stop/40 bg-stop-soft" : status === "safe" ? "border-line bg-sheet" : "border-hold/40 bg-hold-soft"}`}>
              <p className="text-sm text-quiet">Safety result</p>
              <p className="text-2xl font-extrabold tracking-tight wide">{SAFETY_WORDS[status]}</p>
              <ul className="mt-3 space-y-3">
                {p.safetyStatus.warnings.map((w, i) => (
                  <li key={i} className="border-t border-ink/10 pt-3 text-sm">
                    <p className={`font-bold ${w.severity === "critical" ? "text-stop" : "text-hold"}`}>{w.title}</p>
                    <p className="mt-1">{w.description}</p>
                    <p className="mt-1 text-quiet">Do next: {w.clinicalAction}</p>
                    <p className="mt-1 font-mono text-[11px] text-quiet">{w.ruleId}</p>
                  </li>
                ))}
              </ul>
              {!!p.missingSafety?.length && <p className="missing mt-4 rounded-xl p-3 text-sm">Not on record: {p.missingSafety.join("; ")}.</p>}
            </div>

            <div className="panel p-5">
              <h2 className="h-sec">Guideline rules</h2>
              <ul className="mt-2 divide-y divide-line">
                {(checks ? rules.guidelines : p.guidelinesTriggered.map((g) => ({ id: g.ruleId, name: g.ruleName, action: g.suggestedPathway }))).map((r) => {
                  const c = checks?.find((x) => x.rule_id === r.id);
                  const result = c?.result || p.guidelinesTriggered.find((g) => g.ruleId === r.id)?.status;
                  return (
                    <li key={r.id} className="py-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="max-w-xl text-sm font-semibold">{r.name}</p>
                        <Tag tone={result === "applicable" ? "haem" : result === "not_applicable" ? "plain" : result === "insufficient_information" ? "missing" : "hold"}>{words(result === "requires_review" ? "needs review" : result || "not run")}</Tag>
                      </div>
                      {result !== "not_applicable" && <p className="mt-1 text-sm text-quiet">{c?.explanation || r.action}</p>}
                      <p className="mt-1 font-mono text-[11px] text-quiet">{r.id}</p>
                    </li>
                  );
                })}
                {!checks && !p.guidelinesTriggered.length && <li className="py-3 text-sm text-quiet">No rule has been evaluated for this case.</li>}
              </ul>
            </div>
          </div>
        </section>

        <section className="mt-14">
          <h2 className="text-2xl font-bold tracking-tight wide">Treatment options</h2>
          <p className="mt-1 text-sm text-quiet">Grouped by what the rules could establish. They are not ranked.</p>
          {!p.treatmentOptions.length && <p className="missing mt-6 rounded-2xl p-8 text-sm">No options yet. Verify the record, then run the rules.</p>}
          {OPTION_GROUPS.map((g) => {
            const list = p.treatmentOptions.filter((o) => optionState(o) === g.state);
            if (!list.length) return null;
            const quietGroup = g.state === "not_supported";
            return (
              <div key={g.state} className="mt-8 grid gap-4 border-t-2 border-ink pt-4 lg:grid-cols-[240px_1fr]">
                <div>
                  <h3 className={`font-bold ${g.state === "contraindicated" ? "text-stop" : ""}`}>{g.title} ({list.length})</h3>
                  <p className="mt-1 text-sm text-quiet">{g.note}</p>
                </div>
                <ul className="divide-y divide-line">
                  {list.map((o) => (
                    <li key={o.id} className="space-y-2 py-4 first:pt-0">
                      <p className={`text-lg font-bold leading-snug ${g.state === "contraindicated" ? "text-stop line-through decoration-2" : quietGroup ? "text-quiet" : ""}`}>{o.title}</p>
                      <p className="text-xs text-quiet">{o.modality}, {o.intent.toLowerCase()}</p>
                      {!quietGroup && (
                        <>
                          <p className="text-sm leading-relaxed">{o.contraindicationNote && g.state === "contraindicated" ? o.contraindicationNote : o.rationale}</p>
                          {!!o.whyChosen?.length && <ul className="list-disc pl-5 text-sm text-quiet">{o.whyChosen.map((w, i) => <li key={i}>{w}</li>)}</ul>}
                          <p className="text-xs text-quiet">Source: {o.supportingGuideline}</p>
                          <Decision key={p.id + o.id} patientId={p.id} option={o} />
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </section>
        <div className="mt-10"><Link href="/reports" className="btn-solid px-6 py-3">Open the report</Link></div>
      </main>
    </>
  );
}
