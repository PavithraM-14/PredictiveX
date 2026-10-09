"""Test harness: throwaway SQLite DB, MQTT disabled, real app + real migrations."""
from __future__ import annotations

import os
import tempfile
from pathlib import Path

_tmp = Path(tempfile.mkdtemp(prefix="px_test_"))
os.environ.update(
    DATABASE_URL=f"sqlite:///{(_tmp / 'test.db').as_posix()}",
    JWT_SECRET="test-secret-not-for-production-use-0123456789",
    BOOTSTRAP_ADMIN_USERNAME="testadmin",
    BOOTSTRAP_ADMIN_EMAIL="admin@example.com",
    BOOTSTRAP_ADMIN_PASSWORD="Admin-pass-123",
    SEED_DEMO_MACHINES="false",
    MQTT_ENABLED="false",
    INGEST_API_KEY="test-device-key",
    FRAME_SECONDS="2",
    HOURS_PER_FRAME="0.5",
)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

ADMIN = {"username": "testadmin", "password": "Admin-pass-123"}


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c


def _login(client: TestClient, username: str, password: str) -> dict:
    r = client.post("/auth/login", json={"username": username, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture(scope="session")
def admin_headers(client):
    return _login(client, **ADMIN)


@pytest.fixture(scope="session")
def engineer_headers(client, admin_headers):
    r = client.post(
        "/users", headers=admin_headers,
        json={"username": "eng1", "email": "eng1@example.com", "password": "Engineer-pass-1", "role": "engineer", "full_name": "Eng One"},
    )
    assert r.status_code in (201, 409), r.text
    return _login(client, "eng1", "Engineer-pass-1")


@pytest.fixture(scope="session")
def engineer_id(client, engineer_headers):
    return client.get("/auth/me", headers=engineer_headers).json()["user_id"]


@pytest.fixture
def give_work_order(client, admin_headers, engineer_id):
    """Admin creates an open work order on a machine for the test engineer (gives the engineer access to that machine)."""
    def _give(machine_id, **extra):
        r = client.post("/maintenance", headers=admin_headers, json={"machine_id": machine_id, "assigned_to_id": engineer_id,
                                                                     "description": "test job", **extra})
        assert r.status_code == 201, r.text
        return r.json()
    return _give
