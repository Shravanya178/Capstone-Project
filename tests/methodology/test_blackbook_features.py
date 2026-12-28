"""Checks features stated in the project report: extraction, staging and safety rules."""

import os

import pytest
from fastapi.testclient import TestClient
from src.api.main import app
from src.integration.table_ingestion import assess_table
from src.treatment.treatment_reasoning import TreatmentReasoningEngine
from src.safety.safety_engine import SafetyEngine

from src.api.service import CDSSService
from src.biomarkers.staging_assessor import AJCCStagingAssessor
from src.nlp.rule_extractor import ClinicalRuleExtractor

REPORT = (
    "Invasive ductal carcinoma, Nottingham grade 2. Tumor size: 2.5 cm.\n"
    "- Estrogen Receptor (ER): Strong nuclear positivity in 85% of tumor cells - POSITIVE\n"
    "- Progesterone Receptor (PR): 40% positive.\n"
    "- HER2 / neu IHC: Score 2+ (equivocal).\n"
    "- Ki-67 index: 25%. Surgical margins are negative. cT2 cN0 cM0."
)


@pytest.fixture(scope="module")
def service():
    return CDSSService()


def values(text):
    out = {}
    for o in ClinicalRuleExtractor.extract_from_text(text, "T"):
        out.setdefault(o["concept"], o["normalized_value"])
    return out


def test_eight_entity_categories_from_a_synoptic_report():
    v = values(REPORT + " No evidence of axillary lymphadenopathy.")
    assert v["tumor_largest_diameter_mm"] == 25.0
    assert (v["er_status"], v["pr_status"], v["her2_status"]) == ("positive", "positive", "equivocal")
    assert v["ki67_index"] == 25.0
    assert v["histologic_grade"] == "grade_2"
    assert v["lymph_node_involvement"] == "negative"
    assert v["margin_status"] == "negative"


def test_offsets_point_at_the_raw_value():
    text = " ".join(REPORT.split())
    for o in ClinicalRuleExtractor.extract_from_text(text, "T"):
        start, end = map(int, o["provenance"]["source_field_path"].split("_")[1:])
        assert text[start:end] == o["raw_value"]


def test_negative_receptor_with_less_than_one_percent():
    assert values("Estrogen Receptor (ER): Negative (< 1% nuclear staining).")["er_status"] == "negative"


def test_her2_enriched_wording_is_not_read_as_her2_negative():
    assert "her2_status" not in values("Subtype considered: HER2-Enriched.")


def test_text_assessment_fills_profile_and_stage(service):
    b = service.process_clinical_text(REPORT, "T")
    bio = b["patient_profile"]["pathology_biomarkers"]
    assert (bio["er_percentage"], bio["pr_percentage"], bio["ki67_index"]) == (85.0, 40.0, 25.0)
    assert bio["her2_ihc_score"] == "2+" and bio["histologic_grade"] == "grade_2"
    assert b["staging"]["stage_group"] == "Stage IIA"


@pytest.mark.parametrize("t,n,m,expected", [
    ("cTis", "cN0", "cM0", "Stage 0"), ("cT1c", "cN0", "cM0", "Stage IA"),
    ("cT1a", "cN1mi", "cM0", "Stage IB"), ("cT2", "cN0", "cM0", "Stage IIA"),
    ("cT3", "cN0", "cM0", "Stage IIB"), ("cT3", "cN1", "cM0", "Stage IIIA"),
    ("cT4b", "cN0", "cM0", "Stage IIIB"), ("cT1c", "cN3a", "cM0", "Stage IIIC"),
    (None, None, "cM1", "Stage IV"), ("cT2", None, "cM0", "Unknown"), ("cT2", "cN0", None, "Unknown"),
])
def test_stage_groups(t, n, m, expected):
    assert AJCCStagingAssessor.evaluate_stage_group(t, n, m)["stage_group"] == expected


