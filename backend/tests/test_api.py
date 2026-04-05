from uuid import uuid4

from fastapi.testclient import TestClient

from app.main import app


def test_health_and_matching_flow() -> None:
    with TestClient(app) as client:
        health = client.get("/health")
        assert health.status_code == 200
        assert health.json()["contributors"] == 100_000

        contributor = client.get("/contributors?limit=1").json()["items"][0]["contributor_id"]
        response = client.post("/match/request", json={"contributor_id": contributor, "top_k": 5})
        assert response.status_code == 200
        body = response.json()
        assert len(body["matches"]) == 5
        assert body["latency_ms"] >= 0


def test_difficulty_endpoint() -> None:
    with TestClient(app) as client:
        response = client.post(
            "/difficulty/estimate",
            json={
                "text": "Inspect subtle policy language in a multilingual image moderation task.",
                "image_nuance": 0.82,
                "instruction_steps": 4,
            },
        )
        assert response.status_code == 200
        assert 0 <= response.json()["difficulty_score"] <= 1


def test_auth_and_saved_reports_flow() -> None:
    email = f"demo.ops.{uuid4().hex[:8]}@example.com"

    with TestClient(app) as client:
        register = client.post(
            "/auth/register",
            json={
                "name": "Demo Ops",
                "email": email,
                "password": "strong-password-123",
            },
        )
        assert register.status_code == 200
        token = register.json()["access_token"]

        save_response = client.post(
            "/reports",
            headers={"Authorization": f"Bearer {token}"},
            json={
                "name": "Morning matching snapshot",
                "description": "Saved from the dashboard",
                "report_type": "matching_snapshot",
                "payload": {"queue_health": "good", "retention": 0.84},
            },
        )
        assert save_response.status_code == 200
        report_id = save_response.json()["report"]["report_id"]

        listed = client.get("/reports", headers={"Authorization": f"Bearer {token}"})
        assert listed.status_code == 200
        reports = listed.json()["items"]
        assert any(item["report_id"] == report_id for item in reports)
