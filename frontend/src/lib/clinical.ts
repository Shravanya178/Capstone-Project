"use client";

import { useCallback, useEffect, useState } from "react";
import type { AssessmentBundle, TreatmentOption as EngineOption } from "../types/cdss";
import type { ExtractedFinding, PatientRecord } from "../services/patientStore";
import { PatientStore } from "../services/patientStore";

export type Option = PatientRecord["treatmentOptions"][number];
export type OptionState = Option["status"];

/* ---------- The eight entity categories (Blackbook 4.2.4) plus nodes' cTNM ---------- */

export const FIELDS: Array<{
  key: string;
  label: string;
  category: ExtractedFinding["category"];
  unit?: string;
  hint: string;
}> = [
  { key: "primary_tumor_size_mm", label: "Tumour size", category: "tumour", unit: "mm", hint: "Largest dimension" },
  { key: "er_percentage", label: "Estrogen receptor", category: "biomarkers", hint: "% stained, or positive / negative" },
  { key: "pr_percentage", label: "Progesterone receptor", category: "biomarkers", hint: "% stained, or positive / negative" },
  { key: "her2_ihc_score", label: "HER2", category: "biomarkers", hint: "0, 1+, 2+ or 3+" },
  { key: "ki67_index", label: "Ki-67 index", category: "biomarkers", unit: "%", hint: "% of nuclei" },
  { key: "histologic_grade", label: "Nottingham grade", category: "tumour", hint: "1, 2 or 3" },
  { key: "clinical_n_stage", label: "Lymph node status", category: "lymph_nodes", hint: "cN0 to cN3" },
  { key: "margin_status", label: "Surgical margins", category: "surgical", hint: "Negative, close or positive" },
];

/** Backend concept -> field key used by the record. */
const CONCEPT_KEYS: Record<string, string> = {
  histologic_diagnosis: "histologic_type",
  histologic_type: "histologic_type",
  histologic_grade: "histologic_grade",
  tumor_largest_diameter_mm: "primary_tumor_size_mm",
  er_status: "er_percentage",
  pr_status: "pr_percentage",
  her2_status: "her2_ihc_score",
  ki67_index: "ki67_index",
  clinical_n_stage: "clinical_n_stage",
  lymph_node_involvement: "clinical_n_stage",
  margin_status: "margin_status",
  lvef_percent: "lvef_percent",
};

const LABELS: Record<string, string> = {
  histologic_type: "Histological type",
  clinical_t_stage: "Tumour (T)",
  clinical_m_stage: "Metastasis (M)",
  lvef_percent: "Heart function (LVEF)",
  disease_laterality: "Laterality",
};

/** Older records store ER as `er_status`; treat both spellings as one field. */
export const canonicalKey = (key: string) =>
  key === "er_status" ? "er_percentage" : key === "pr_status" ? "pr_percentage" : key;

