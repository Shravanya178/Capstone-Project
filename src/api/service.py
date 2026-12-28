"""
Backend Service Layer for Breast Cancer CDSS API.

Coordinates execution across ingestion, NLP extraction, canonical profile generation,
guideline checking, safety/contraindication evaluation, and treatment planning.
"""

from typing import Dict, Any, List, Optional
import os
import json
import re
import uuid
import tempfile
from datetime import datetime, timezone

from src.integration.pipeline import CDSSPipeline
from src.dicom_sr.parser import DICOMSRParser
from src.patient_profile.generator import PatientProfileGenerator
from src.nlp.rule_extractor import ClinicalRuleExtractor
from src.nlp.bio_clinicalbert_extractor import BioClinicalBERTExtractor
from src.biomarkers.staging_assessor import AJCCStagingAssessor


WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SAMPLE_DIR = os.path.join(WORKSPACE_DIR, "data", "sample")


class CDSSService:
    """Core service orchestrating backend workflows for API consumers."""

    def __init__(self):
        self.pipeline = CDSSPipeline(workspace_dir=WORKSPACE_DIR, validate_schemas=True)
        self.bert_extractor = BioClinicalBERTExtractor(load_weights=False)  # Fast init for API, can use rules + checkpoint on demand
        self.profile_generator = PatientProfileGenerator(validate_schema=True)
        self.staging = AJCCStagingAssessor

    def get_capabilities(self) -> Dict[str, Any]:
        """Returns documented system capabilities and supported modalities."""
        return {
            "system_name": "Breast Cancer Clinical Decision Support System (CDSS)",
            "version": "1.0.0",
            "operating_mode": "clinician_in_the_loop_decision_support",
            "research_prototype": True,
            "disclaimer": "This system is a research decision-support prototype. It is NOT an autonomous diagnostic or prescribing system. All recommendations require multidisciplinary tumor board confirmation.",
            "supported_inputs": {
                "file_formats": [".xlsx", ".csv", ".dcm (DICOM SR)", ".txt"],
                "clinical_narratives": ["Pathology synoptic reports", "Breast MRI impression notes", "Diagnostic biopsy summaries"],
                "structured_dicom": ["SOP Class 1.2.840.10008.5.1.4.1.1.88.33 (Comprehensive SR)"],
            },
            "supported_datasets": [
                "TCGA-BRCA (The Cancer Genome Atlas Breast Invasive Carcinoma)",
                "TCIA_BREAST_DIAGNOSIS (The Cancer Imaging Archive)",
                "I-SPY-1 (ACRIN 6657 Trial)",
                "BREASTPATHQ (Quantitative Assessment of Residual Cancer Cellularity)",
            ],
            "guideline_rules": [
                {
                    "rule_id": "ESMO-BC-2024-HER2-ADJ-001",
                    "name": "Adjuvant Trastuzumab in HER2-Positive Early Breast Cancer",
                    "source": "ESMO Early Breast Cancer Clinical Practice Guidelines 2024",
                    "level_of_evidence": "Level I, Grade A",
                },
                {
                    "rule_id": "ESMO-BC-2024-HER2-NEOADJ-002",
                    "name": "Neoadjuvant Dual Anti-HER2 Blockade (Pertuzumab + Trastuzumab)",
                    "source": "ESMO Early Breast Cancer Clinical Practice Guidelines 2024",
                    "level_of_evidence": "Level I, Grade A",
                },
                {
                    "rule_id": "ESMO-BC-2024-HR-ENDO-003",
                    "name": "Adjuvant Endocrine Therapy in HR-Positive Early Breast Cancer",
                    "source": "ESMO Early Breast Cancer Clinical Practice Guidelines 2024",
                    "level_of_evidence": "Level I, Grade A",
                },
                {
                    "rule_id": "ESMO-BC-2024-TNBC-NEOADJ-004",
                    "name": "Neoadjuvant Chemotherapy in Early Triple-Negative Breast Cancer",
                    "source": "ESMO Early Breast Cancer Clinical Practice Guidelines 2024",
                    "level_of_evidence": "Level I, Grade A",
                },
                {
                    "rule_id": "ASCO-CAP-2018-HER2-REFLEX-005",
                    "name": "HER2 2+ Equivocal Reflex In Situ Hybridization (ISH)",
                    "source": "ASCO/CAP HER2 Testing Guidelines 2018",
                    "level_of_evidence": "Consensus Standard",
                },
            ],
            "safety_rules_count": 11,
            "treatment_modalities_count": 8,
            "nlp_classifier": "emilyalsentzer/Bio_ClinicalBERT (Fine-Tuned on Breast Oncology)",
        }

    def list_sample_cases(self) -> List[Dict[str, Any]]:
        """Lists pre-configured sample clinical scenarios available for instant evaluation."""
        scenarios = [
            {
                "case_id": "scenario_a",
                "filename": "scenario_a_complete_profile.json",
                "title": "Scenario A: Luminal A Invasive Ductal Carcinoma",
                "description": "Postmenopausal patient, ER+ 85%, PR+ 70%, HER2 negative, primary tumor 22mm (cT2 cN0). Clean baseline staging.",
                "key_features": ["ER positive", "PR positive", "HER2 negative", "Postmenopausal", "cT2 cN0"],
            },
            {
                "case_id": "scenario_b",
                "filename": "scenario_b_her2_equivocal.json",
                "title": "Scenario B: HER2 IHC 2+ Equivocal Reflex Case",
                "description": "Diagnostic biopsy showing HER2 IHC 2+ equivocal with reflex FISH pending. Tests anti-HER2 pause guardrail.",
                "key_features": ["HER2 IHC 2+ Equivocal", "Reflex ISH Required", "Anti-HER2 Paused"],
            },
            {
                "case_id": "scenario_c",
                "filename": "scenario_c_missing_information.json",
                "title": "Scenario C: Incomplete Research Profile (Missing Labs)",
                "description": "Retrospective trial subject lacking baseline echocardiography and renal panel. Tests missingness safeguard.",
                "key_features": ["Missing LVEF", "Missing CrCl", "Insufficient Information Status"],
            },
            {
                "case_id": "scenario_d",
                "filename": "scenario_d_er_low_notification.json",
                "title": "Scenario D: ER-Low (1-9%) Notification",
                "description": "Invasive carcinoma with low ER expression (5%) triggering ASCO/CAP 2020 ER-low clinical alert.",
                "key_features": ["ER-Low 5%", "Endocrine Heterogeneity Alert"],
            },
            {
                "case_id": "scenario_e",
                "filename": "scenario_e_temporal_segregation.json",
                "title": "Scenario E: Pre-NAT Biopsy vs Post-Resection Pathology",
                "description": "I-SPY-1 trial subject with longitudinal timeline tracking pre-treatment MRI and surgical resection cellularity.",
                "key_features": ["Pre-treatment Biopsy", "Post-resection Residual Bed", "Longitudinal Timeline"],
            },
        ]
        return scenarios

    def get_sample_assessment(self, case_id: str) -> Dict[str, Any]:
        """Loads and processes a sample clinical scenario through the full pipeline."""
        cases_map = {c["case_id"]: c["filename"] for c in self.list_sample_cases()}
        filename = cases_map.get(case_id.lower())
        if not filename:
            raise KeyError(f"Sample case '{case_id}' not found. Available: {list(cases_map.keys())}")

        file_path = os.path.join(SAMPLE_DIR, filename)
        if not os.path.exists(file_path):
            raise FileNotFoundError(f"Fixture file missing: {file_path}")

        with open(file_path, "r", encoding="utf-8") as f:
            profile = json.load(f)

        if "profile" in profile and isinstance(profile["profile"], dict):
            profile = profile["profile"]

        return self.pipeline.process_patient_profile(profile)

    # What the fine-tuned head was trained to say for each value the rules can read.
    _TRANSFORMER_LABELS = {
        "er_status": {"positive": "ER_POSITIVE", "negative": "ER_NEGATIVE", "er_low": "ER_LOW"},
        "her2_status": {"positive": "HER2_POSITIVE", "negative": "HER2_NEGATIVE", "equivocal": "HER2_EQUIVOCAL"},
        "histologic_grade": {"grade_1": "GRADE_1", "grade_2": "GRADE_2", "grade_3": "GRADE_3"},
        "histologic_diagnosis": {"invasive_ductal_carcinoma": "HISTOLOGY_IDC", "invasive_lobular_carcinoma": "HISTOLOGY_ILC"},
    }

    def classify_with_transformer(self, text: str) -> List[Dict[str, Any]]:
        """Auxiliary second opinion on rule findings. It never feeds the assessment."""
        if not self.bert_extractor.is_finetuned:
            folder = BioClinicalBERTExtractor.FINETUNED_DIR
            if not any(os.path.isfile(os.path.join(folder, n)) for n in ("model.safetensors", "pytorch_model.bin")):
                raise RuntimeError("The fine-tuned weights are not on this machine. Run src.nlp.train_bio_clinicalbert first.")
            self.bert_extractor = BioClinicalBERTExtractor(load_weights=True)
            if not self.bert_extractor.is_finetuned:
                raise RuntimeError("The fine-tuned weights could not be loaded.")

        findings = []
        for o in self.bert_extractor.extract_from_text(text, report_id="CLASSIFY"):
            expected = self._TRANSFORMER_LABELS.get(o["concept"], {}).get(o["normalized_value"])
            if not expected:  # the classifier has no label for this kind of finding
                continue
            label = o["extra_metadata"]["bio_clinicalbert_class"]
            findings.append({
                "concept": o["concept"], "raw_value": o["raw_value"], "value": o["normalized_value"],
                "label": label, "confidence": o["extraction"]["confidence"], "agrees": label == expected,
            })
        return findings

    def process_clinical_text(self, text: str, patient_id: Optional[str] = None) -> Dict[str, Any]:
        """
        Parses unformatted clinical narrative, extracts entities via rule engine & BERT,
        builds canonical patient profile, and executes full pipeline.
        """
        if not text or not text.strip():
            raise ValueError("Clinical text input cannot be empty.")

        pid = patient_id or f"NARRATIVE_{uuid.uuid4().hex[:8].upper()}"

        # 1. Deterministic Rule Extraction
        observations = ClinicalRuleExtractor.extract_from_text(
            text=text, report_id=pid, source_dataset="CLINICAL_NARRATIVE_TEXT"
        )

        # Infer key parameters from extracted findings (first mention of each concept wins)
        first: Dict[str, Dict[str, Any]] = {}
        for o in observations:
            first.setdefault(o["concept"], o)

        def value_of(concept: str) -> Any:
            return first[concept]["normalized_value"] if concept in first else None

        def receptor(concept: str) -> Optional[str]:
            if concept not in first:
                return None
            value = str(first[concept]["normalized_value"]).replace("er_low", "low positive")
            pct = re.search(r"(?<![<\d.])(\d{1,3})\s*%", str(first[concept]["raw_value"]))
            return f"{value} {pct.group(1)}%" if pct else value

        her2_raw = None
        if "her2_status" in first:
            score = re.search(r"[123]\+", str(first["her2_status"]["raw_value"]))
            her2_raw = score.group(0) if score else str(value_of("her2_status"))

        size_mm = value_of("tumor_largest_diameter_mm")
        lat_val = value_of("disease_laterality")
        hist_val = value_of("histologic_diagnosis")
        nodes = value_of("lymph_node_involvement")
        c_t = value_of("clinical_t_stage") or self.staging.evaluate_cT(size_mm)["c_t"]
        c_n = value_of("clinical_n_stage") or ("cN0" if nodes == "negative" else None)

        profile = self.profile_generator.build_profile(
            patient_id=pid,
            source_dataset="CLINICAL_NARRATIVE_TEXT",
            source_patient_id=pid,
            observations=observations,
            laterality=str(lat_val) if lat_val else None,
            histologic_type=str(hist_val) if hist_val else None,
            histologic_grade=value_of("histologic_grade"),
            tumor_size_mm=float(size_mm) if size_mm is not None else None,
            c_t=c_t,
            c_n=c_n,
            c_m=value_of("clinical_m_stage"),
            er_raw=receptor("er_status"),
            pr_raw=receptor("pr_status"),
            her2_raw=her2_raw,
            ki67_raw=value_of("ki67_index"),
        )

        return self.pipeline.process_patient_profile(profile)

    def parse_dicom_sr_file(self, file_bytes: bytes, filename: str) -> Dict[str, Any]:
        """
        Parses a DICOM Structured Report (.dcm), asserts SOP Class UID and Modality SR,
        and returns extracted clinical observations.
        """
        with tempfile.NamedTemporaryFile(suffix=".dcm", delete=False) as tmp:
            tmp.write(file_bytes)
            tmp_path = tmp.name

        try:
            parser = DICOMSRParser(tmp_path)
            parser.load_and_verify()
            tree = parser.parse_tree()
            observations = parser.to_clinical_observations()
            return {
                "filename": filename,
                "sop_class_uid": getattr(parser.dataset, "SOPClassUID", "UNKNOWN"),
                "modality": getattr(parser.dataset, "Modality", "UNKNOWN"),
                "patient_id": getattr(parser.dataset, "PatientID", "UNKNOWN_PATIENT"),
                "observation_count": len(observations),
                "observations": observations,
                "tree_summary": {
                    "root_concept": tree.get("concept_meaning"),
                    "depth": tree.get("depth", 0),
                    "child_count": len(tree.get("children", [])),
                },
            }
        finally:
            if os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass
