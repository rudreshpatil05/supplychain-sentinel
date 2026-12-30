
import pytest

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, get_db
from app.main import app
from app.models import DecisionAudit


@pytest.fixture
def client():
    # Create one shared in-memory SQLite database.
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    Base.metadata.create_all(bind=engine)

    TestingSessionLocal = sessionmaker(
        autocommit=False,
        autoflush=False,
        bind=engine,
    )

    # Use the temporary test database instead of PostgreSQL.
    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def create_payload():
    return {
        "decision_type": "replenishment",
        "entity_type": "product",
        "entity_id": "SKU-0003",
        "recommendation": "Review the replenishment recommendation.",
        "evidence": [
            {"available_stock": 8},
            {"recommended_quantity": 261},
        ],
        "assumptions": [
            "Demand remains within the estimated range.",
            "Supplier lead time remains unchanged.",
        ],
    }


def test_create_audit_api(client):
    response = client.post("/api/v1/audits", json=create_payload())

    assert response.status_code == 201

    data = response.json()
    assert data["decision_type"] == "replenishment"
    assert data["entity_id"] == "SKU-0003"
    assert data["status"] == "pending"
    assert data["id"] is not None


def test_list_audit_history_api(client):
    client.post("/api/v1/audits", json=create_payload())

    response = client.get("/api/v1/audits")

    assert response.status_code == 200

    data = response.json()
    assert data["total"] == 1
    assert len(data["data"]) == 1


def test_get_audit_summary_api(client):
    client.post("/api/v1/audits", json=create_payload())

    response = client.get("/api/v1/audits/summary")

    assert response.status_code == 200

    data = response.json()
    assert data["total"] == 1
    assert data["status_summary"]["pending"] == 1


def test_get_audit_by_id_api(client):
    create_response = client.post(
        "/api/v1/audits",
        json=create_payload(),
    )
    audit_id = create_response.json()["id"]

    response = client.get(f"/api/v1/audits/{audit_id}")

    assert response.status_code == 200
    assert response.json()["id"] == audit_id


def test_get_missing_audit_api(client):
    response = client.get("/api/v1/audits/99999")

    assert response.status_code == 404


def test_review_audit_api(client):
    create_response = client.post(
        "/api/v1/audits",
        json=create_payload(),
    )
    audit_id = create_response.json()["id"]

    response = client.patch(
        f"/api/v1/audits/{audit_id}/review",
        json={
            "status": "approved",
            "reviewer": "Test Reviewer",
            "review_notes": "Recommendation reviewed and approved.",
        },
    )

    assert response.status_code == 200

    data = response.json()
    assert data["status"] == "approved"
    assert data["reviewer"] == "Test Reviewer"
    assert data["reviewed_at"] is not None


def test_review_missing_audit_api(client):
    response = client.patch(
        "/api/v1/audits/99999/review",
        json={
            "status": "approved",
            "reviewer": "Test Reviewer",
        },
    )

    assert response.status_code == 404


def test_prevents_duplicate_review_api(client):
    create_response = client.post(
        "/api/v1/audits",
        json=create_payload(),
    )
    audit_id = create_response.json()["id"]

    review_payload = {
        "status": "approved",
        "reviewer": "Test Reviewer",
    }

    first_response = client.patch(
        f"/api/v1/audits/{audit_id}/review",
        json=review_payload,
    )

    second_response = client.patch(
        f"/api/v1/audits/{audit_id}/review",
        json=review_payload,
    )

    assert first_response.status_code == 200
    assert second_response.status_code == 409


def test_rejects_invalid_review_status_api(client):
    create_response = client.post(
        "/api/v1/audits",
        json=create_payload(),
    )
    audit_id = create_response.json()["id"]

    response = client.patch(
        f"/api/v1/audits/{audit_id}/review",
        json={
            "status": "invalid",
            "reviewer": "Test Reviewer",
        },
    )

    assert response.status_code == 422


def test_filters_audit_history_by_status_api(client):
    create_response = client.post(
        "/api/v1/audits",
        json=create_payload(),
    )
    audit_id = create_response.json()["id"]

    client.patch(
        f"/api/v1/audits/{audit_id}/review",
        json={
            "status": "approved",
            "reviewer": "Test Reviewer",
        },
    )

    response = client.get(
        "/api/v1/audits",
        params={"status": "approved"},
    )

    assert response.status_code == 200
    assert response.json()["total"] == 1
    assert response.json()["data"][0]["status"] == "approved"
