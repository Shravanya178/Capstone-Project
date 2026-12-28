import pytest
from fastapi.testclient import TestClient

from src.api import auth
from src.api.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def real_sign_in():
    app.dependency_overrides.clear()


def bearer(username):
    response = client.post("/api/v1/auth/login", json={"username": username, "password": auth.PASSWORD})
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['token']}"}


PATIENT_DATA = [
    ("get", "/api/v1/sample-cases", {}),
    ("get", "/api/v1/sample-cases/scenario_a", {}),
    ("get", "/api/v1/uploads", {}),
    ("get", "/api/v1/audit", {}),
    ("post", "/api/v1/assessments/text", {"json": {"text": "ER positive."}}),
    ("post", "/api/v1/assessments/profile", {"json": {"patient_profile": {}}}),
    ("post", "/api/v1/nlp/classify", {"json": {"text": "ER positive."}}),
    ("post", "/api/v1/assessments/upload", {"files": {"file": ("a.txt", b"ER positive.")}}),
    ("post", "/api/v1/dicom-sr/parse", {"files": {"file": ("a.dcm", b"x")}}),
]


@pytest.mark.parametrize("method, url, body", PATIENT_DATA)
def test_patient_data_needs_an_oncologist(method, url, body):
    assert getattr(client, method)(url, **body).status_code == 401
    assert getattr(client, method)(url, headers=bearer("diagnostics"), **body).status_code == 403


def test_wrong_password_and_forged_token_are_refused():
    assert client.post("/api/v1/auth/login", json={"username": "oncologist", "password": "nope"}).status_code == 401
    body = bearer("diagnostics")["Authorization"].split(".")[0]
    assert client.get("/api/v1/uploads", headers={"Authorization": f"{body}.{'0' * 64}"}).status_code == 401


def test_diagnostics_sends_a_report_the_oncologist_files():
    sent = client.post("/api/v1/uploads", headers=bearer("diagnostics"),
                       data={"case_id": "bc-1", "date_of_birth": "1975-04-12", "category": "Histopathology Report", "text": "ER: 90% positive."})
    assert sent.status_code == 200 and set(sent.json()) == {"receipt", "received_at"}

    doctor = bearer("oncologist")
    waiting = client.get("/api/v1/uploads", headers=doctor).json()
    assert [w["case_id"] for w in waiting if w["id"] == sent.json()["receipt"]] == ["BC-1"]

    url = f"/api/v1/uploads/{sent.json()['receipt']}?case_id=BC-1"
    assert client.delete(url, headers=bearer("diagnostics")).status_code == 403
    assert client.delete(url, headers=doctor).status_code == 200
    assert client.delete(url, headers=doctor).status_code == 404
    actions = [a["action"] for a in client.get("/api/v1/audit", headers=doctor).json()]
    assert "uploaded a report" in actions and "filed a report" in actions
