"""Reports sent in by the diagnostics team, waiting for the oncologist to file them."""

import json
import os
import threading
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List

from src.api.auth import data_dir

_lock = threading.Lock()


def _path() -> str:
    return os.path.join(data_dir(), "inbox.json")


def pending() -> List[Dict[str, Any]]:
    if not os.path.exists(_path()):
        return []
    with open(_path(), "r", encoding="utf-8") as handle:
        return json.load(handle)


def _save(items: List[Dict[str, Any]]) -> None:
    with open(_path(), "w", encoding="utf-8") as handle:
        json.dump(items, handle, indent=2)


def add(**item: Any) -> Dict[str, Any]:
    entry = {"id": uuid.uuid4().hex[:8].upper(), "received_at": datetime.now(timezone.utc).isoformat(), **item}
    with _lock:
        _save(pending() + [entry])
    return entry


def remove(upload_id: str) -> bool:
    with _lock:
        items = pending()
        kept = [i for i in items if i["id"] != upload_id]
        _save(kept)
    return len(kept) != len(items)