@pytest.mark.parametrize("concept,value,rule", [
    ("platelets", 80000, "RULE-SAFE-TAXANE-NEUTRO-006"),
    ("peripheral_neuropathy_grade", 2, "RULE-SAFE-TAXANE-NEURO-007"),
    ("qtc_interval_ms", 480, "RULE-SAFE-CDK46-QTc-008"),
    ("autoimmune_disease_status", "active", "RULE-SAFE-PEMBRO-AUTOIMMUNE-009"),
])
def test_safety_rule_fires(service, concept, value, rule):
    er = "negative" if "PEMBRO" in rule else "positive"
    text = f"Invasive ductal carcinoma. ER: {er}. PR: {er}. HER2: negative."
    profile = service.process_clinical_text(text, "T")["patient_profile"]
    obs = dict(profile["observations"][0], observation_id="x", concept=concept, normalized_value=value, raw_value=value)
    profile["observations"].append(obs)
    findings = service.pipeline.process_patient_profile(profile)["safety_assessment"]["safety_findings"]
    assert any(rule in f["finding_id"] for f in findings)


@pytest.mark.parametrize("her2", ["equivocal", "not_reported"])
def test_low_lvef_blocks_anti_her2_while_her2_is_unresolved(her2):
    profile = {
        "patient_id": "T-LVEF",
        "pathology_biomarkers": {"er_status": "positive", "her2_status": her2},
        "observations": [{"concept": "lvef_percent", "normalized_value": 42}],
    }
    findings = SafetyEngine.evaluate_patient_safety(profile, validate_output=False)["safety_findings"]
    assert any("TRASTUZUMAB-CARDIO" in str(f) for f in findings)


@pytest.mark.parametrize("observation, menopause, blocked, allowed", [
    # Heart function blocks anti-HER2 drugs, not radiotherapy.
    (("lvef_percent", 42), "postmenopausal", ["TCHP", "Adjuvant Trastuzumab"], ["Radiotherapy", "Lumpectomy"]),
    (("pregnancy_status", "positive"), "premenopausal", ["TCHP", "Adjuvant Trastuzumab", "Radiotherapy"], ["Lumpectomy"]),
])
def test_safety_findings_block_only_the_drugs_they_name(observation, menopause, blocked, allowed):
    profile = {
        "patient_id": "T-MATCH",
        "demographics": {"menopausal_status": menopause},
        "pathology_biomarkers": {"er_status": "positive", "her2_status": "positive"},
        "clinical_extent": {"primary_tumor_size_mm": 25},
        "observations": [{"concept": observation[0], "normalized_value": observation[1]}],
    }
    safety = SafetyEngine.evaluate_patient_safety(profile, validate_output=False)
    options = TreatmentReasoningEngine.formulate_treatment_options(profile, {"checks": []}, safety)
    status = lambda word: [o["eligibility_status"] for o in options if word in o["regimen_or_modality"]]
    for word in blocked:
        assert "contraindication_flagged" in status(word), word
    for word in allowed:
        assert "contraindication_flagged" not in status(word), word


ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


@pytest.mark.parametrize("filename, dataset", [
    ("TCIA-Breast-clinical-data-public-7_16_11 (1).xlsx", "TCIA"),
    ("I-SPY-1-All-Patient-Clinical-and-Outcome-Data.xlsx", "ISPY1"),
    ("FINAL-BreastPathQ_TrainTest_Clinical_Features.xlsx", "BreastPathQ"),
    ("TCGA_Reports.csv", "TCGA"),
])
def test_each_research_dataset_can_be_uploaded(filename, dataset):
    path = os.path.join(ROOT, filename)
    if not os.path.exists(path):
        pytest.skip("dataset file not present")
    with open(path, "rb") as handle:
        response = TestClient(app).post("/api/v1/assessments/upload", files={"file": (filename, handle)})
    assert response.status_code == 200, response.text
    ingestion = response.json()["ingestion"]
    assert dataset.lower() in ingestion["dataset"].lower().replace("_", "")
    assert ingestion["record_id"] == ingestion["record_ids"][0]


def test_resection_results_do_not_leak_into_the_baseline_assessment():
    path = os.path.join(ROOT, "FINAL-BreastPathQ_TrainTest_Clinical_Features.xlsx")
    if not os.path.exists(path):
        pytest.skip("dataset file not present")
    profile = assess_table(CDSSService(), path, ".xlsx")["patient_profile"]
    assert profile["pathology_biomarkers"]["er_status"] == "not_reported"
    assert any(group["timepoint"] != "baseline" for group in profile["clinical_timepoints"])


