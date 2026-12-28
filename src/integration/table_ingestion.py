"""
Upload ingestion for tabular cohort files (FR-01).

Recognises the four research layouts the project's loaders understand, picks one
patient record and runs it through the decision-support pipeline:

* TCGA report CSV (patient_filename, text) -> narrative NLP
* TCIA Breast-Diagnosis workbook
* I-SPY-1 / ACRIN 6657 workbook (baseline fields only)
* BreastPathQ workbook (resection values are post-treatment and stay out of the
  baseline assessment)
"""

import csv
import json
from typing import Any, Callable, Dict, List, Optional

import pandas as pd

from src.ingestion.breastpathq_loader import BreastPathQLoader
from src.ingestion.ispy1_loader import ISPY1Loader
from src.ingestion.tcga_brca_loader import TCGABRCALoader
from src.ingestion.tcia_breast_diagnosis_loader import TCIABreastDiagnosisLoader

UNRECOGNISED = (
    "This table does not match a supported layout: a TCGA report CSV (patient_filename, text), "
    "or the TCIA Breast-Diagnosis, I-SPY-1 or BreastPathQ workbook."
)


def _pick(ids: List[str], record: Optional[str]) -> str:
    if not ids:
        raise ValueError("No breast cancer records were found in this file.")
    if not record:
        return ids[0]
    if record not in ids:
        raise ValueError(f"Record '{record}' is not in this file. Records look like: {', '.join(ids[:3])}.")
    return record


def _observations_for(loader: Any, record_id: str) -> List[Dict[str, Any]]:
    return [o for o in loader.to_clinical_observations() if o["provenance"]["source_record_id"] == record_id]


def _normalised(observations: List[Dict[str, Any]], concept: str) -> Any:
    return next((o["normalized_value"] for o in observations if o["concept"] == concept and o["status"] == "documented"), None)


def _tcga(service: Any, path: str, record: Optional[str]) -> Dict[str, Any]:
    with open(path, "r", encoding="utf-8", errors="replace", newline="") as handle:
        reader = csv.DictReader(handle)
        if not {"patient_filename", "text"} <= set(reader.fieldnames or []):
            raise ValueError(UNRECOGNISED)
        rows = list(reader)

    # The public TCGA file covers every cancer type, so keep the breast reports only.
    is_tcga = any(r["patient_filename"].startswith("TCGA-") for r in rows)
    splitter = TCGABRCALoader(path)
    reports: Dict[str, str] = {}
    for row in rows:
        patient_id, tss = splitter.extract_tss_and_patient(row["patient_filename"])
        breast = tss in TCGABRCALoader.BRCA_TSS_CODES or patient_id in TCGABRCALoader.ADDITIONAL_VERIFIED_BRCA_PATIENTS
        if (breast or not is_tcga) and (row["text"] or "").strip():
            reports.setdefault(patient_id, row["text"])

    ids = list(reports)
    chosen = _pick(ids, record)
    bundle = service.process_clinical_text(reports[chosen], patient_id=f"TCGA_{chosen}" if is_tcga else chosen)
    bundle["ingestion"] = {"dataset": "TCGA_BRCA" if is_tcga else "REPORT_CSV", "record_id": chosen,
                           "record_ids": ids, "source_text": reports[chosen]}
    return bundle


def _workbook(service: Any, path: str, record: Optional[str]) -> Dict[str, Any]:
    with pd.ExcelFile(path) as book:
        sheets = list(book.sheet_names)

    if ISPY1Loader.CLINICAL_SHEET in sheets:
        loader = ISPY1Loader(path)
        table = loader.load()["clinical"]
        ids = table["SUBJECTID"].tolist()
        chosen = _pick(ids, record)
        row = table[table["SUBJECTID"] == chosen].iloc[0]
        observations = _observations_for(loader, chosen)
        size = row.get("MRI LD Baseline")
        fields = dict(
            age=float(row["age"]) if pd.notna(row.get("age")) else None,
            laterality=_normalised(observations, "disease_laterality"),
            tumor_size_mm=float(size) if pd.notna(size) else None,
            er_raw=row.get("ERpos"), pr_raw=row.get("PgRpos"), her2_raw=row.get("Her2MostPos"),
        )
        prefix = "ISPY1"
    elif BreastPathQLoader.FEATURES_SHEET in sheets:
        loader = BreastPathQLoader(path)
        ids = list(dict.fromkeys(loader.load()["patient_id"].tolist()))
        chosen = _pick(ids, record)
        # Demographics are keyed by patient, resection results by "Patient_<id>_Scan_<scan>".
        observations = [
            o for o in loader.to_clinical_observations()
            if o["provenance"]["source_record_id"] == chosen
            or o["provenance"]["source_record_id"].startswith(f"Patient_{chosen}_Scan_")
        ]
        # Only baseline demographics; the biomarkers here come from the resection specimen.
        fields = dict(
            age=_normalised(observations, "patient_age"),
            menopausal_status=_normalised(observations, "menopausal_status"),
        )
        prefix = "BPQ"
    elif sheets == ["Sheet1"]:
        loader = TCIABreastDiagnosisLoader(path)
        table = loader.load()
        ids = table["patient_id"].tolist()
        chosen = _pick(ids, record)
        row = table[table["patient_id"] == chosen].iloc[0]
        observations = _observations_for(loader, chosen)
        fields = dict(
            laterality=row["pathology_laterality_raw"], histologic_type=row["diagnosis_raw"],
            er_raw=row["er_raw"], pr_raw=row["pr_raw"], her2_raw=row["her2_raw"], ki67_raw=row["ki67_raw"],
        )
        prefix = "TCIA"
    else:
        raise ValueError(UNRECOGNISED)

    profile = service.profile_generator.build_profile(
        patient_id=f"{prefix}_{chosen}", source_dataset=loader.DATASET_NAME,
        source_patient_id=chosen, observations=observations, **fields,
    )
    bundle = service.pipeline.process_patient_profile(profile)
    bundle["ingestion"] = {"dataset": loader.DATASET_NAME, "record_id": chosen, "record_ids": ids}
    return bundle


def assess_table(service: Any, path: str, extension: str, record: Optional[str] = None) -> Dict[str, Any]:
    """Assess one record from an uploaded .csv or .xlsx file."""
    handler: Callable = _tcga if extension == ".csv" else _workbook
    bundle = handler(service, path, (record or "").strip() or None)
    # Spreadsheet cells arrive as numpy scalars and NaN, neither of which is valid JSON.
    return json.loads(
        json.dumps(bundle, default=lambda v: v.item() if hasattr(v, "item") else str(v)),
        parse_constant=lambda _: None,
    )
