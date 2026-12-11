import io

import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_health_and_permissions(client):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "healthy"

    perm = client.get("/api/auth/permissions", headers={"X-User-Role": "Executive"})
    assert perm.status_code == 200
    assert perm.json()["can_approve_briefs"] is True
    assert perm.json()["can_access_confidential_risks"] is True


def test_rag_upload_and_rbac_enforcement(client):
    # Viewer cannot upload
    files = {"file": ("notes.txt", io.BytesIO(b"Client revenue is up 15%."), "text/plain")}
    r_forbidden = client.post(
        "/api/documents/upload",
        data={"client_name": "TestClient", "sensitivity": "Internal"},
        files=files,
        headers={"X-User-Role": "Viewer"},
    )
    assert r_forbidden.status_code == 403

    # Consultant can upload
    files2 = {
        "file": (
            "test_report.md",
            io.BytesIO(b"TestClient achieved $50M ARR. Risk: legacy database migration delay."),
            "text/markdown",
        )
    }
    r_ok = client.post(
        "/api/documents/upload",
        data={"client_name": "TestClient", "sensitivity": "Internal"},
        files=files2,
        headers={"X-User-Role": "Consultant"},
    )
    assert r_ok.status_code == 201
    body = r_ok.json()
    assert body["filename"] == "test_report.md"
    assert body["chunk_count"] >= 1


def test_load_sample_generate_approve_and_download(client):
    # Load sample Meridian Logistics Global data
    r_sample = client.post(
        "/api/documents/load-sample",
        headers={"X-User-Role": "Consultant"},
    )
    assert r_sample.status_code == 200
    assert len(r_sample.json()["documents"]) >= 3

    # Generate brief as Consultant
    r_gen = client.post(
        "/api/briefs/generate",
        json={
            "client_name": "Meridian Logistics Global",
            "topic": "Q2 Renewal & Risk Readiness",
            "provider": "mock",
        },
        headers={"X-User-Role": "Consultant"},
    )
    assert r_gen.status_code == 201
    brief_data = r_gen.json()
    brief_id = brief_data["id"]
    assert brief_data["status"] == "Draft"
    assert brief_data["grounding_score"] > 0.5

    # Consultant should see Confidential risks redacted
    conf_risks = [
        r for r in brief_data["brief"]["key_risks"] if r["sensitivity"] == "Confidential"
    ]
    assert all(r["redacted"] is True for r in conf_risks)

    # Consultant cannot approve
    r_approve_fail = client.post(
        f"/api/briefs/{brief_id}/approve",
        headers={"X-User-Role": "Consultant"},
    )
    assert r_approve_fail.status_code == 403

    # Viewer cannot see Draft brief
    r_viewer_draft = client.get(
        f"/api/briefs/{brief_id}",
        headers={"X-User-Role": "Viewer"},
    )
    assert r_viewer_draft.status_code == 403

    # Executive can see unredacted confidential risks and approve
    r_exec_get = client.get(
        f"/api/briefs/{brief_id}",
        headers={"X-User-Role": "Executive"},
    )
    assert r_exec_get.status_code == 200
    exec_conf_risks = [
        r for r in r_exec_get.json()["brief"]["key_risks"] if r["sensitivity"] == "Confidential"
    ]
    assert all(r["redacted"] is False for r in exec_conf_risks)

    r_approve_ok = client.post(
        f"/api/briefs/{brief_id}/approve",
        headers={"X-User-Role": "Executive"},
    )
    assert r_approve_ok.status_code == 200
    assert r_approve_ok.json()["status"] == "Approved"

    # Now Viewer can download the approved .docx
    r_dl = client.get(
        f"/api/briefs/{brief_id}/download",
        headers={"X-User-Role": "Viewer"},
    )
    assert r_dl.status_code == 200
    assert "wordprocessingml.document" in r_dl.headers["content-type"]
    assert len(r_dl.content) > 5000
