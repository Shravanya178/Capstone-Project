"""
FastAPI Application Entrypoint for Breast Cancer CDSS.

Provides RESTful endpoints for clinical capability inspection, sample cases,
unformatted text extraction, file ingestion, DICOM SR parsing, and multi-agent
clinical decision-support pipeline execution.
"""

from typing import Dict, Any, List, Optional
import os
import io
import json
import uuid
import tempfile
from datetime import datetime, timezone

from fastapi import FastAPI, File, UploadFile, HTTPException, Form, Query, Depends
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from src.api import auth, inbox
from src.api.service import CDSSService
from src.integration.table_ingestion import assess_table

app = FastAPI(
    title="Breast Cancer Clinical Decision Support System (CDSS) API",
    description="Research-oriented, explainable, clinician-in-the-loop decision-support backend.",
    version="1.0.0",
)

# CORS configuration for Next.js frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Local development and Next.js default port
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

service = CDSSService()


# Request / Response Models
class TextAssessmentRequest(BaseModel):
    text: str = Field(..., description="Unformatted clinical narrative, pathology report, or impression note.")
    patient_id: Optional[str] = Field(None, description="Optional patient or case identifier.")


class ProfileAssessmentRequest(BaseModel):
    patient_profile: Dict[str, Any] = Field(..., description="Canonical patient profile conforming to Draft 2020-12 schema.")
    candidate_medications: Optional[List[str]] = Field(None, description="Optional list of candidate oncology medications.")


ONCOLOGIST = [Depends(auth.oncologist_only)]


class LoginRequest(BaseModel):
    username: str = Field(..., max_length=80)
    password: str = Field(..., max_length=200)


@app.post("/api/v1/auth/login")
def sign_in(req: LoginRequest) -> Dict[str, Any]:
    return auth.login(req.username, req.password)


@app.post("/api/v1/uploads")
async def send_report(
    case_id: str = Form(..., max_length=40),
    date_of_birth: str = Form(..., max_length=10),
    category: str = Form(..., max_length=60),
    text: str = Form("", max_length=200_000),
    file: Optional[UploadFile] = File(None),
    user: Dict[str, str] = Depends(auth.current_user),
) -> Dict[str, Any]:
    """Any signed-in user may send a report. The reply confirms receipt and shows nothing else."""
    name = f"{category}.txt"
    if file is not None and file.filename:
        name = os.path.basename(file.filename)[:120]
        content = await file.read(5_000_001)
        if len(content) > 5_000_000:
            raise HTTPException(status_code=413, detail="Reports are limited to 5 MB.")
        extension = os.path.splitext(name)[1].lower()
        if extension == ".txt":
            text = content.decode("utf-8", errors="replace")
        elif extension == ".dcm":
            try:
                parsed = service.parse_dicom_sr_file(content, name)
            except Exception:
                raise HTTPException(status_code=400, detail="This file is not a DICOM Structured Report.")
            text = "\n".join(f"{o['concept'].replace('_', ' ')}: {o['raw_value']}" for o in parsed["observations"])
        else:
            raise HTTPException(status_code=400, detail="Send a .txt report or a DICOM Structured Report (.dcm).")
    if not text.strip():
        raise HTTPException(status_code=400, detail="The report is empty.")

    entry = inbox.add(case_id=case_id.strip().upper(), date_of_birth=date_of_birth, category=category,
                      name=name, text=text.strip(), sent_by=user["name"])
    auth.log("uploaded a report", user["name"], entry["case_id"])
    return {"receipt": entry["id"], "received_at": entry["received_at"]}


@app.get("/api/v1/uploads", dependencies=ONCOLOGIST)
def incoming_reports() -> List[Dict[str, Any]]:
    return inbox.pending()


@app.delete("/api/v1/uploads/{upload_id}")
def clear_upload(upload_id: str, case_id: str = Query("", max_length=40),
                 user: Dict[str, str] = Depends(auth.oncologist_only)) -> Dict[str, bool]:
    """Removes a report from the inbox once it has been filed or dismissed."""
    if not inbox.remove(upload_id):
        raise HTTPException(status_code=404, detail="That report is no longer waiting.")
    auth.log("filed a report" if case_id else "dismissed a report", user["name"], case_id)
    return {"ok": True}


class ActivityRequest(BaseModel):
    action: str = Field(..., max_length=80)
    case_id: str = Field("", max_length=40)


@app.post("/api/v1/audit")
def record_activity(req: ActivityRequest, user: Dict[str, str] = Depends(auth.oncologist_only)) -> Dict[str, bool]:
    auth.log(req.action, user["name"], req.case_id)
    return {"ok": True}


@app.get("/api/v1/audit", dependencies=ONCOLOGIST)
def read_activity() -> List[Dict[str, str]]:
    return auth.activity()


@app.get("/health")
def health_check() -> Dict[str, Any]:
    """Basic health check and system heartbeat."""
    return {
        "status": "healthy",
        "service": "breast_cancer_cdss_backend",
        "default_password": auth.PASSWORD == auth.DEFAULT_PASSWORD,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "modules": {
            "ingestion": "operational",
            "clinical_nlp": "operational",
            "biomarkers": "operational",
            "guidelines": "operational",
            "safety": "operational",
            "treatment": "operational",
            "dicom_sr": "operational",
        },
    }