export const words = (v: unknown) => {
  const s = String(v ?? "").replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export function findingsFromBundle(bundle: AssessmentBundle, docName: string): ExtractedFinding[] {
  const seen = new Set<string>();
  const out: ExtractedFinding[] = [];
  // An explicit cN wins over a narrative node statement.
  const obs = [...(bundle.patient_profile?.observations || [])].sort(
    (a, b) => Number(a.concept === "lymph_node_involvement") - Number(b.concept === "lymph_node_involvement")
  );
  obs.forEach((o, i) => {
    const key = CONCEPT_KEYS[o.concept] || o.concept;
    if (seen.has(key)) return;
    seen.add(key);
    const field = FIELDS.find((f) => f.key === key);
    const m = /char_(\d+)_(\d+)/.exec(o.provenance?.source_field_path || "");
    const raw = String(o.raw_value ?? "");
    let value: string | number = o.normalized_value == null ? raw : words(o.normalized_value);
    if (typeof o.normalized_value === "number") value = o.normalized_value;
    // "pT2" must keep its lower-case prefix.
    if (/^clinical_[tnm]_stage$/.test(o.concept)) value = String(o.normalized_value);
    // Keep the IHC score beside the word, when the two agree.
    if (key === "her2_ihc_score") {
      const score = /([0-3])\s*\+/.exec(raw)?.[1];
      const agrees = score && ({ "0": "negative", "1": "negative", "2": "equivocal", "3": "positive" } as Record<string, string>)[score] === o.normalized_value;
      if (agrees) value = `${score}+ (${words(o.normalized_value)})`;
    }
    if (key === "er_percentage" || key === "pr_percentage") {
      const pct = /(?<![<\d.])(\d{1,3})\s*%/.exec(raw);
      if (pct && o.normalized_value !== "negative") value = Number(pct[1]);
    }
    if (key === "her2_ihc_score") value = /[123]\+/.exec(raw)?.[0] || value;
    if (o.concept === "lymph_node_involvement") value = o.normalized_value === "negative" ? "cN0" : "cN1";
    if (/^clinical_[tnm]_stage$/.test(key)) value = raw.replace(/^c?/i, "c").replace(/^c([tnm])/, (_, x) => `c${x.toUpperCase()}`);
    if (key === "histologic_grade") value = `Grade ${String(o.normalized_value).slice(-1)}`;
    out.push({
      id: `FND-${i + 1}`,
      category: field?.category || "tumour",
      label: field?.label || LABELS[key] || words(o.concept),
      fieldKey: key,
      extractedValue: value,
      verifiedValue: value,
      unit: field?.unit,
      originalText: raw,
      sourceDocName: docName,
      confidence: o.extraction?.confidence ?? 0,
      status: o.status === "equivocal" ? "uncertain" : "confirmed",
      negation: o.normalized_value === "negative",
      uncertainty: o.status === "equivocal",
      span: m ? [Number(m[1]), Number(m[2])] : undefined,
    });
  });
  return out;
}

/** Adds an explicit "missing" row for every expected field with no finding. */
export function withMissing(findings: ExtractedFinding[]): ExtractedFinding[] {
  const have = new Set(findings.map((f) => canonicalKey(f.fieldKey)));
  return [
    ...findings,
    ...FIELDS.filter((f) => !have.has(f.key)).map((f) => ({
      id: `MISSING-${f.key}`,
      category: f.category,
      label: f.label,
      fieldKey: f.key,
      extractedValue: "",
      verifiedValue: "",
      unit: f.unit,
      originalText: "",
      sourceDocName: "",
      confidence: 0,
      status: "missing" as const,
      negation: false,
      uncertainty: false,
    })),
  ];
}

/** Where a finding sits in the report. Offsets are checked against the text before use. */
export function locate(text: string, f: ExtractedFinding): [number, number] | null {
  if (!f.originalText) return null;
  const needle = f.originalText.toLowerCase();
  if (f.span && text.slice(...f.span).toLowerCase() === needle) return f.span;
  const i = text.toLowerCase().indexOf(needle);
  return i < 0 ? null : [i, i + needle.length];
}

/* ---------- Interpretation rules (Blackbook 4.2.6 and 4.2.7) ---------- */

export function tFromSize(mm: number): string {
  if (mm <= 1) return "cT1mi";
  if (mm <= 5) return "cT1a";
  if (mm <= 10) return "cT1b";
  if (mm <= 20) return "cT1c";
  if (mm <= 50) return "cT2";
  return "cT3";
}

/** AJCC 8th edition anatomical stage group. Unknown when T, N or M is unknown. */
export function stageGroup(t: string, n: string, m: string): string {
  const T = /T(is|\d)/i.exec(t)?.[1];
  const N = /N(\d)/i.exec(n)?.[1];
  const M = /M(\d)/i.exec(m)?.[1];
  if (M === "1") return "Stage IV";
  if (!T || !N || M !== "0") return "Unknown";
  if (N === "3") return "Stage IIIC";
  if (T === "4") return "Stage IIIB";
  if (N === "2" || (T === "3" && N === "1")) return "Stage IIIA";
  if (/is/i.test(T)) return N === "0" ? "Stage 0" : "Unknown";
  if (T === "3" || (T === "2" && N === "1")) return "Stage IIB";
  if (/N1mi/i.test(n)) return "Stage IB";
  if (T === "2" || N === "1") return "Stage IIA";
  return T === "1" ? "Stage IA" : "Unknown";
}

/** Reads "85", "85%", "Positive", "Negative (< 1%)", "ER low 5%". */
export function parseReceptor(v: unknown): { pct?: number; status: "positive" | "negative" | "low" | "unknown" } {
  const s = String(v).toLowerCase();
  if (/neg|<\s*1\b/.test(s)) return { status: "negative" };
  const n = /(\d+(?:\.\d+)?)/.exec(s);
  if (n) {
    const pct = Math.min(100, Number(n[1]));
    return { pct, status: pct < 1 ? "negative" : pct <= 10 ? "low" : "positive" };
  }
  if (/low/.test(s)) return { status: "low" };
  if (/pos/.test(s)) return { status: "positive" };
  return { status: "unknown" };
}

export function subtypeOf(b: PatientRecord["biomarkers"]): string {
  if (b.her2Status === "equivocal") return "Unresolved: HER2 awaits reflex ISH";
  if (b.erStatus === "unknown" || b.her2Status === "unknown") return "Unknown";
  const hr = b.erStatus !== "negative" || b.prStatus === "positive";
  if (!hr && b.prStatus === "unknown") return "Unknown";
  if (b.her2Status === "positive") return hr ? "Luminal B (HER2-positive)" : "HER2-enriched";
  if (!hr) return "Triple-negative";
  if (b.ki67Percent !== undefined) return b.ki67Percent < 20 ? "Luminal A" : "Luminal B (HER2-negative)";
  const g = /[1-3]/.exec(b.histologicGrade)?.[0];
  if (g) return g === "1" ? "Luminal A" : "Luminal B (HER2-negative)";
  return "Luminal, unspecified";
}

/** Writes verified values onto the record, then recomputes subtype and stage. */
export function applyFindings(p: PatientRecord, findings: ExtractedFinding[]) {
  const b = p.biomarkers;
  const s = p.clinicalStaging;
  findings.forEach((f) => {
    const v = String(f.verifiedValue).trim();
    if (f.status === "rejected" || f.status === "missing" || !v) return;
    const num = Number(/(\d+(?:\.\d+)?)/.exec(v)?.[1]);
    switch (canonicalKey(f.fieldKey)) {
      case "primary_tumor_size_mm":
        if (num > 0) {
          s.tumorSizeMm = num;
          if (!/T4/i.test(s.tCategory)) s.tCategory = tFromSize(num);
        }
        break;
      case "er_percentage": {
        const r = parseReceptor(v);
        b.erStatus = r.status === "low" ? "er_low_positive" : r.status;
        b.erPercent = r.pct;
        break;
      }
      case "pr_percentage": {
        const r = parseReceptor(v);
        b.prStatus = r.status === "low" ? "positive" : r.status;
        b.prPercent = r.pct;
        break;
      }
      case "her2_ihc_score": {
        const score = /([123])\s*\+/.exec(v)?.[1] ?? (/^\s*0\b/.test(v) ? "0" : undefined);
        if (score !== undefined) {
          b.her2Ihc = (score === "0" ? "0" : `${score}+`) as typeof b.her2Ihc;
          b.her2Status = score === "3" ? "positive" : score === "2" ? "equivocal" : "negative";
        } else if (/equiv/i.test(v)) b.her2Status = "equivocal";
        else if (/pos/i.test(v)) b.her2Status = "positive";
        else if (/neg/i.test(v)) b.her2Status = "negative";
        break;
      }
      case "ki67_index":
        if (!isNaN(num)) b.ki67Percent = num;
        break;
      case "histologic_grade":
        b.histologicGrade = /grade/i.test(v) ? v : `Grade ${v}`;
        break;
      case "histologic_type":
        b.histologicType = v;
        break;
      case "clinical_n_stage": {
        const n = /([cp])?N\s*([0-3])(mi|a|b|c)?/i.exec(v);
        if (n) s.nCategory = `${n[1]?.toLowerCase() || "c"}N${n[2]}${n[3] || ""}`;
        else if (/^neg/i.test(v)) s.nCategory = "cN0";
        break;
      }
      case "clinical_t_stage":
        break; // applied after the loop, so a stated T is not replaced by one worked out from size
      case "lvef_percent":
        if (!isNaN(num)) p.safetyStatus.lvefPercent = num;
        break;
      case "clinical_m_stage": {
        const m = /M\s*([01])/i.exec(v);
        if (m) s.mCategory = `cM${m[1]}`;
        break;
      }
    }
  });
  const stated = findings.find((f) => f.fieldKey === "clinical_t_stage" && f.status !== "rejected" && f.status !== "missing");
  const t = /([cp])?T(is|\d[a-d]?|1mi)/i.exec(String(stated?.verifiedValue ?? ""));
  if (t) s.tCategory = `${t[1]?.toLowerCase() || "c"}T${t[2].toLowerCase()}`;
  b.surrogateSubtype = subtypeOf(b);
  s.stageGroup = stageGroup(s.tCategory, s.nCategory, s.mCategory);
  s.isIncomplete = s.stageGroup === "Unknown";
}

/* ---------- Engine round trip ---------- */

/** Values the eleven safety rules read. `concept` matches the backend. */
export const SAFETY_INPUTS: Array<{ concept: string; label: string; unit?: string; options?: string[]; rule: string }> = [
  { concept: "lvef_percent", label: "Heart function (LVEF)", unit: "%", rule: "Below 50% flags anti-HER2 agents and anthracyclines" },
  { concept: "creatinine_clearance_ml_min", label: "Creatinine clearance", unit: "mL/min", rule: "Below 50 flags cisplatin" },
  { concept: "absolute_neutrophil_count", label: "Neutrophil count", unit: "/µL", rule: "Below 1,500 flags taxanes" },
  { concept: "platelets", label: "Platelet count", unit: "/µL", rule: "Below 100,000 flags taxanes" },
  { concept: "peripheral_neuropathy_grade", label: "Neuropathy grade", options: ["0", "1", "2", "3", "4"], rule: "Grade 2 or higher flags taxanes" },
  { concept: "qtc_interval_ms", label: "QTc interval", unit: "ms", rule: "Above 450 flags ribociclib" },
  { concept: "thromboembolic_history", label: "History of DVT or PE", options: ["positive", "negative"], rule: "Flags tamoxifen" },
  { concept: "autoimmune_disease_status", label: "Autoimmune disease", options: ["active", "negative"], rule: "Active disease flags pembrolizumab" },
  { concept: "pregnancy_status", label: "Pregnancy", options: ["positive", "negative"], rule: "Flags systemic therapies" },
];

/** Recorded safety values, including those already on the demo record. */
export function safetyValues(p: PatientRecord): Record<string, string> {
  const base: Record<string, string> = {};
  if (p.safetyStatus.lvefPercent !== undefined) base.lvef_percent = String(p.safetyStatus.lvefPercent);
  if (p.safetyStatus.crclMlMin !== undefined) base.creatinine_clearance_ml_min = String(p.safetyStatus.crclMlMin);
  if (p.comorbidities.some((c) => /dvt|deep vein|pulmonary embol|thrombo/i.test(c))) base.thromboembolic_history = "positive";
  if (p.pregnancyStatus === "positive" || p.pregnancyStatus === "negative") base.pregnancy_status = p.pregnancyStatus;
  return { ...base, ...p.safetyInputs };
}

const SUBTYPE_CODE: Array<[RegExp, string]> = [
  [/luminal a/i, "luminal_a"],
  [/luminal b.*(her2-positive|triple positive|her2\+)/i, "luminal_b_her2_positive"],
  [/luminal b/i, "luminal_b_her2_negative"],
  [/her2-enriched/i, "her2_enriched"],
  [/triple-negative/i, "triple_negative"],
  [/luminal/i, "luminal_unspecified"],
];

/** Builds the canonical profile the API validates. Absent values stay absent. */
export function toProfile(p: PatientRecord) {
  const b = p.biomarkers;
  const s = p.clinicalStaging;
  const grade = /[1-3]/.exec(b.histologicGrade)?.[0];
  const obs: any[] = [];
  const add = (concept: string, value: string | number, unit: string | null = null) =>
    obs.push({
      observation_id: `${p.id}-${concept}`,
      concept,
      normalized_value: value,
      raw_value: value,
      status: "documented",
      unit,
      timepoint: "baseline",
      provenance: { source_dataset: "CLINICIAN_VERIFIED_RECORD", source_file: p.id, source_record_id: p.id, source_field_path: null },
      extraction: { method: "manual_entry", confidence: null },
    });
  const real = (list: string[]) => list.filter((x) => !/^(none|no )/i.test(x));
  const values = safetyValues(p);
  SAFETY_INPUTS.forEach((i) => {
    const v = values[i.concept];
    if (v === undefined || v === "") return;
    add(i.concept, i.options ? v : Number(v), i.unit || null);
  });
  if (real(p.currentMedications).length) add("current_medications", real(p.currentMedications).join(", "));
  if (real(p.knownAllergies).length) add("known_allergies", real(p.knownAllergies).join(", "));
  const known = (v: string) => (/X$/i.test(v) ? null : v);
  return {
    patient_id: p.id,
    source_dataset: "CLINICIAN_VERIFIED_RECORD",
    source_patient_id: p.id,
    profile_generation_timestamp: new Date().toISOString(),
    demographics: { age: p.age, menopausal_status: p.menopausalStatus, race_ethnicity: null, status: "documented" },
    clinical_extent: {
      laterality: "not_reported",
      primary_tumor_size_mm: s.tumorSizeMm ?? null,
      clinical_t_stage: known(s.tCategory),
      clinical_n_stage: known(s.nCategory),
      clinical_m_stage: known(s.mCategory),
      status: s.isIncomplete ? "insufficient_information" : "documented",
    },
    pathology_biomarkers: {
      histologic_type: /pending/i.test(b.histologicType) ? null : b.histologicType,
      histologic_grade: grade ? `grade_${grade}` : null,
      er_status: b.erStatus === "er_low_positive" ? "er_low" : b.erStatus === "unknown" ? "not_reported" : b.erStatus,
      er_percentage: b.erPercent ?? null,
      er_low_flag: b.erStatus === "unknown" ? null : b.erStatus === "er_low_positive",
      pr_status: b.prStatus === "unknown" ? "not_reported" : b.prStatus,
      pr_percentage: b.prPercent ?? null,
      her2_status: b.her2Status === "unknown" ? "not_reported" : b.her2Status,
      her2_ihc_score: b.her2Ihc,
      her2_fish_ratio: b.her2FishRatio ?? null,
      her2_fish_status: null,
      ki67_index: b.ki67Percent ?? null,
      molecular_subtype: SUBTYPE_CODE.find(([re]) => re.test(b.surrogateSubtype))?.[1] || "unknown",
      status: "documented",
    },
    clinical_timepoints: [],
    observations: obs,
    review_flags: [],
  };
}

const OPTION_STATE: Record<EngineOption["eligibility_status"], OptionState> = {
  supported_for_consideration: "supported",
  requires_clinician_review: "review_required",
  contraindication_flagged: "contraindicated",
  insufficient_information: "insufficient",
  not_supported_by_available_information: "not_supported",
};

/** Maps an engine bundle to the parts of the record it owns. */
export function fromBundle(x: AssessmentBundle) {
  const sa = x.safety_assessment;
  const organ = sa.organ_function_assessments as any;
  const num = (v: unknown) => (typeof v === "number" ? v : undefined);
  return {
    decisionRecord: x,
    guidelinesTriggered: x.guideline_check.checks
      .filter((c) => c.result !== "not_applicable")
      .map((c: any) => ({
        ruleId: c.rule_id,
        ruleName: c.rule_name,
        source: c.source?.guideline ? `${c.source.guideline} ${c.source.version || ""}`.trim() : "",
        status: (c.result === "applicable" ? "applicable" : "requires_review") as "applicable" | "requires_review",
        rationale: c.explanation,
        suggestedPathway: c.target_intervention || "",
      })),
    safetyStatus: {
      overallStatus: ({
        contraindication_identified: "absolute_contraindication",
        potential_interaction: "caution",
        precaution_identified: "caution",
        insufficient_information: "insufficient_information",
        no_identified_issue_in_available_data: "safe",
      } as const)[sa.overall_safety_status],
      lvefPercent: num(organ?.cardiac?.lvef_percent),
      crclMlMin: num(organ?.renal?.egfr_or_crcl),
      warnings: sa.safety_findings.map((f: any) => ({
        ruleId: f.finding_id.replace(/^FIND-/, "").replace(/-[0-9A-F]{6,8}$/, ""),
        title: `${f.medication_or_class}: ${f.triggering_condition}`,
        severity: (f.severity === "critical" ? "critical" : "major") as "critical" | "major",
        description: f.explanation,
        clinicalAction: f.clinician_recommendation,
      })),
    },
    missingSafety: sa.missing_safety_information,
    treatmentOptions: x.treatment_plan.treatment_options.map((o: any) => ({
      id: o.treatment_option_id,
      title: o.regimen_or_modality,
      modality: words(o.treatment_category),
      intent: words(o.clinical_intent),
      status: OPTION_STATE[o.eligibility_status as EngineOption["eligibility_status"]],
      supportingGuideline: [o.evidence_source?.guideline_name, o.evidence_source?.section].filter(Boolean).join(", "),
      rationale: o.rationale,
      // Drop the internal "FIND-…: [CATEGORY]" prefix the engine puts on each finding.
      contraindicationNote: o.safety_findings?.length ? o.safety_findings.map((f: string) => f.replace(/^FIND-[^:]*:\s*(\[[A-Z_]+\]\s*)?/, "")).join(" ") : undefined,
      whyChosen: [...(o.supporting_observations || []), ...(o.missing_information || []).map((m: string) => `Missing: ${m}`)],
    })),
    engineEvaluatedAt: new Date().toISOString(),
  };
}

/** Sends the verified record to the engine and stores the answer. False if the API is unreachable. */
export async function evaluateCase(id: string): Promise<boolean> {
  const { CdssApi } = await import("../services/api");
  const p = PatientStore.getPatient(id);
  if (!p) return false;
  try {
    const bundle = await CdssApi.assessProfile(toProfile(p));
    // Keep tumour-board decisions already recorded against the same option.
    const previous = new Map(p.treatmentOptions.map((o) => [o.id, o.doctorFeedback]));
    PatientStore.applyEvaluation(id, bundle);
    previous.forEach((fb, optionId) => fb && PatientStore.saveDoctorFeedback(id, optionId, fb));
    return true;
  } catch {
    PatientStore.applyEvaluation(id, null);
    return false;
  }
}

/* ---------- Display helpers ---------- */

/** "Not indicated" (no target) is a different thing from "blocked by a safety rule". */
export const optionState = (o: Option): OptionState =>
  o.status === "contraindicated" && /not indicated/i.test(o.contraindicationNote || "") ? "not_supported" : o.status;

export const OPTION_GROUPS: Array<{ state: OptionState; title: string; note: string }> = [
  { state: "supported", title: "Listed for consideration", note: "The recorded findings meet the rule and no safety rule has fired." },
  { state: "review_required", title: "Needs clinical review", note: "Something is unresolved. The engine will not decide it." },
  { state: "insufficient", title: "Waiting for information", note: "A required value is not on record." },
  { state: "contraindicated", title: "Blocked by a safety rule", note: "Kept in view with the reason, so nothing is dropped silently." },
  { state: "not_supported", title: "Not indicated by the findings", note: "The tumour lacks the target or criteria for these." },
];

export const SAFETY_WORDS: Record<PatientRecord["safetyStatus"]["overallStatus"], string> = {
  safe: "No issue found in recorded data",
  caution: "Caution",
  relative_contraindication: "Relative contraindication",
  absolute_contraindication: "Contraindication found",
  insufficient_information: "Not enough information",
};

/** The single next thing a case needs. */
export function nextStep(p: PatientRecord): { verb: string; why: string; href: string; group: "verify" | "add" | "decide" | "done" } {
  if (!p.verified) {
    if (p.documents.length === 0) return { verb: "Add a report", why: "No report is on file yet.", href: "/clinical-records", group: "add" };
    return { verb: "Verify findings", why: "Findings need checking against the report.", href: "/clinical-records", group: "verify" };
  }
  if (p.signOff) return { verb: "Open report", why: `Signed by ${p.signOff.name}.`, href: "/reports", group: "done" };
  if (p.treatmentOptions.length === 0) return { verb: "Run the engine", why: "Guideline and safety rules have not run.", href: "/decision-support", group: "decide" };
  const open = p.treatmentOptions.filter((o) => ["supported", "review_required"].includes(optionState(o)) && !o.doctorFeedback).length;
  return open
    ? { verb: "Record decisions", why: `${open} ${open === 1 ? "option has" : "options have"} no decision yet.`, href: "/decision-support", group: "decide" }
    : { verb: "Sign report", why: "Every open option has a decision.", href: "/reports", group: "decide" };
}

export const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};

export function usePatients() {
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [activeId, setActiveId] = useState("");
  const refresh = useCallback(() => {
    setPatients(PatientStore.getPatients());
    setActiveId(PatientStore.getActivePatient().id);
  }, []);
  useEffect(() => {
    refresh();
    window.addEventListener("cdss_active_patient_changed", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("cdss_active_patient_changed", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [refresh]);
  return { patients, patient: patients.find((p) => p.id === activeId) || null, refresh };
}

export interface Institution {
  institution: string;
  clinician: string;
  license: string;
  board: string;
}
const INST_KEY = "cdss_institution";
export const loadInstitution = (): Institution => {
  const empty = { institution: "", clinician: "", license: "", board: "" };
  try {
    return { ...empty, ...JSON.parse(localStorage.getItem(INST_KEY) || "{}") };
  } catch {
    return empty;
  }
};
export const saveInstitution = (v: Institution) => localStorage.setItem(INST_KEY, JSON.stringify(v));
