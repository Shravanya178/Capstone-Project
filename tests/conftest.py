import os
import tempfile

import pytest

# Keep test uploads and activity out of the real data folder.
os.environ.setdefault("CDSS_DATA_DIR", tempfile.mkdtemp(prefix="cdss-test-"))

from src.api import auth  # noqa: E402
from src.api.main import app  # noqa: E402


@pytest.fixture(autouse=True)
def signed_in_as_oncologist():
    """Pipeline tests are about clinical behaviour; test_access.py covers sign-in itself."""
    app.dependency_overrides[auth.current_user] = lambda: auth.USERS["oncologist"]
    yield
    app.dependency_overrides.clear()