@app.get("/api/v1/capabilities")
def get_capabilities() -> Dict[str, Any]:
    """Returns supported modalities, guidelines, safety rules, and limitations."""
    return service.get_capabilities()


@app.get("/api/v1/sample-cases", dependencies=ONCOLOGIST)
def list_sample_cases() -> List[Dict[str, Any]]:
    """Lists pre-configured clinical sample scenarios."""
    return service.list_sample_cases()


@app.get("/api/v1/sample-cases/{case_id}", dependencies=ONCOLOGIST)
def get_sample_case_assessment(case_id: str) -> Dict[str, Any]:
    """Executes the full pipeline for a designated sample clinical scenario."""
    try:
        return service.get_sample_assessment(case_id)
    except KeyError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Pipeline execution error: {str(e)}")


@app.post("/api/v1/assessments/text", dependencies=ONCOLOGIST)
def assess_clinical_text(req: TextAssessmentRequest) -> Dict[str, Any]:
    """
    Ingests raw clinical text, performs NLP entity extraction and subtyping,
    and runs the full guideline, safety, and treatment pipeline.
    """
    try:
        return service.process_clinical_text(text=req.text, patient_id=req.patient_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Text assessment failed: {str(e)}")


@app.post("/api/v1/assessments/profile", dependencies=ONCOLOGIST)
def assess_patient_profile(req: ProfileAssessmentRequest) -> Dict[str, Any]:
    """
    Directly evaluates a structured canonical patient profile against guidelines,
    clinical safety contraindications, and treatment templates.
    """
    try:
        return service.pipeline.process_patient_profile(
            patient_profile=req.patient_profile,
            candidate_medications=req.candidate_medications,
        )
    except Exception as e:
        raise HTTPException(status_code=422, detail=f"Schema or evaluation failure: {str(e)}")


class ClassifyRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=50_000)


@app.post("/api/v1/nlp/classify", dependencies=ONCOLOGIST)
def classify_text(req: ClassifyRequest) -> Dict[str, Any]:
    """Auxiliary Bio_ClinicalBERT labels for the findings the rules read."""
    try:
        return {"findings": service.classify_with_transformer(req.text)}
    except RuntimeError as e:
        raise HTTPException(status_code=503, detail=str(e))


@app.post("/api/v1/assessments/upload", dependencies=ONCOLOGIST)
async def upload_and_assess_file(file: UploadFile = File(...), record: Optional[str] = Form(None)) -> Dict[str, Any]:
    """
    Ingests an uploaded clinical file (.xlsx, .csv, .txt), runs appropriate loaders,
    and returns the full assessment bundle.
    """
    filename = file.filename or "uploaded_file"
    ext = os.path.splitext(filename)[1].lower()

    if ext not in {".xlsx", ".csv", ".txt", ".dcm"}:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format '{ext}'. Supported formats: .xlsx, .csv, .txt, .dcm",
        )

    content = await file.read()

    # Plain text file
    if ext == ".txt":
        try:
            text_str = content.decode("utf-8", errors="replace")
            return service.process_clinical_text(text_str, patient_id=f"FILE_{filename[:10]}")
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Failed to process text file: {str(e)}")

    # DICOM SR file
    if ext == ".dcm":
        try:
            parsed = service.parse_dicom_sr_file(content, filename)
            # Build profile from SR observations
            profile = service.profile_generator.build_profile(
                patient_id=f"DICOM_{parsed.get('patient_id', 'UNKNOWN')}",
                source_dataset="DICOM_STRUCTURED_REPORT",
                source_patient_id=parsed.get("patient_id", "UNKNOWN"),
                observations=parsed.get("observations", []),
            )
            assessment = service.pipeline.process_patient_profile(profile)
            assessment["dicom_metadata"] = {
                "sop_class_uid": parsed["sop_class_uid"],
                "modality": parsed["modality"],
                "observation_count": parsed["observation_count"],
            }
            return assessment
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"DICOM SR parsing failed: {str(e)}")

    # Excel or CSV file
    with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as tmp:
        tmp.write(content)
        tmp_path = tmp.name

    try:
        return assess_table(service, tmp_path, ext, record)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to process table: {str(e)}")
    finally:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass


@app.post("/api/v1/dicom-sr/parse", dependencies=ONCOLOGIST)
async def parse_dicom_sr_endpoint(file: UploadFile = File(...)) -> Dict[str, Any]:
    """
    Dedicated endpoint for DICOM Structured Report (SR) validation and tree parsing.
    Asserts Modality == 'SR' and SOP Class UID 1.2.840.10008.5.1.4.1.1.88.33.
    """
    filename = file.filename or "sr_file.dcm"
    content = await file.read()
    try:
        return service.parse_dicom_sr_file(content, filename)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"DICOM SR parsing failed: {str(e)}")

