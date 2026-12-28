# Copyright (c) 2026 Shravanya Andhale, Nikhil Kadam, Sanket Patil, Khushi Shukla,
# Asma Parveen I Siddavatam and Pradnya Karekar
"""
Treatment Reasoning & Safety Synthesis Engine.

Harmonizes biological eligibility, upstream guideline rule results, and patient-specific
contraindication/safety findings to formulate explainable treatment options.
"""

import re
from typing import Dict, Any, List

from src.treatment.treatment_options import TreatmentOptionCatalog
from src.treatment.treatment_eligibility import TreatmentEligibilityEvaluator
from src.treatment.treatment_evidence import TreatmentEvidenceRegister


class TreatmentReasoningEngine:
    """Synthesizes clinical eligibility, guideline evidence, and safety findings."""

    # Words in a safety rule's drug label that do not name a drug or drug family.
    _GENERIC_WORDS = {"anti", "therapy", "inhibitor", "inhibitors", "immune", "checkpoint", "chemotherapy", "platinum"}

    @classmethod
    def _finding_applies(cls, med_key: str, regimen: str, category: str) -> bool:
        """Whether a safety finding's drug label covers this treatment option."""
        if "cytotoxic" in med_key:  # pregnancy rule: every non-surgical treatment
            return category != "surgical_intervention"
        names = set(re.findall(r"[a-z]+", med_key)) - cls._GENERIC_WORDS
        return any(len(n) > 3 and re.search(rf"\b{n}\b", regimen.lower()) for n in names)

    @classmethod
    def formulate_treatment_options(
        cls,
        patient_profile: Dict[str, Any],
        guideline_checks: Dict[str, Any],
        safety_assessment: Dict[str, Any]
    ) -> List[Dict[str, Any]]:
        """Generates evidence-based treatment options with safety constraints."""
        templates = TreatmentOptionCatalog.get_all_templates()
        safety_findings = safety_assessment.get("safety_findings", [])
        safety_by_med: Dict[str, List[Dict[str, Any]]] = {}

        for sf in safety_findings:
            med_class = sf.get("medication_or_class", "").lower()
            safety_by_med.setdefault(med_class, []).append(sf)

        options: List[Dict[str, Any]] = []

        for tmpl in templates:
            t_id = tmpl["template_id"]
            regimen = tmpl["regimen_or_modality"]
            category = tmpl["treatment_category"]
            intent = tmpl["clinical_intent"]
            evidence = TreatmentEvidenceRegister.get_evidence(tmpl["evidence_key"])

            # 1. Assess baseline eligibility
            (
                status,
                supporting_obs,
                supporting_guidelines,
                missing_info,
                action_prompts
            ) = TreatmentEligibilityEvaluator.evaluate_option_eligibility(
                template=tmpl,
                patient_profile=patient_profile,
                guideline_checks=guideline_checks,
            )

            # 2. Check for matching safety constraints
            active_safety_findings: List[str] = []
            has_absolute_contraindication = False

            for med_key, findings_list in safety_by_med.items():
                if cls._finding_applies(med_key, regimen, category):
                    for f in findings_list:
                        f_id = f.get("finding_id", "FIND")
                        f_cat = f.get("safety_category", "")
                        f_exp = f.get("explanation", "")
                        active_safety_findings.append(f"{f_id}: [{f_cat.upper()}] {f_exp}")

                        if f_cat in {"absolute_contraindication", "black_box_warning"}:
                            has_absolute_contraindication = True
                            action_prompts.append(f"CONTRAINDICATION: {f.get('clinician_recommendation')}")

            # 3. Apply Safety Overrides
            if has_absolute_contraindication and status != "not_supported_by_available_information":
                basis = (
                    "Information needed to establish the indication is also missing, and"
                    if status == "insufficient_information"
                    else "Option is biologically indicated by tumor characteristics, but"
                )
                status = "contraindication_flagged"
                rationale = (
                    f"{basis} CONTRAINDICATION FLAGGED "
                    f"due to documented safety risks. Requires multidisciplinary tumor board review."
                )
            elif status == "supported_for_consideration":
                rationale = (
                    f"Supported for consideration based on patient biomarker profile and guideline consensus. "
                    f"Modality intent: {intent.replace('_', ' ')}."
                )
            elif status == "requires_clinician_review":
                rationale = (
                    f"Requires clinician review. Borderline, equivocal, or conflicting parameters require "
                    f"expert tumor board consensus prior to definitive selection."
                )
            elif status == "insufficient_information":
                rationale = (
                    f"Insufficient clinical data to determine eligibility. "
                    f"Missing critical parameters: {', '.join(missing_info)}."
                )
            else:
                rationale = "Not supported by currently available clinical stage or biomarker findings."

            option_payload = {
                "treatment_option_id": t_id,
                "treatment_category": category,
                "regimen_or_modality": regimen,
                "clinical_intent": intent,
                "eligibility_status": status,
                "supporting_observations": supporting_obs,
                "supporting_guideline_rules": supporting_guidelines,
                "safety_findings": active_safety_findings,
                "missing_information": missing_info,
                "rationale": rationale,
                "clinician_action_prompts": action_prompts,
                "evidence_source": evidence,
                "manual_review_required": True,
            }

            options.append(option_payload)

        return options