def test_unknown_record_and_unknown_table_are_rejected():
    client = TestClient(app)
    unknown = client.post("/api/v1/assessments/upload", files={"file": ("x.csv", b"a,b\n1,2\n")})
    assert unknown.status_code == 422
    missing = client.post("/api/v1/assessments/upload", data={"record": "nope"},
                          files={"file": ("r.csv", b"patient_filename,text\nA-1,ER positive.\n")})
    assert missing.status_code == 422 and "not in this file" in missing.json()["detail"]


def test_contraindication_wins_over_insufficient_information():
    """TCHP with no tumour size cannot be judged indicated, but low LVEF still blocks it."""
    profile = {
        "patient_id": "T-BLOCK",
        "pathology_biomarkers": {"her2_status": "positive"},
        "observations": [{"concept": "lvef_percent", "normalized_value": 42}],
    }
    safety = SafetyEngine.evaluate_patient_safety(profile, validate_output=False)
    options = TreatmentReasoningEngine.formulate_treatment_options(profile, {"checks": []}, safety)
    tchp = next(o for o in options if "TCHP" in o["regimen_or_modality"])
    assert tchp["eligibility_status"] == "contraindication_flagged"
    assert "also missing" in tchp["rationale"]


# Wordings that a two-role test on realistic reports showed were being missed or misread.
@pytest.mark.parametrize("text,concept,expected", [
    ("The specimen measures 7.5 x 6.0 x 3.2 cm. The mass is measuring 2.2 cm.", "tumor_largest_diameter_mm", 22.0),
    ("The largest dimension of the invasive tumour is 34 mm.", "tumor_largest_diameter_mm", 34.0),
    ("Tumor size: greatest dimension of largest focus of invasion over 0.1 cm: 4 cm.", "tumor_largest_diameter_mm", 40.0),
    ("Sectioning reveals a 3.2 x 3.0 x. 2.0 cm tumor.", "tumor_largest_diameter_mm", 32.0),
    ("HER2 (IHC): Negative (score 1+).", "her2_status", "negative"),
    ("The tumor is positive for estrogen and progresterone receptors (100%).", "pr_status", "positive"),
    ("It is negative for Her-2/neu.", "her2_status", "negative"),
    ("Three lymph nodes, negative for metastatic carcinoma (0/3).", "lymph_node_involvement", "negative"),
    ("Metastatic carcinoma is present in 2 of 14 axillary lymph nodes (2/14).", "lymph_node_involvement", "positive"),
    ("pT2 N1a M0.", "clinical_n_stage", "pN1a"),
    ("PATHOLOGIC STAGE: pT2 pN0(sn) cM0.", "clinical_t_stage", "pT2"),
    ("An infiltrating duct carcinoma, grade III.", "histologic_diagnosis", "invasive_ductal_carcinoma"),
    ("Infiltrating moderately differentiated lobular carcinoma.", "histologic_diagnosis", "invasive_lobular_carcinoma"),
    ("Right breast, biopsy: LCIS. Left breast lumpectomy: infiltrating duct carcinoma.", "disease_laterality", "left"),
    ("Pre-operative echocardiogram: LVEF 42%.", "lvef_percent", 42.0),
])
def test_extractor_reads_realistic_wording(text, concept, expected):
    found = [o for o in ClinicalRuleExtractor.extract_from_text(text, "T") if o["concept"] == concept]
    assert found and found[0]["normalized_value"] == expected


def test_negated_dcis_is_not_a_diagnosis():
    obs = ClinicalRuleExtractor.extract_from_text("Ductal Carcinoma in Situ (DCIS): No DCIS is present.", "T")
    assert not [o for o in obs if o["concept"] == "histologic_diagnosis"]


def test_pathological_descriptors_give_a_stage():
    assert AJCCStagingAssessor.evaluate_stage_group("pT2", "pN0", "cM0")["stage_group"] == "Stage IIA"
    assert AJCCStagingAssessor.evaluate_stage_group("pT2", "pN1a", "cM0")["stage_group"] == "Stage IIB"
    assert AJCCStagingAssessor.evaluate_stage_group("pT1c", "pN1a", "cM0")["stage_group"] == "Stage IIA"
