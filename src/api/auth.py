"""
Sign-in, two roles and the activity log.

* oncologist - the main user: full access.
* diagnostics - pathology, radiology and lab staff: send reports in and can view nothing.

This is demonstration-grade: accounts are fixed, the password is shared and published on
the sign-in page, and there is no lock-out. Set CDSS_SECRET and CDSS_DEMO_PASSWORD to
override. Real patient data needs a proper identity provider and an encrypted database.
"""

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import Depends, Header, HTTPException

ONCOLOGIST, DIAGNOSTICS = "oncologist", "diagnostics"

USERS = {
    "oncologist": {"name": "Dr. Demo Oncologist", "role": ONCOLOGIST},
    "diagnostics": {"name": "Diagnostics Desk", "role": DIAGNOSTICS},
}

DEFAULT_PASSWORD = "demo-2026"
PASSWORD = os.environ.get("CDSS_DEMO_PASSWORD") or DEFAULT_PASSWORD
SECRET = (os.environ.get("CDSS_SECRET") or secrets.token_hex(32)).encode()
SESSION_SECONDS = 8 * 3600


def data_dir() -> str:
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    path = os.environ.get("CDSS_DATA_DIR", os.path.join(root, "data", "processed"))
    os.makedirs(path, exist_ok=True)
    return path


def _sign(body: str) -> str:
    return hmac.new(SECRET, body.encode(), hashlib.sha256).hexdigest()


def issue_token(username: str) -> str:
    body = base64.urlsafe_b64encode(json.dumps({"u": username, "exp": time.time() + SESSION_SECONDS}).encode()).decode()
    return f"{body}.{_sign(body)}"


def login(username: str, password: str) -> Dict[str, Any]:
    user = USERS.get(username.strip().lower())
    if not user or not hmac.compare_digest(password.encode(), PASSWORD.encode()):
        log("sign-in refused", username.strip()[:40])
        raise HTTPException(status_code=401, detail="Wrong user name or password.")
    log("signed in", user["name"])
    return {"token": issue_token(username.strip().lower()), "user": user}


def current_user(authorization: Optional[str] = Header(None)) -> Dict[str, str]:
    """The signed-in user, from a 'Bearer <token>' header."""
    refused = HTTPException(status_code=401, detail="Sign in to continue.")
    if not authorization or not authorization.startswith("Bearer "):
        raise refused
    body, _, signature = authorization[7:].partition(".")
    if not hmac.compare_digest(signature.encode(), _sign(body).encode()):
        raise refused
    claims = json.loads(base64.urlsafe_b64decode(body))
    if claims["exp"] < time.time() or claims["u"] not in USERS:
        raise refused
    return USERS[claims["u"]]


def oncologist_only(user: Dict[str, str] = Depends(current_user)) -> Dict[str, str]:
    if user["role"] != ONCOLOGIST:
        raise HTTPException(status_code=403, detail="Your account can upload reports but cannot view patient data.")
    return user


def log(action: str, who: str, case_id: str = "") -> None:
    entry = {"at": datetime.now(timezone.utc).isoformat(), "who": who, "action": action, "case_id": case_id}
    with open(os.path.join(data_dir(), "audit_log.jsonl"), "a", encoding="utf-8") as handle:
        handle.write(json.dumps(entry) + "\n")


def activity(limit: int = 100) -> List[Dict[str, str]]:
    path = os.path.join(data_dir(), "audit_log.jsonl")
    if not os.path.exists(path):
        return []
    with open(path, "r", encoding="utf-8") as handle:
        return [json.loads(line) for line in handle.readlines()[-limit:]][::-1]
